import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDrawerController, type DrawerState } from './canvas/drawer-controller'
import { drawerActions, shownActions, type ChatCard } from './chat'

const term: ChatCard = { id: 'tA:l', name: 'AGENT 3', engine: 'claude', state: 'waiting', project: 'acme-portal', branch: 'main', kind: 'terminal', handle: 'term_a' }

function rig() {
  const requests: [string, unknown][] = []
  let last: DrawerState | null = null
  const c = createDrawerController({
    request: async (name, input) => {
      requests.push([name, input])
      if (name === 'graph.chat.read') return { ok: true, at: 1, messages: [] }
      return { ok: true }
    },
    render: (s) => { last = s },
  })
  return { c, requests, last: () => last as DrawerState | null }
}
const tick = () => new Promise((r) => setTimeout(r, 0))
const sendsOf = (r: [string, unknown][]) => r.filter((x) => x[0] === 'graph.chat.send')

test('G14 §9: the echo of a sent message is masked; the request carries what was typed', async () => {
  const { c, requests, last } = rig()
  c.open(term)
  await tick()
  c.input('Use token=abcd1234efgh5678ijkl and mail ops@acme.example')
  c.send()
  await tick()
  const shown = JSON.stringify(last()?.sent)
  assert.ok(!shown.includes('abcd1234efgh5678ijkl'), 'the token is masked')
  assert.ok(!shown.includes('ops@acme.example'), 'the address is masked')
  assert.equal((sendsOf(requests)[0][1] as { text: string }).text, 'Use token=abcd1234efgh5678ijkl and mail ops@acme.example')
})

test('G14: Enter while an input method composes sends nothing', async () => {
  const { c, requests } = rig()
  c.open(term)
  await tick()
  c.input('Hello acme')
  assert.equal(c.key({ key: 'Enter', shiftKey: false, isComposing: true }), false)
  await tick()
  assert.deepEqual(sendsOf(requests), [])
})

test('G14: a send names the session the drawer shows', async () => {
  const { c, requests } = rig()
  c.open(term)
  await tick()
  c.input('Hello acme')
  c.send()
  await tick()
  assert.deepEqual(sendsOf(requests), [['graph.chat.send', { id: 'tA:l', text: 'Hello acme', shown: 'term_a' }]])
})

test('G14: a card with no session to send to offers no Send', async () => {
  assert.deepEqual(drawerActions({ ...term, kind: 'chat', handle: null }), { send: false, openInOrca: false, close: false })
  assert.deepEqual(drawerActions({ ...term, engine: '' }), { send: false, openInOrca: true, close: true })
  const { c, requests } = rig()
  c.open({ ...term, kind: 'chat', handle: null })
  await tick()
  c.input('Hello acme')
  c.send()
  await tick()
  assert.deepEqual(sendsOf(requests), [])
})

test("G14: when the card's agent moves to another session the drawer keeps the one it opened and sends nothing", async () => {
  const { c, requests, last } = rig()
  c.open(term)
  await tick()
  c.input('Draft for the first acme session')
  c.sync({ ...term, handle: 'term_other' })
  assert.equal(last()?.card?.handle, 'term_a', 'the handle opened is kept')
  assert.match(last()?.error ?? '', /another session/)
  c.send()
  await tick()
  assert.deepEqual(sendsOf(requests), [])
})

test('G14: a moved drawer reads nothing more, so it never shows the other session under the one it kept', async () => {
  const { c, requests } = rig()
  c.open(term)
  await tick()
  c.sync({ ...term, handle: 'term_other' })
  c.update()
  await tick()
  assert.deepEqual(requests.map((r) => r[0]), ['graph.chat.read'])
})

test('G14: a new agent session under the same terminal marks the drawer moved', async () => {
  const { c, requests, last } = rig()
  c.open({ ...term, session: 's1' })
  await tick()
  c.sync({ ...term, session: 's2' })
  assert.equal(last()?.moved, true)
  c.input('Hello acme')
  c.send()
  c.update()
  await tick()
  assert.deepEqual(requests.map((r) => r[0]), ['graph.chat.read'])
})

test('G14: the drawer names the session it was opened on in each read and send', async () => {
  const { c, requests } = rig()
  c.open({ ...term, session: 'sa' })
  await tick()
  c.input('Hello acme')
  c.send()
  await tick()
  assert.deepEqual(requests, [
    ['graph.chat.read', { id: 'tA:l', session: 'sa' }],
    ['graph.chat.send', { id: 'tA:l', text: 'Hello acme', shown: 'term_a', shownSession: 'sa' }],
  ])
})

