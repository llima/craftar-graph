import { afterEach, mockHost, mount, test, type TestPanel } from 'orca/testing'
import assert from 'node:assert/strict'
import * as panel from './panel'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

let view: TestPanel | undefined
afterEach(() => view?.unmount())

const FULL = buildTree({ worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme' })] })], terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [] })
const EMPTY = { projects: [], agents: {} }

function host(snapshot: unknown) {
  return mockHost({ requests: {
    'graph.snapshot': () => snapshot,
    'graph.collapsed.get': () => ({}),
    'graph.collapsed.set': () => ({ ok: true }),
  } as never })
}

for (const [name, snapshot] of [
  ['with agents', { tree: FULL, at: 1, error: null }],
  ['with no agents', { tree: EMPTY, at: 1, error: null }],
  ['after a failed read', { tree: EMPTY, at: 1, error: 'Orca not readable' }],
] as const) {
  test(`G13: the panel says where the Canvas opens, ${name}`, async () => {
    view = await mount(panel, { host: host(snapshot) })
    assert.ok(view.find({ text: /Canvas also opens from Orca's \+ menu or the command palette/ }), name)
  })
}
