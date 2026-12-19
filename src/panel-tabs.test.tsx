import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import * as panel from './panel'
import { buildTree } from './model'
import { feedCards, taskRows, waitingCount } from './views'
import * as canvasViews from './canvas/views'
import { todayEntries, newTodayMemory, buildDigest } from './today'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

let view: TestPanel | undefined
afterEach(() => view?.unmount())

// Two agents of the same name in the same Orca session, both waiting
const twin = { taskTitle: 'Build acme', orcaSessionId: 's1', state: 'waiting', lastAssistantMessage: 'Which colour?\nprogress 40%' }
const tree = buildTree({
  worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', ...twin }), agent({ paneKey: 'tB:l', address: 'term_b', ...twin }), agent({ paneKey: 'tC:l', address: 'term_c', taskTitle: 'Test acme' })] })],
  terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l'), terminal('term_c', 'tC', 'l')], dispatches: [], runs: [],
})
const today = { digest: buildDigest({ tree, tokensToday: null, accounts: [], since: 1 }), entries: todayEntries({ tree, mem: newTodayMemory(1), cleanup: null, accounts: [], now: 2 }) }
let asked = 0
let answer: unknown = { ok: true }
const host = (snap: object = { tree, at: 1, error: null, today }) => mockHost({ requests: {
  'graph.snapshot': () => JSON.parse(JSON.stringify(snap)),
  'graph.collapsed.get': () => ({}),
  'graph.collapsed.set': () => ({ ok: true }),
  'graph.canvas.open': () => { asked++; return answer },
} as never })

// A repeated key, for which Orca refuses the whole panel, is said on the console
const said: string[] = []
const before = { error: console.error, warn: console.warn }
afterEach(() => { Object.assign(console, before) })
const complaints = () => [...said, ...view!.errors.map((e) => JSON.stringify(e)), ...view!.warnings]

test('three tabs: Overview is first and the default, and Feed says how many wait', async () => {
  view = await mount(panel, { host: host() })
  const tabs = view.find({ label: 'Views' })!
  assert.equal(tabs.props.value, 'overview')
  assert.deepEqual(view.findAll({ type: 'Tab' }).map((x) => x.props.label), ['Overview', 'Feed (2)', 'Tasks'])
  assert.ok(view.find({ label: 'Agents' }))
  assert.equal(waitingCount(feedCards(tree)), 2)
})

test('Feed and Tasks come from the Canvas\'s own functions, and two agents of one name and session keep two rows', async () => {
  console.error = console.warn = (...a: unknown[]) => { said.push(a.join(' ')) }
  assert.equal(canvasViews.feedCards, feedCards)
  assert.equal(canvasViews.taskRows, taskRows)
  view = await mount(panel, { host: host() })
  await view.select({ label: 'Views' }, 'feed')
  assert.equal(view.findAll({ text: /Which colour\?/ }).length >= 2, true)
  assert.ok(view.find({ text: /2 waiting/ }), 'the digest')
  assert.deepEqual(complaints(), [], 'Feed')
  await view.select({ label: 'Views' }, 'tasks')
  const cards = view.findAll({ type: 'Card' })
  assert.deepEqual(cards.map((c) => c.props.title), ['Build acme', 'Build acme', 'Test acme'])
  assert.match(String(cards[0].props.description), /^needs you, 40% done, claude, main/)
  assert.deepEqual(complaints(), [], 'Tasks')
})

test('Open Canvas stands on every tab and with no agent or an error, and says what the worker answers', async () => {
  asked = 0
  view = await mount(panel, { host: host() })
  for (const tab of ['overview', 'feed', 'tasks']) {
    await view.select({ label: 'Views' }, tab)
    assert.ok(view.find({ text: 'Open Canvas' }), tab)
  }
  assert.equal(asked, 0, 'nothing is asked without a click')
  answer = { ok: false, message: 'Use the + menu' }
  await view.press({ text: 'Open Canvas' })
  assert.equal(asked, 1)
  assert.ok(view.find({ text: 'Use the + menu' }))
  answer = { ok: true }
  await view.press({ text: 'Open Canvas' })
  assert.equal(view.find({ text: 'Use the + menu' }), null)
  view.unmount()
  for (const snap of [{ tree: { projects: [], agents: {} }, at: 1, error: null }, { tree, at: 1, error: 'Orca CLI not found' }]) {
    view = await mount(panel, { host: host(snap) })
    assert.ok(view.find({ text: 'Open Canvas' }))
    view.unmount()
  }
  view = undefined
})
