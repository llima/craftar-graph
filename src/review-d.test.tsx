import { afterEach, mockHost, mount, test, type TestPanel } from 'orca/testing'
import assert from 'node:assert/strict'
import * as panel from './panel'
import { formatResetTime } from './view'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

let view: TestPanel | undefined
afterEach(() => view?.unmount())

test('reset times are local hours and minutes under a day, outside UTC too', () => {
  const before = process.env.TZ
  process.env.TZ = 'America/Sao_Paulo'
  try {
    const now = Date.UTC(2026, 11, 18, 12, 0, 0)
    const at = Date.UTC(2026, 11, 18, 15, 30, 0)
    assert.equal(formatResetTime(at, now), '12:30')
  } finally {
    if (before === undefined) delete process.env.TZ
    else process.env.TZ = before
  }
})

const T = buildTree({
  worktrees: [worktree({ agents: [
    agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme', state: 'working' }),
    agent({ paneKey: 'tB:l', address: 'term_b', taskTitle: 'Ask acme', state: 'waiting' }),
  ] })],
  terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l')], dispatches: [], runs: [],
})

test('a Today workspace entry shows its row even with Cleanup closed', async () => {
  let scans = 0
  const opened: string[] = []
  const h = mockHost({ requests: {
    'graph.snapshot': () => ({ tree: T, at: 1, error: null, today: { digest: { since: 1, workers: { working: 1, waiting: 1, done: 0 }, stuck: 0, tokens: { spent: null, partial: false }, tightest: null },
      entries: [{ kind: 'cleanup', id: 'wt-old', at: 1, title: 'feat/acme-old', line: 'ready to remove', agentId: null, worktreeKey: 'wt:wt-old',
        row: { name: 'feat/acme-old', idleDays: 20, merge: 'merged', outcome: null } }] } }),
    'graph.collapsed.get': () => ({}),
    'graph.collapsed.set': () => ({ ok: true }),
    'graph.cleanup.scan': () => { scans++; return { rows: [], at: 1, error: null } },
    'graph.open': (i: unknown) => { opened.push(String((i as { id: string }).id)); return { ok: true } },
  } as never })
  view = await mount(panel, { host: h })
  await view.press({ text: /ready to remove/ })
  await view.settled()
  assert.equal(scans, 0, 'choosing a Today entry runs no scan')
  assert.deepEqual(opened, [])
  assert.ok(view.find({ text: /Idle/ }), 'the workspace details show')
  assert.ok(view.find({ text: /20 days/ }), 'the idle days come from the entry')
})

test('when the chosen Waiting option goes away the tree is no longer filtered', async () => {
  let tree = structuredClone(T)
  tree.agents['tA:l'].stuck = { kind: 'idle', minutes: 40 }
  const h = mockHost({ requests: {
    'graph.snapshot': () => ({ tree, at: 1, error: null }),
    'graph.collapsed.get': () => ({}),
    'graph.collapsed.set': () => ({ ok: true }),
    'graph.open': () => ({ ok: true }),
  } as never })
  view = await mount(panel, { host: h })
  await view.select({ label: 'Show' }, 'waiting')
  // The waiting agent stops waiting; one agent stays stuck, so the filter stays but loses Waiting.
  tree = structuredClone(T)
  tree.agents['tB:l'].state = 'working'
  tree.agents['tA:l'].stuck = { kind: 'idle', minutes: 41 }
  await view.post('graph.changed', {})
  await view.settled()
  const drawn = JSON.stringify(view.tree())
  assert.ok(drawn.includes('tA:l') || drawn.includes('Build acme'), drawn.slice(0, 300))
  assert.ok(drawn.includes('tB:l') || drawn.includes('Ask acme'), 'the formerly waiting agent shows again: the filter is back to All')
})

test('the Today row belongs only to its own selection', async () => {
  const h = mockHost({ requests: {
    'graph.snapshot': () => ({ tree: T, at: 1, error: null, today: { digest: { since: 1, workers: { working: 1, waiting: 1, done: 0 }, stuck: 0, tokens: { spent: null, partial: false }, tightest: null },
      entries: [{ kind: 'cleanup', id: 'wt-old', at: 1, title: 'feat/acme-old', line: 'ready to remove', agentId: null, worktreeKey: 'wt:wt-old',
        row: { name: 'feat/acme-old', idleDays: 20, merge: 'merged', outcome: null } }] } }),
    'graph.collapsed.get': () => ({}),
    'graph.collapsed.set': () => ({ ok: true }),
    'graph.cleanup.scan': () => ({ rows: [], at: 1, error: null }),
    'graph.open': () => ({ ok: true }),
  } as never })
  view = await mount(panel, { host: h })
  await view.press({ text: /ready to remove/ })
  await view.settled()
  assert.ok(view.find({ text: /20 days/ }))
  await view.selectItem(view.find({ label: 'Agents' })!, 'tA:l')
  await view.settled()
  assert.equal(view.find({ text: /20 days/ }), null, 'selecting an agent drops the workspace row')
  await view.selectItem(view.find({ label: 'Agents' })!, 'wt:wt-main')
  await view.settled()
  assert.equal(view.find({ text: /20 days/ }), null, 'another workspace never shows that row')
})

test('a workspace that leaves the tree never shows another entry\'s row', async () => {
  let tree = T
  const h = mockHost({ requests: {
    'graph.snapshot': () => ({ tree, at: 1, error: null, today: { digest: { since: 1, workers: { working: 1, waiting: 1, done: 0 }, stuck: 0, tokens: { spent: null, partial: false }, tightest: null },
      entries: [{ kind: 'cleanup', id: 'wt-old', at: 1, title: 'feat/acme-old', line: 'ready to remove', agentId: null, worktreeKey: 'wt:wt-old',
        row: { name: 'feat/acme-old', idleDays: 20, merge: 'merged', outcome: null } }] } }),
    'graph.collapsed.get': () => ({}),
    'graph.collapsed.set': () => ({ ok: true }),
    'graph.cleanup.scan': () => ({ rows: [], at: 1, error: null }),
    'graph.open': () => ({ ok: true }),
  } as never })
  view = await mount(panel, { host: h })
  await view.press({ text: /ready to remove/ })
  await view.settled()
  await view.selectItem(view.find({ label: 'Agents' })!, 'wt:wt-main')
  await view.settled()
  // The selected workspace leaves the tree; another workspace keeps the tree drawn.
  tree = buildTree({
    worktrees: [worktree({ worktreeId: 'wt-other', path: '/home/acme/acme-other', agents: [agent({ paneKey: 'tZ:l', address: 'term_z', taskTitle: 'Other acme' })] })],
    terminals: [terminal('term_z', 'tZ', 'l')], dispatches: [], runs: [],
  })
  await view.post('graph.changed', {})
  await view.settled()
  assert.equal(view.find({ text: /20 days/ }), null, 'the removed workspace shows nothing of wt-old')
})
