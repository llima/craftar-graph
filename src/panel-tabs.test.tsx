import { afterEach, assert, mockHost, mount, test, type TestPanel, type TreeSnapshot } from 'orca/testing'
import * as panel from './panel'
import { buildTree } from './model'
import { feedCards, plainLine, taskRows, waitingCount } from './views'
import * as canvasViews from './canvas/views'
import { todayEntries, newTodayMemory, noteStates, buildDigest } from './today'
import type { RawWorktree, Tree } from './types'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

let view: TestPanel | undefined
afterEach(() => view?.unmount())

const build = (worktrees: RawWorktree[]): Tree => buildTree({ worktrees, terminals: worktrees.flatMap((w) => (w.agents ?? []).map((a) => terminal(String(a.address), String(a.paneKey).split(':')[0], 'l'))), dispatches: [], runs: [] })
const ag = (id: string, over: object = {}) => agent({ paneKey: `${id}:l`, address: `term_${id}`, conversationName: `acme ${id}`, stateStartedAt: Date.now() - 9 * 60_000, ...over })
// Two agents of the same name in the same Orca session, both waiting
const twin = { taskTitle: 'Build acme', orcaSessionId: 's1', state: 'waiting', lastAssistantMessage: 'Which colour?\nprogress 40%' }
const tree = build([worktree({ agents: [ag('tA', twin), ag('tB', twin), ag('tC', { taskTitle: 'Test acme' })] })])
const todayOf = (t: Tree) => ({ digest: buildDigest({ tree: t, tokensToday: null, accounts: [], since: 1 }), entries: todayEntries({ tree: t, mem: newTodayMemory(1), accounts: [], now: 2 }) })
const snapOf = (t: Tree, over: object = {}) => ({ tree: t, at: 1, error: null, today: todayOf(t), ...over })
let asked = 0
let opened: string[] = []
let answer: unknown = { ok: true }
const host = (snap: object = snapOf(tree)) => mockHost({ requests: {
  'graph.snapshot': () => JSON.parse(JSON.stringify(snap)),
  'graph.open': (i: unknown) => { opened.push((i as { id: string }).id); return { ok: true } },
  'graph.canvas.open': () => { asked++; return answer },
} as never })
const open = async (snap?: object, tab = 'feed') => {
  view = await mount(panel, { host: host(snap) })
  if (tab !== 'feed') await view.select({ label: 'Views' }, tab)
  return view
}

// A repeated key, for which Orca refuses the whole panel, is said on the console
const said: string[] = []
const before = { error: console.error, warn: console.warn }
afterEach(() => { Object.assign(console, before); said.length = 0; opened = [] })
const listen = () => { console.error = console.warn = (...a: unknown[]) => { said.push(a.join(' ')) } }
const complaints = () => [...said, ...view!.errors.map((e) => JSON.stringify(e)), ...view!.warnings]

type Drawn = { badge: string; name: string; aside: string; lines: { text: string; truncate: boolean }[]; press: boolean }
const textOf = (n: TreeSnapshot | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(textOf).join(''))
const every = (n: TreeSnapshot | string | null, type: string, out: TreeSnapshot[] = []): TreeSnapshot[] => {
  if (!n || typeof n === 'string') return out
  if (n.type === type) out.push(n)
  for (const c of n.children ?? []) every(c, type, out)
  return out
}
/** The rows drawn, and that each is in the one form: a badge and a name on one line, then its other lines. */
const rows = (): Drawn[] => every(view!.tree() as TreeSnapshot, 'ListItem').map((li) => {
  const texts = every(li, 'Text'), name = texts.find((x) => x.props?.weight === 'semibold')!
  const head = every(li, 'Box').find((b) => b.props?.direction === 'row')!
  const aside = every(head, 'Text').filter((x) => x !== name)
  assert.equal(name.props?.truncate, true, 'a name stays on one line')
  assert.equal(li.props?.title, undefined)
  assert.equal(li.props?.description, undefined)
  return {
    badge: textOf(every(head, 'Badge')[0]), name: textOf(name), aside: aside.map(textOf).join(''), press: li.props?.onPress !== undefined,
    lines: texts.filter((x) => x !== name && !aside.includes(x)).map((x) => ({ text: textOf(x), truncate: x.props?.truncate === true })),
  }
})
const groups = () => view!.findAll({ type: 'Collapsible' }).map((c) => `${c.props.title}${c.props.open ? '' : ' closed'}`)

