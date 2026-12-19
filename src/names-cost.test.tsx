import { afterEach, mockHost, mount, test, type TestPanel } from 'orca/testing'
import assert from 'node:assert/strict'
import * as panel from './panel'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

let view: TestPanel | undefined
afterEach(() => view?.unmount())

test('an agent is named by its own conversation, not by its workspace', () => {
  const t = buildTree({
    worktrees: [worktree({ agents: [
      agent({ paneKey: 'tA:l', address: 'term_a', conversationName: 'AGENT 7: acme build' }),
      agent({ paneKey: 'tB:l', address: 'term_b', conversationName: 'COORDINATOR' }),
      agent({ paneKey: 'structured-agent-session-s1:x', address: 'orca_session_id:s1', conversationName: 'main' }),
    ] })],
    terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l')], dispatches: [], runs: [],
  })
  assert.equal(t.agents['tA:l'].title, 'AGENT 7: acme build')
  assert.equal(t.agents['tB:l'].title, 'COORDINATOR')
  assert.equal(t.agents['structured-agent-session-s1:x'].title, 'acme-portal · main', 'a name equal to the workspace keeps the workspace label')
})

test('a task title still wins over the conversation name', () => {
  const t = buildTree({
    worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme', conversationName: 'AGENT 7' })] })],
    terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [],
  })
  assert.equal(t.agents['tA:l'].title, 'Build acme')
})

test('a conversation name is masked and a branch equal name is skipped', () => {
  const t = buildTree({
    worktrees: [worktree({ displayName: 'acme work', branch: 'feat/acme-x', isMainWorktree: false, agents: [
      agent({ paneKey: 'tA:l', address: 'term_a', conversationName: 'mail ops@acme.example' }),
      agent({ paneKey: 'tB:l', address: 'term_b', conversationName: 'feat/acme-x' }),
    ] })],
    terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l')], dispatches: [], runs: [],
  })
  assert.doesNotMatch(t.agents['tA:l'].title, /ops@acme\.example/)
  assert.match(t.agents['tA:l'].title, /^mail /)
  assert.notEqual(t.agents['tB:l'].title, 'feat/acme-x', 'a name equal to the branch is skipped')
})

const T = buildTree({
  worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme' })] })],
  terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [],
})
function host(extra: Record<string, unknown>, collapsed: Record<string, boolean> = {}) {
  return mockHost({ requests: {
    'graph.snapshot': () => ({ tree: T, at: 1, error: null, ...extra }),
    'graph.collapsed.get': () => collapsed,
    'graph.collapsed.set': () => ({ ok: true }),
    'graph.cleanup.scan': () => ({ rows: [], at: null, error: 'git not found' }),
    'graph.open': () => ({ ok: true }),
  } as never })
}
const WS = { id: 'ws:wt-main', kind: 'workspace', label: 'acme-portal · main', project: 'acme-portal', tokens: 412_000_000, sessions: 3, workers: 0, workspaces: ['acme-portal · main'], agentId: null }

test('each Cost group says its period', async () => {
  view = await mount(panel, { host: host({ cost: { workspaces: [WS], tasks: [], price: null, money: {}, note: null, error: null }, tokensToday: { total: 70_900_000, since: null } }) })
  assert.ok(view.find({ text: 'Today, since 00:00' }), 'the Today row says its period')
  assert.ok(view.find({ text: "All time, every session the plugin reads" }), 'the workspace rows say theirs')
  const texts = view.findAll({ type: 'Text' }).map((e) => e.text)
  assert.ok(texts.indexOf('Today, since 00:00') >= 0)
  assert.ok(texts.indexOf('Today, since 00:00') < texts.indexOf("All time, every session the plugin reads"), texts.join(' | '))
  const rows = view.findAll({ type: 'KeyValue' }).map((e) => e.text)
  assert.equal(rows.length, 2, rows.join(' | '))
  assert.match(rows[0], /Today/)
  assert.doesNotMatch(rows[0], /412\.0M/)
  assert.match(rows[1], /acme-portal · main.*412\.0M/)
})

test('a partial Today says the time it started counting', async () => {
  const since = new Date(2026, 11, 18, 9, 26).getTime()
  view = await mount(panel, { host: host({ cost: { workspaces: [], tasks: [], price: null, money: {}, note: null, error: null }, tokensToday: { total: 1_000, since } }) })
  assert.ok(view.find({ text: 'Today, since 09:26' }))
  assert.equal(view.find({ text: "All time, every session the plugin reads" }), null, 'no all time caption without all time rows')
})

test('every section warning carries an English title of ours', async () => {
  view = await mount(panel, { host: host({
    direction: { path: '', plans: [], error: 'The plan file could not be read' },
    cost: { workspaces: [], tasks: [], price: null, money: {}, note: null, error: 'Session history is not available' },
    tokensToday: { total: null, since: null },
    accounts: { list: [], forecast: null, error: 'accounts unreadable' },
  }, { 'section:cleanup': false }) })
  await view.settled()
  const titles = view.findAll({ type: 'Callout' }).map((c) => c.props.title).sort()
  assert.deepEqual(titles, ['Accounts not available', 'Cleanup not available', 'Cost not available', 'Plan not shown'])
})

test('the top level warning carries an English title of ours', async () => {
  view = await mount(panel, { host: host({ error: 'Orca CLI not found' }) })
  const titles = view.findAll({ type: 'Callout' }).map((c) => c.props.title)
  assert.deepEqual(titles, ['Orca not readable'])
})

test('Direction has no section while no plan path is set, and keeps its warning when the one set cannot be read', async () => {
  const none = { workspaces: [], tasks: [], price: null, money: {}, note: null, error: null }
  view = await mount(panel, { host: host({ cost: none, tokensToday: { total: null, since: null }, direction: { path: '', plans: [], error: 'No plan file set' } }) })
  assert.equal(view.find({ text: 'No plan file set' }), null)
  assert.equal(view.find({ label: /Direction/ }), null)
  assert.ok(!view.findAll({ type: 'Callout' }).some((c) => c.props.title === 'Plan not shown'))
  await view.unmount()
  view = await mount(panel, { host: host({ cost: none, tokensToday: { total: null, since: null }, direction: { path: '', plans: [], error: 'No file or folder at the plan path' } }) })
  assert.ok(view.findAll({ type: 'Callout' }).some((c) => c.props.title === 'Plan not shown'))
})