test('G14: a read answered after the drawer was closed and opened again paints nothing', async () => {
  const requests: string[] = []
  const answers: ((v: unknown) => void)[] = []
  let last: DrawerState | null = null
  const c = createDrawerController({
    request: (name) => { requests.push(name); return new Promise((r) => { answers.push(r) }) },
    render: (s) => { last = s },
  })
  c.open(term)
  c.close()
  c.open(term)
  answers[0]({ ok: true, at: 1, messages: [{ role: 'assistant', text: 'Answer of the first acme open' }] })
  await tick()
  assert.deepEqual((last as DrawerState | null)?.items, [])
  answers[1]({ ok: true, at: 2, messages: [{ role: 'assistant', text: 'Answer of the second acme open' }] })
  await tick()
  assert.equal((last as DrawerState | null)?.items.length, 1)
})

test('G14: a successful read clears an earlier read error', async () => {
  let fail = true
  let last: DrawerState | null = null
  const c = createDrawerController({
    request: async () => (fail ? { ok: false, message: 'Acme read failed' } : { ok: true, at: 1, messages: [] }),
    render: (s) => { last = s },
  })
  c.open(term)
  await tick()
  assert.equal((last as DrawerState | null)?.error, 'Acme read failed')
  fail = false
  c.update()
  await tick()
  assert.equal((last as DrawerState | null)?.error, null)
})

test('G14: a moved drawer does not focus the terminal of the new session', async () => {
  const { c, requests } = rig()
  c.open(term)
  await tick()
  c.sync({ ...term, handle: 'term_other' })
  c.openInOrca()
  await tick()
  assert.deepEqual(requests.map((r) => r[0]), ['graph.chat.read'])
})

test('G14: a moved drawer offers neither Send nor Open in Orca, so its line is the one thing left to read', () => {
  assert.deepEqual(shownActions({ card: term, moved: true }), { send: false, sendAgain: false, openInOrca: false, close: false })
  assert.deepEqual(shownActions({ card: { ...term, engine: 'unknown' }, moved: true }), { send: false, sendAgain: false, openInOrca: false, close: false })
  assert.deepEqual(shownActions({ card: term }), { send: true, sendAgain: false, openInOrca: true, close: true })
  assert.deepEqual(shownActions({ card: { ...term, engine: 'unknown', bot: true } }), { send: false, sendAgain: false, openInOrca: false, close: false })
})

test('G14: a drawer that cannot send says why as soon as it opens, and keeps saying it', async () => {
  for (const card of [{ ...term, engine: 'unknown' }, { ...term, engine: 'unknown', bot: true }, { ...term, kind: 'chat' as const, handle: null }]) {
    const { c, last } = rig()
    c.open(card)
    assert.ok((last()?.error ?? '').length > 0, JSON.stringify(card))
    assert.ok(!/Open in Orca/.test(last()?.error ?? ''), 'no button named')
    await tick()
    c.update()
    await tick()
    assert.ok((last()?.error ?? '').length > 0, 'a read does not take it down')
    c.sync(card)
    assert.ok((last()?.error ?? '').length > 0, 'a refresh does not take it down')
  }
  const { c, last } = rig()
  c.open(term)
  assert.equal(last()?.error, null, 'a card that can send opens with no line')
})

test('G14: a failed read does not replace the reason a drawer cannot send', async () => {
  let last: DrawerState | null = null
  const c = createDrawerController({
    request: async () => ({ ok: false, message: 'agent not found' }),
    render: (s) => { last = s },
  })
  c.open({ ...term, handle: null })
  await tick()
  assert.equal((last as DrawerState | null)?.error, 'Orca gives no session for this card, so there is nothing to reply to here.')
  c.open({ ...term, engine: 'unknown' })
  await tick()
  c.update()
  await tick()
  assert.equal((last as DrawerState | null)?.error, 'Orca does not see a running agent in this terminal, so there is nothing to reply to here.')
})

test('G14: the reason line follows the card on a refresh', async () => {
  const { c, last } = rig()
  c.open(term)
  await tick()
  c.sync({ ...term, engine: 'unknown' })
  assert.equal(last()?.error, 'Orca does not see a running agent in this terminal, so there is nothing to reply to here.')
  c.sync(term)
  assert.equal(last()?.error, null)
})

test('G14: a read error does not hide the reason once a refresh makes the card unable to send', async () => {
  let last: DrawerState | null = null
  const c = createDrawerController({
    request: async () => ({ ok: false, message: 'Acme read failed' }),
    render: (s) => { last = s },
  })
  c.open(term)
  await tick()
  assert.equal((last as DrawerState | null)?.error, 'Acme read failed')
  c.sync({ ...term, engine: 'unknown' })
  assert.equal((last as DrawerState | null)?.error, 'Orca does not see a running agent in this terminal, so there is nothing to reply to here.')
})