test('two tabs: Feed is first and opens first, and says how many wait', async () => {
  await open()
  assert.equal(view!.find({ label: 'Views' })!.props.value, 'feed')
  assert.deepEqual(view!.findAll({ type: 'Tab' }).map((x) => x.props.label), ['Feed (2)', 'Tasks'])
  assert.equal(waitingCount(feedCards(tree)), 2)
})

test('both tabs come from the Canvas\'s own functions, draw one form of row and no card, and keep two agents of one name apart', async () => {
  listen()
  assert.equal(canvasViews.feedCards, feedCards)
  assert.equal(canvasViews.taskRows, taskRows)
  await open()
  assert.deepEqual(rows().map((r) => [r.badge, r.name, r.aside]), [['needs you', 'Build acme', '9 min'], ['needs you', 'Build acme', '9 min']])
  assert.deepEqual(complaints(), [], 'Feed')
  await view!.select({ label: 'Views' }, 'tasks')
  assert.deepEqual(rows().map((r) => [r.badge, r.name, r.aside]), [['needs you', 'Build acme', '40% \u00b7 9 min'], ['needs you', 'Build acme', '40% \u00b7 9 min'], ['working', 'Test acme', '9 min']])
  assert.equal(view!.findAll({ type: 'Card' }).length, 0)
  assert.deepEqual(complaints(), [], 'Tasks')
})

test('the name is the title and the task the second line, both without the team\'s marks and line breaks', async () => {
  const t = build([worktree({ agents: [ag('t1', { conversationName: '[AGENTE 7] acme cart', prompt: '\u{1F7E6} [COORDENADOR] [AGENTE 7] Build the cart of acme', toolName: 'Bash', toolInput: 'npm test' }), ag('t2', { taskTitle: 'acme refunds', toolName: 'Bash', toolInput: 'npm test' })] })])
  await open(snapOf(t), 'tasks')
  assert.deepEqual(rows().map((r) => [r.name, r.lines]), [
    ['acme cart', [{ text: 'Build the cart of acme', truncate: true }]],
    ['acme refunds', [{ text: 'Bash: npm test', truncate: true }]],
  ])
  assert.ok(!/claude|main/.test(view!.findAll({ type: 'ListItem' }).map((x) => x.text).join(' ')), 'no engine and no branch')
})

test('plainLine takes out only the marks of a team', () => {
  assert.equal(plainLine('\u{1F7E9} [USER, as said]: yes,\n  go'), 'yes, go')
  assert.equal(plainLine('[AGENT 12] fix the cart'), 'fix the cart')
  for (const same of ['[acme] fix the cart', '[BUG] cart', 'fix [AGENT 1] cart', '3 carts', '\u{1F7E6} carts', '[AGENT 12]', '']) assert.equal(plainLine(same), same)
})

test('the project is named only when the list holds more than one', async () => {
  const one = worktree({ agents: [ag('t1', { prompt: 'Build the cart' })] })
  await open(snapOf(build([one])), 'tasks')
  assert.equal(rows()[0].lines[0].text, 'Build the cart')
  view!.unmount()
  await open(snapOf(build([one, worktree({ worktreeId: 'w2', repo: 'acme-shop', path: '/home/acme/shop', agents: [ag('t2', { prompt: 'Build the door' })] })])), 'tasks')
  assert.deepEqual(rows().map((r) => r.lines[0].text).sort(), ['acme-portal \u00b7 Build the cart', 'acme-shop \u00b7 Build the door'])
})

