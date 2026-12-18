import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import * as panel from './panel'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'
import { buildTree } from './model'

let view: TestPanel | undefined
afterEach(() => view?.unmount())

const tree = buildTree({
  worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme' })] })],
  terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [],
})

test('criterion 8 (panel): selecting an agent and pressing Open session opens it, once', async () => {
  const opened: string[] = []
  const host = mockHost({
    requests: {
      'graph.snapshot': () => ({ tree, at: 1, error: null }),
      'graph.collapsed.get': () => ({}),
      'graph.collapsed.set': () => ({ ok: true }),
      'graph.open': (input: unknown) => { opened.push((input as { id: string }).id); return { ok: true } },
    } as never,
  })
  view = await mount(panel, { host })
  const t = view.find({ label: 'Agents' })!
  await view.selectItem(t, 'tA:l')
  assert.deepEqual(opened, [])
  await view.press({ text: 'Open session' })
  assert.deepEqual(opened, ['tA:l'])
  assert.deepEqual(view.warnings, [])
})
