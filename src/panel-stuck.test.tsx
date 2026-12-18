import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import * as panel from './panel'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'
import { buildTree } from './model'

let view: TestPanel | undefined
afterEach(() => view?.unmount())

const tree = buildTree({
  worktrees: [worktree({ agents: [
    agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme', state: 'working' }),
    agent({ paneKey: 'tB:l', address: 'term_b', taskTitle: 'Ask acme', state: 'waiting' }),
  ] })],
  terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l')], dispatches: [], runs: [],
})
tree.agents['tA:l'].stuck = { kind: 'idle', minutes: 45 }

test('the filter shows only stuck or only waiting agents, and the stuck one says why', async () => {
  const host = mockHost({
    requests: {
      'graph.snapshot': () => ({ tree, at: 1, error: null }),
      'graph.collapsed.get': () => ({}),
      'graph.collapsed.set': () => ({ ok: true }),
      'graph.open': () => ({ ok: true }),
    } as never,
  })
  view = await mount(panel, { host })
  assert.deepEqual(view.warnings, [])
  assert.ok(view.find({ text: /Build acme/ }))
  assert.ok(view.find({ text: /Ask acme/ }))
  await view.select({ label: 'Show' }, 'stuck')
  assert.ok(view.find({ text: /Build acme/ }))
  assert.equal(view.find({ text: /Ask acme/ }), null)
  await view.select({ label: 'Show' }, 'waiting')
  assert.ok(view.find({ text: /Ask acme/ }))
  assert.equal(view.find({ text: /Build acme/ }), null)
  await view.select({ label: 'Show' }, 'all')
  await view.selectItem(view.find({ label: 'Agents' })!, 'tA:l')
  assert.ok(view.find({ text: /no activity for 45 min/ }))
})