test('Tasks: groups with their count, who needs you first, none empty, and Finished closed until it is opened', async () => {
  const t = build([worktree({ agents: [ag('t1', { state: 'done' }), ag('t2'), ag('t3', { workingMode: 'monitoring' }), ag('t4', { state: 'waiting' }), ag('t5', { state: 'done' })] })])
  await open(snapOf(t), 'tasks')
  assert.deepEqual(groups(), ['Needs you (1)', 'Working (1)', 'Waits for workers (1)', 'Finished (2) closed'])
  await view!.toggle({ label: 'Finished (2)' })
  await view!.toggle({ label: 'Working (1)' })
  assert.deepEqual(groups(), ['Needs you (1)', 'Working (1) closed', 'Waits for workers (1)', 'Finished (2)'])
  view!.unmount()
  await open(snapOf(build([worktree({ agents: [ag('t2')] })])), 'tasks')
  assert.deepEqual(groups(), ['Working (1)'])
})

test('a press on a Tasks row only chooses it: its details and Open session stand below, for one with a terminal', async () => {
  const t = build([worktree({ agents: [ag('t1', { prompt: 'Build the cart' }), ag('t2')] })])
  t.agents['t2:l'].handle = 'orca_session_id:acme'
  await open(snapOf(t), 'tasks')
  assert.equal(view!.find({ text: 'Open session' }), null)
  await view!.press({ type: 'ListItem', text: /acme t1/ })
  assert.deepEqual(opened, [], 'a press opens nothing')
  assert.deepEqual(every(view!.tree() as TreeSnapshot, 'ListItem').map((x) => x.props?.current), [true, false])
  assert.ok(view!.find({ text: /Link/ }), 'the details')
  assert.equal(rows().length, 2, 'the other row stays')
  await view!.press({ text: 'Open session' })
  assert.deepEqual(opened, ['t1:l'])
  await view!.press({ type: 'ListItem', text: /acme t2/ })
  assert.equal(view!.find({ text: 'Open session' }), null, 'a chat has no terminal')
  assert.deepEqual(complaints(), [])
})

test('Feed: the open question in full, then who is stuck and why, the digest as pairs, and today with nobody twice', async () => {
  const question = `Which colour should the acme door have? ${'It is seen from the street. '.repeat(12)}(Red \u00b7 Green)`.replace(/\s+/g, ' ')
  const agents = (state: string) => [ag('t1', { state: 'waiting' }), ag('t2'), ag('t3', { state, prompt: 'Paint the fence' })]
  const t = build([worktree({ agents: agents('done') })]), mem = newTodayMemory(1)
  noteStates(mem, build([worktree({ agents: agents('working') })]), 1)
  const now = Date.now()
  noteStates(mem, t, now)
  t.agents['t1:l'].asks = question
  t.agents['t2:l'].stuck = { kind: 'idle', minutes: 45 }
  const accounts = [{ key: 'k', provider: 'claude', label: 'Claude', active: true, plan: null, note: null, windows: [{ label: 'Week', used: 77, resetsAt: null }] }]
  await open({ tree: t, at: 1, error: null, today: { digest: buildDigest({ tree: t, tokensToday: { total: 5_000, since: null }, accounts, since: new Date(2025, 2, 31, 8, 5).getTime() }), entries: todayEntries({ tree: t, mem, accounts, now }) } })
  assert.deepEqual(rows().map((r) => [r.badge, r.name, r.lines, r.press]), [
    ['needs you', 'acme t1', [{ text: question, truncate: false }], false],
    ['stuck', 'acme t2', [{ text: 'no activity for 45 min', truncate: true }], false],
    ['finished', 'acme t3', [{ text: 'Paint the fence', truncate: true }], false],
    ['limit', 'Claude', [{ text: 'Week: 77% used', truncate: true }], false],
  ].sort((a, b) => order(a) - order(b)))
  const pairs = view!.findAll({ type: 'KeyValue' }).flatMap((k) => k.props.items as { label: string; value: string }[])
  assert.deepEqual(pairs.map((p) => `${p.label}: ${p.value}`), ['Working: 1', 'Waiting: 1', 'Stuck: 1', 'Finished since 08:05: 1', 'Tokens today: 5.0k', 'Tightest limit: Claude Week 77%'])
  assert.deepEqual(complaints(), [])
})
// Two entries of one moment stand in the order of their ids
const order = (r: unknown[]) => ['needs you', 'stuck', 'limit', 'finished'].indexOf(String(r[0]))

