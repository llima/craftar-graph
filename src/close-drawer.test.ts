import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDrawerController, type DrawerState } from './canvas/drawer-controller'
import { closeAsk, drawerActions, type ChatCard } from './chat'

const term: ChatCard = { id: 'tA:l', name: 'AGENT 3', engine: 'claude', state: 'done', project: 'acme-portal', branch: 'main', kind: 'terminal', handle: 'term_a', session: 'sa' }
const chat: ChatCard = { ...term, id: 'chat:x', kind: 'chat', handle: 'orca_session_id:x' }
const tick = () => new Promise((r) => setTimeout(r, 0))
function rig(close: (input: unknown) => unknown = () => ({ ok: true })) {
  const requests: [string, unknown][] = []
  let last: DrawerState | null = null
  const c = createDrawerController({
    request: async (name, input) => {
      requests.push([name, input])
      if (name === 'graph.agent.close') return close(input)
      if (name === 'graph.chat.read') return { ok: true, at: 1, messages: [] }
      return { ok: true }
    },
    render: (s) => { last = s },
  })
  return { c, closes: () => requests.filter((r) => r[0] === 'graph.agent.close'), last: () => last as DrawerState | null }
}

test('close: offered for a terminal agent with a handle, never a chat, a bot or a card with no address', () => {
  assert.equal(drawerActions(term).close, true)
  assert.equal(drawerActions(chat).close, false)
  assert.equal(drawerActions({ ...term, bot: true }).close, false)
  assert.equal(drawerActions({ ...term, handle: null }).close, false)
  assert.equal(drawerActions({ ...term, engine: 'unknown' }).close, true)
})

test('close: the question names what follows, for Claude Code and for the rest, and says working and coordinator', () => {
  assert.deepEqual(closeAsk(term), { title: 'Close this agent\u2019s terminal?', lines: ['The process ends. Claude keeps its session on disk, and you can resume it.'] })
  assert.deepEqual(closeAsk({ ...term, engine: 'codex' }).lines, ['The process ends. Its session stays on disk.'])
  assert.equal(closeAsk({ ...term, state: 'working' }).title, 'Close this agent\u2019s terminal? It is working.')
  assert.deepEqual(closeAsk({ ...term, coordinator: true }).lines, ['It coordinates a run of agents.', 'The process ends. Claude keeps its session on disk, and you can resume it.'])
})

test('close: the first press only asks; the second closes once, with the card\'s handle and session', async () => {
  const { c, closes, last } = rig()
  c.open(term)
  await tick()
  c.askClose()
  assert.equal(last()?.closing, 'ask')
  assert.equal(closes().length, 0)
  c.confirmClose()
  c.confirmClose()
  await tick()
  assert.deepEqual(closes(), [['graph.agent.close', { id: 'tA:l', shown: 'term_a', shownSession: 'sa' }]])
  assert.equal(last()?.closing, 'closed')
})

test('close: Cancel, another card, a closed drawer, a vanished agent or a moved one drop the question', async () => {
  for (const drop of [
    (c: ReturnType<typeof rig>['c']) => c.cancelClose(),
    (c: ReturnType<typeof rig>['c']) => c.open({ ...term, id: 'tB:l' }),
    (c: ReturnType<typeof rig>['c']) => c.close(),
    (c: ReturnType<typeof rig>['c']) => c.sync(null),
    (c: ReturnType<typeof rig>['c']) => c.sync({ ...term, session: 'sz' }),
  ]) {
    const { c, closes, last } = rig()
    c.open(term)
    await tick()
    c.askClose()
    drop(c)
    c.confirmClose()
    await tick()
    assert.equal(closes().length, 0)
    assert.notEqual(last()?.closing, 'ask')
  }
})

test('close: a chat card is never asked, and confirm without a question closes nothing', async () => {
  const { c, closes, last } = rig()
  c.open(chat)
  await tick()
  c.askClose()
  assert.notEqual(last()?.closing, 'ask')
  c.open(term)
  await tick()
  c.confirmClose()
  await tick()
  assert.equal(closes().length, 0)
})

test('close: a refusal is shown as the worker says it and nothing is tried again', async () => {
  const { c, closes, last } = rig(() => ({ ok: false, message: 'Orca did not close it: no. Use Open in Orca.' }))
  c.open(term)
  await tick()
  c.askClose()
  c.confirmClose()
  await tick()
  assert.equal(last()?.error, 'Orca did not close it: no. Use Open in Orca.')
  assert.equal(last()?.closing ?? null, null)
  assert.equal(closes().length, 1)
})

test('close: the question lapses after 30 s', async () => {
  const { c, closes, last } = rig()
  const t0 = Date.now
  let at = 1_000_000
  Date.now = () => at
  try {
    c.open(term)
    await tick()
    c.askClose()
    at += 31_000
    c.confirmClose()
    await tick()
    assert.equal(closes().length, 0)
    assert.notEqual(last()?.closing, 'ask')
  } finally { Date.now = t0 }
})

test('close: a terminal agent\'s card carries the Close terminal chip (shown when chosen); a chat\'s or a bot\'s does not', async () => {
  const { cardHtml } = await import('./canvas/render')
  const node = (kind: 'terminal' | 'chat', size: 'agent' | 'worker' | 'bot') => ({ card: { id: 'a', name: 'AGENT 3', engine: 'claude', state: 'done' as const, project: 'acme', branch: 'main', kind }, size, look: 'done' as const, what: null, log: [], workerOf: null, since: null, x: 0, y: 0, w: 320, h: 210 })
  assert.match(cardHtml(node('terminal', 'agent')), /<button class="cclose" type="button" tabindex="-1">Close terminal<\/button>/)
  assert.match(cardHtml(node('terminal', 'worker')), /class="cclose"/)
  assert.ok(!/cclose/.test(cardHtml(node('chat', 'agent'))))
  assert.ok(!/cclose/.test(cardHtml(node('terminal', 'bot'))))
  const { CSS: CANVAS_CSS } = await import('./canvas/styles')
  assert.match(CANVAS_CSS, /\.node \.cclose \{ display: none;/)
  assert.match(CANVAS_CSS, /\.node\.sel \.cclose \{ display: inline-flex;/)
})

test('review: a press after the question lapsed says so; a send in flight holds the close', async () => {
  const { c, closes, last } = rig()
  const t0 = Date.now
  let at = 1_000_000
  Date.now = () => at
  try {
    c.open(term)
    await tick()
    c.askClose()
    at += 31_000
    c.confirmClose()
    assert.match(last()?.error ?? '', /lapsed/)
  } finally { Date.now = t0 }
  let release!: (v: unknown) => void
  const r2 = rig()
  const held = createDrawerController({ request: async (name) => (name === 'graph.chat.send' ? new Promise((r) => { release = r }) : name === 'graph.chat.read' ? { ok: true, at: 1, messages: [] } : { ok: true }), render: () => {} })
  held.open(term)
  await tick()
  held.askClose()
  held.input('Hello acme')
  held.send()
  held.confirmClose()
  assert.notEqual(held.state().closing, 'closing')
  release({ ok: true })
  void r2
  assert.equal(closes().length, 0)
})
