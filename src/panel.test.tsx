import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import * as panel from './panel'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'
import { buildTree } from './model'

let view: TestPanel | undefined
afterEach(() => view?.unmount())

const tree = buildTree({
  worktrees: [worktree({ agents: [
    agent({ paneKey: 'tC:l', address: 'term_c', taskTitle: 'Coordinate acme' }),
    agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme' }),
  ] })],
  terminals: [terminal('term_c', 'tC', 'l'), terminal('term_a', 'tA', 'l')],
  dispatches: [],
  runs: [{ run: 'r', coordinator: 'term_c', agents: ['term_a'] }],
})

function host(stored: Record<string, boolean> = {}, error: string | null = null) {
  const opened: string[] = []
  const saved: unknown[] = []
  const h = mockHost({
    requests: {
      'graph.snapshot': () => ({
        tree, at: 1, error,
        direction: { path: '', plans: [], error: null },
        cost: { workspaces: [], tasks: [], price: null, money: {}, error: null },
        tokensToday: { total: null, since: null },
        accounts: { list: [], forecast: null, error: null },
      }),
      'graph.collapsed.get': () => stored,
      'graph.collapsed.set': (input: unknown) => { saved.push(input); return { ok: true } },
      'graph.open': (input: unknown) => { opened.push((input as { id: string }).id); return { ok: true } },
    } as never,
  })
  return { h, opened, saved }
}

test('the panel draws the tree, opens an agent on Enter, and runs nothing for a project', async () => {
  const { h, opened } = host()
  view = await mount(panel, { host: h })
  assert.deepEqual(view.errors, [])
  const t = view.find({ label: 'Agents' })!
  assert.ok(t)
  await view.activateItem(t, 'tA:l')
  assert.deepEqual(opened, ['tA:l'])
  await view.activateItem(t, 'project:acme-portal')
  assert.deepEqual(opened, ['tA:l'])
})

test('collapsed sections come back from storage and a toggle saves them', async () => {
  // Storage holds only section keys (criterion 14); tree state stays in panel memory only
  const { h, saved } = host({ 'section:direction': true })
  view = await mount(panel, { host: h })
  await view.settled()
  // The Direction section should start collapsed (open: false)
  const dirSection = view.find({ label: /Direction/ })
  assert.ok(dirSection && dirSection.props?.open === false, 'direction section collapsed')
  // Toggle opens it
  await view.toggle({ text: /Direction/ })
  assert.deepEqual(saved.at(-1), { sections: { 'section:direction': false } })
})

test('a read error is shown as text', async () => {
  const { h } = host({}, 'Orca CLI not found')
  view = await mount(panel, { host: h })
  assert.ok(view.find({ text: /Orca CLI not found/ }))
})