test('Feed: an agent that finished and works again is not said to have finished its new task', async () => {
  const at = (state: string, prompt: string) => build([worktree({ agents: [ag('t1', { state, prompt })] })])
  const mem = newTodayMemory(1), now = Date.now()
  noteStates(mem, at('working', 'Fix the cart'), 1)
  noteStates(mem, at('done', 'Fix the cart'), now)
  for (const [t, line] of [[at('done', 'Fix the cart'), ['Fix the cart']], [at('working', 'Paint the fence'), []]] as const) {
    await open({ tree: t, at: 1, error: null, today: { digest: todayOf(t).digest, entries: todayEntries({ tree: t, mem, accounts: [], now }) } })
    assert.deepEqual(rows().map((r) => [r.badge, r.name, r.lines.map((l) => l.text)]), [['finished', 'acme t1', line]])
    view!.unmount()
  }
  view = undefined
})

test('an agent held at a permission request says for how long, in both tabs', async () => {
  const t = build([worktree({ agents: [ag('t1', { state: 'waiting', prompt: 'Fix the cart' })] })])
  t.agents['t1:l'].stuck = { kind: 'permission', minutes: 25 }
  for (const tab of ['feed', 'tasks']) {
    await open(snapOf(t), tab)
    assert.equal(rows()[0].lines.at(-1)!.text, 'waiting on a permission request for 25 min \u00b7 Fix the cart', tab)
    view!.unmount()
  }
  view = undefined
})

test('Open Canvas is one small button above the tabs, also with no agent or an error, and the + menu is named only when it cannot work', async () => {
  asked = 0
  await open()
  for (const tab of ['feed', 'tasks']) {
    await view!.select({ label: 'Views' }, tab)
    assert.equal(view!.find({ text: 'Open Canvas' })!.props.size, 'sm', tab)
  }
  assert.equal(view!.find({ text: /\+ menu/ }), null)
  assert.equal(asked, 0, 'nothing is asked without a click')
  answer = { ok: false, message: 'Use the + menu' }
  await view!.press({ text: 'Open Canvas' })
  assert.equal(asked, 1)
  assert.ok(view!.find({ text: 'Use the + menu' }))
  answer = { ok: true }
  await view!.press({ text: 'Open Canvas' })
  assert.equal(view!.find({ text: 'Use the + menu' }), null)
  view!.unmount()
  for (const snap of [{ tree: { projects: [], agents: {} }, at: 1, error: null }, { tree, at: 1, error: 'Orca CLI not found' }]) {
    await open(snap)
    assert.ok(view!.find({ text: 'Open Canvas' }))
    assert.equal(view!.find({ text: /Orca CLI not found/ }) !== null, snap.error !== null)
    assert.equal(view!.find({ text: /\+ menu/ }), null)
    view!.unmount()
  }
  view = undefined
})

test('very long names and one unbroken word: only a question wraps, and every other text is cut', async () => {
  const word = 'acme'.repeat(60)
  const t = build([worktree({ agents: [ag('t1', { conversationName: word, prompt: word, state: 'waiting', lastAssistantMessage: word }), ag('t2', { conversationName: `acme ${word}`, prompt: `/home/acme/${word}` })] })])
  listen()
  for (const tab of ['feed', 'tasks']) {
    await open(snapOf(t), tab)
    for (const r of rows()) for (const [i, l] of r.lines.entries()) assert.ok(l.truncate || (tab === 'feed' && r.badge === 'needs you' && i === 0), `${tab}: ${l.text.slice(0, 20)}`)
    assert.deepEqual(complaints(), [], tab)
    view!.unmount()
  }
  view = undefined
})
