import { afterEach, mockHost, mount, test, type TestPanel } from 'orca/testing'
import assert from 'node:assert/strict'
import * as panel from './panel'
import { formatResetTime } from './view'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

let view: TestPanel | undefined
afterEach(() => view?.unmount())

test('reset times are local hours and minutes under a day', () => {
  const now = Date.now()
  const at = now + 3 * 3_600_000
  const d = new Date(at)
  assert.equal(formatResetTime(at, now), `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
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
  const h = mockHost({ requests: {
    'graph.snapshot': () => ({ tree: T, at: 1, error: null, today: { digest: { since: 1, workers: { working: 1, waiting: 1, done: 0 }, stuck: 0, tokens: { spent: null, partial: false }, tightest: null },
      entries: [{ kind: 'cleanup', id: 'wt-old', at: 1, title: 'feat/acme-old', line: 'ready to remove', agentId: null, worktreeKey: 'wt:wt-old' }] } }),
    'graph.collapsed.get': () => ({}),
    'graph.collapsed.set': () => ({ ok: true }),
    'graph.cleanup.scan': () => { scans++; return { rows: [{ id: 'wt-old', worktreeId: 'wt-old', project: 'acme-portal', name: 'feat/acme-old', keep: null, lastActive: Date.now() - 20 * 86_400_000, merge: 'merged', outcome: null }], at: 1, error: null } },
    'graph.open': () => ({ ok: true }),
  } as never })
  view = await mount(panel, { host: h })
  await view.press({ text: /ready to remove/ })
  await view.settled()
  assert.ok(scans >= 1, 'the scan was asked for')
  assert.ok(view.find({ text: /Idle/ }), 'the workspace details show')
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
  const agents = () => view!.find({ label: 'Agents' })!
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
