import { afterEach, assert, mockHost, mount, test, type TestPanel, type TreeSnapshot } from 'orca/testing'
import * as panel from './panel'
import { newTodayMemory, noteStates, todayEntries, todayKeys, type TodayEntry } from './today'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

let view: TestPanel | undefined
afterEach(() => view?.unmount())

const now = 1_800_000_000_000
const tree = (state: string) => buildTree({
  worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme', state })] })],
  terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [],
})
/** One agent that finished and waits again: one entry is the past, one is now. */
function finishedAndWaiting(): TodayEntry[] {
  const mem = newTodayMemory(now - 3_600_000)
  noteStates(mem, tree('working'), now - 600_000)
  noteStates(mem, tree('done'), now - 300_000)
  const t = tree('waiting')
  noteStates(mem, t, now)
  return todayEntries({ tree: t, mem, cleanup: null, accounts: [], now })
}
const distinct = (entries: TodayEntry[]) => assert.equal(new Set(todayKeys(entries)).size, entries.length, todayKeys(entries).join(' '))

test('Today: an agent that finished and waits again has both entries, each with a key of its own', () => {
  const entries = finishedAndWaiting()
  assert.deepEqual(entries.map((e) => e.kind).sort(), ['done', 'waiting'])
  distinct(entries)
})

test('Today: two accounts with one key, or two workspaces with one id, still have distinct keys', () => {
  const account = { key: '8a1b2c3d4e5f', provider: 'claude', label: 'Claude 8a1b2c', active: true, plan: null, note: null, windows: [{ label: 'Week', used: 82, resetsAt: null }] }
  const row = { id: '', project: 'acme-portal', name: 'feat/acme-old', keep: null, lastActive: now }
  const entries = todayEntries({ tree: tree('working'), mem: newTodayMemory(now), cleanup: [row, { ...row, name: 'feat/acme-older' }] as never, accounts: [account, { ...account, active: false }], now })
  assert.equal(entries.length, 4)
  distinct(entries)
})

test('the panel draws both entries, says nothing of a repeated key, and takes down the one that is over', async () => {
  const said: string[] = []
  const before = { error: console.error, warn: console.warn }
  console.error = (...a: unknown[]) => { said.push(a.join(' ')) }
  console.warn = console.error
  try {
    let entries = finishedAndWaiting()
    const digest = { since: 1, workers: { working: 0, waiting: 1, done: 0 }, stuck: 0, tokens: { spent: null, partial: false }, tightest: null }
    view = await mount(panel, { host: mockHost({ requests: {
      // JSON only, as the worker's answer is
      'graph.snapshot': () => JSON.parse(JSON.stringify({ tree: tree('waiting'), at: 1, error: null, today: { digest, entries } })),
      'graph.collapsed.get': () => ({}),
      'graph.collapsed.set': () => ({ ok: true }),
    } as never }) })
    const rows = () => {
      const lines: unknown[] = []
      const walk = (n: TreeSnapshot | string | null): void => {
        if (!n || typeof n === 'string') return
        if (n.type === 'ListItem') lines.push(n.props?.description)
        n.children?.forEach(walk)
      }
      walk(view!.tree())
      return lines.sort()
    }
    assert.deepEqual(rows(), ['finished', 'waiting for you'])
    entries = entries.filter((e) => e.kind === 'done')
    await view.post('graph.changed', {})
    assert.deepEqual(rows(), ['finished'])
    assert.deepEqual([...said, ...view.errors.map((e) => JSON.stringify(e)), ...view.warnings].filter((x) => /key/i.test(x)), [])
  } finally {
    Object.assign(console, before)
  }
})
