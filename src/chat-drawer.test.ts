import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createDrawerController, type DrawerState } from './canvas/drawer-controller'
import type { ChatCard } from './chat'

const term: ChatCard = { id: 'tA:l', name: 'AGENT 3', engine: 'claude', state: 'waiting', project: 'acme-portal', branch: 'main', kind: 'terminal' }
const chat: ChatCard = { id: 'structured-agent-session-s1:x', name: 'Acme chat', engine: 'claude', state: 'done', project: 'acme-portal', branch: 'main', kind: 'chat' }

function rig(answers: Record<string, (input: unknown) => unknown> = {}) {
  const requests: [string, unknown][] = []
  let last: DrawerState | null = null
  const c = createDrawerController({
    request: async (name, input) => {
      requests.push([name, input])
      const f = answers[name]
      if (f) return f(input)
      if (name === 'graph.chat.read') return { ok: true, at: 1, messages: [{ role: 'assistant', text: 'Hello from acme' }] }
      return { ok: true }
    },
    render: (s) => { last = s },
  })
  return { c, requests, last: () => last as DrawerState | null }
}
const tick = () => new Promise((r) => setTimeout(r, 0))

test('criterion 23: opening and closing a drawer reads, never sends', async () => {
  const { c, requests, last } = rig()
  c.open(term)
  await tick()
  assert.deepEqual(requests, [['graph.chat.read', { id: 'tA:l' }]])
  assert.deepEqual(last()?.items, [{ kind: 'message', role: 'assistant', text: 'Hello from acme' }])
  c.update()
  await tick()
  c.close()
  c.update()
  await tick()
  assert.deepEqual(requests.map((r) => r[0]), ['graph.chat.read', 'graph.chat.read'])
  assert.equal(last()?.open, false)
})

test('criterion 23: Enter sends once what was typed, to that card; Shift+Enter does not', async () => {
  const { c, requests, last } = rig()
  c.open(term)
  await tick()
  c.input('Keep it one more acme release')
  assert.equal(c.key({ key: 'Enter', shiftKey: true }), false)
  assert.equal(c.key({ key: 'a', shiftKey: false }), false)
  assert.equal(requests.filter((r) => r[0] === 'graph.chat.send').length, 0)
  assert.equal(c.key({ key: 'Enter', shiftKey: false }), true)
  await tick()
  assert.deepEqual(requests.filter((r) => r[0] === 'graph.chat.send'), [['graph.chat.send', { id: 'tA:l', text: 'Keep it one more acme release' }]])
  assert.equal(last()?.text, '')
  assert.deepEqual(last()?.sent.map((s) => s.text), ['Keep it one more acme release'])
})

test('criterion 23: a second press while sending, an empty or refused text sends nothing more', async () => {
  let release!: (v: unknown) => void
  const { c, requests, last } = rig({ 'graph.chat.send': () => new Promise((r) => { release = r }) })
  c.open(chat)
  await tick()
  c.send()
  c.input('')
  c.send()
  c.input('--now')
  c.send()
  assert.equal(last()?.error, 'A message cannot start with "-": Orca would read it as an option.')
  c.input('Hello acme chat')
  c.send()
  c.send()
  c.key({ key: 'Enter', shiftKey: false })
  release({ ok: true })
  await tick()
  assert.deepEqual(requests.filter((r) => r[0] === 'graph.chat.send'), [['graph.chat.send', { id: 'structured-agent-session-s1:x', text: 'Hello acme chat' }]])
})

test('criterion 23: a failed send keeps the text, says why and is not retried', async () => {
  const { c, requests, last } = rig({ 'graph.chat.send': () => ({ ok: false, message: 'Not confirmed. Check the session in Orca before sending again.' }) })
  c.open(term)
  await tick()
  c.input('Retry the acme deploy')
  c.send()
  await tick()
  assert.equal(last()?.text, 'Retry the acme deploy')
  assert.equal(last()?.error, 'Not confirmed. Check the session in Orca before sending again.')
  assert.equal(requests.filter((r) => r[0] === 'graph.chat.send').length, 1)
})

test('criterion 25: Open in Orca runs graph.open for a terminal agent only', async () => {
  const { c, requests } = rig()
  c.open(chat)
  await tick()
  c.openInOrca()
  c.open(term)
  await tick()
  c.openInOrca()
  assert.deepEqual(requests.filter((r) => r[0] === 'graph.open'), [['graph.open', { id: 'tA:l' }]])
})

test('G14: a late read for a card no longer open is ignored', async () => {
  let first = true
  const { c, last } = rig({ 'graph.chat.read': async (input) => {
    if (first) { first = false; await new Promise((r) => setTimeout(r, 20)); return { ok: true, at: 1, messages: [{ role: 'assistant', text: 'stale acme' }] } }
    return { ok: true, at: 2, messages: [{ role: 'assistant', text: `fresh ${(input as { id: string }).id}` }] }
  } })
  c.open(term)
  c.open(chat)
  await new Promise((r) => setTimeout(r, 40))
  assert.deepEqual(last()?.items, [{ kind: 'message', role: 'assistant', text: 'fresh structured-agent-session-s1:x' }])
})

test('G14: the drawer writes text with textContent only and stores nothing', () => {
  const src = readFileSync(join(import.meta.dirname, 'canvas', 'drawer.ts'), 'utf8') + readFileSync(join(import.meta.dirname, 'canvas', 'drawer-controller.ts'), 'utf8')
  for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'localStorage', 'sessionStorage', 'storage.set']) {
    assert.ok(!src.includes(bad), bad)
  }
})

test('G14: a send answered after the drawer moved to another card leaves that card alone', async () => {
  let release!: (v: unknown) => void
  const { c, last } = rig({ 'graph.chat.send': () => new Promise((r) => { release = r }) })
  c.open(term)
  await tick()
  c.input('For the acme terminal')
  c.send()
  c.open(chat)
  await tick()
  c.input('Draft for the acme chat')
  release({ ok: true })
  await tick()
  assert.equal(last()?.card?.id, chat.id)
  assert.deepEqual(last()?.sent, [])
  assert.equal(last()?.text, 'Draft for the acme chat')
  assert.equal(last()?.inFlight, false)
})

test('G14: a sent message leaves the local list once a later read holds it', async () => {
  let at = 1
  const { c, last } = rig({ 'graph.chat.read': () => ({ ok: true, at, messages: [] }) })
  c.open(term)
  await tick()
  c.input('Hello acme')
  c.send()
  await tick()
  assert.equal(last()?.sent.length, 1)
  at = Date.now() + 1
  c.update()
  await tick()
  assert.deepEqual(last()?.sent, [])
})

test('G14: a failed Open in Orca request does not throw out of the drawer', async () => {
  const { c } = rig({ 'graph.open': () => Promise.reject(new Error('acme down')) })
  let unhandled = 0
  const on = () => { unhandled++ }
  process.on('unhandledRejection', on)
  c.open(term)
  await tick()
  c.openInOrca()
  await new Promise((r) => setTimeout(r, 10))
  process.off('unhandledRejection', on)
  assert.equal(unhandled, 0)
})
