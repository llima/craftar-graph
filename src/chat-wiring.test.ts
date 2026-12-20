import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDrawerController, type DrawerState } from './canvas/drawer-controller'
import { drawerActions, type ChatCard } from './chat'

const term: ChatCard = { id: 'tA:l', name: 'AGENT 3', engine: 'claude', state: 'waiting', project: 'acme-portal', branch: 'main', kind: 'terminal' }
const plain: ChatCard = { ...term, id: 'tU:l', engine: 'unknown' }
const chat: ChatCard = { ...term, id: 'tC:l', kind: 'chat' }
const botTerm: ChatCard = { ...term, id: 'tB:l', bot: true }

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

test('G14: what a drawer offers: a bot card sends with no Open in Orca; a terminal Orca does not see as an agent only opens; a chat is read only', () => {
  assert.deepEqual(drawerActions(term), { send: true, openInOrca: true, close: false })
  assert.deepEqual(drawerActions(chat), { send: false, openInOrca: false, close: false })
  assert.deepEqual(drawerActions(botTerm), { send: true, openInOrca: false, close: false })
  assert.deepEqual(drawerActions({ ...chat, bot: true }), { send: false, openInOrca: false, close: false })
  assert.deepEqual(drawerActions(plain), { send: false, openInOrca: true, close: false })
})

test('G14: a bot card never asks for Open in Orca', async () => {
  const { c, requests } = rig()
  c.open(botTerm)
  await tick()
  c.openInOrca()
  await tick()
  assert.deepEqual(requests.map((r) => r[0]), ['graph.chat.read'])
})

test('G14: a terminal Orca does not see as an agent sends nothing and says why', async () => {
  const { c, requests, last } = rig()
  c.open(plain)
  await tick()
  c.input('Hello acme')
  c.send()
  await tick()
  assert.deepEqual(requests.map((r) => r[0]), ['graph.chat.read'])
  assert.match(last()?.error ?? '', /Nothing was sent/)
})

test('G14: a new snapshot refreshes the open card and keeps the draft; a vanished agent closes the drawer', async () => {
  const { c, last } = rig()
  c.open(term)
  await tick()
  c.input('Draft for acme')
  c.sync({ ...term, state: 'working' })
  await tick()
  assert.equal(last()?.card?.state, 'working')
  assert.equal(last()?.text, 'Draft for acme')
  assert.equal(last()?.open, true)
  c.sync({ ...term, id: 'other' })
  assert.equal(last()?.card?.id, 'tA:l', 'a card of another id changes nothing')
  c.sync(null)
  assert.equal(last()?.open, false)
})

test('G14: a refreshed bot card stays a bot card', async () => {
  const { c, last } = rig()
  c.open(botTerm)
  await tick()
  c.sync({ ...term, id: 'tB:l', state: 'done' })
  assert.equal(last()?.card?.bot, true)
  assert.equal(last()?.card?.state, 'done')
})
