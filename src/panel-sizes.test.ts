import assert from 'node:assert/strict'
import { test } from 'node:test'
import { withFrame, type El } from '../test-support/frame-dom'
import type { WorktreesView, WtRow } from './worktrees-types'

const NOW = Date.UTC(2026, 0, 20, 12)
const row = (over: Partial<WtRow>): WtRow => ({ id: 'a', group: 'idle', repo: 'acme-shop', branch: 'feat/x', path: '~/x', fullPath: '~/x', inOrca: true, reason: 'Clean', since: NOW - 3_600_000, facts: [{ label: 'Path', value: '~/x' }], ...over })
const view = (rows: WtRow[], over: Partial<WorktreesView> = {}): WorktreesView => ({ at: NOW, rows, more: 0, problems: [], ...over })
const settle = () => new Promise((r) => setImmediate(r))

test('sizes: asked once after a read that names itself, by that number; a late answer for an older read is dropped', async () => {
  const asked: [string, unknown][] = []
  let n = 0
  const release: ((v: unknown) => void)[] = []
  const request = async (name: string, input: unknown) => {
    asked.push([name, input])
    if (name === 'graph.worktrees') return view([row({ id: 'a', branch: 'feat/cart' })], { read: ++n })
    if (name === 'graph.worktrees.sizes') return new Promise((r) => release.push(r))
    return { tree: { projects: [], agents: {} }, at: 1, error: null, today: null }
  }
  await withFrame(request, async ({ byId }) => {
    await import('./panel')
    await settle()
    const doc = (globalThis as unknown as { document: { querySelectorAll(s: string): El[] } }).document
    doc.querySelectorAll('[data-tab]')[2].onclick!()
    await settle()
    assert.deepEqual(asked.filter((a) => a[0].startsWith('graph.worktrees')), [['graph.worktrees', {}], ['graph.worktrees.sizes', { read: 1 }]])
    const list = byId('list')
    assert.match(list.innerHTML, /sizing/)
    byId('readAgain').onclick!()
    await settle()
    release[0]({ read: 1, sizes: { a: { bytes: 5 * 1024 ** 3, cut: false, nodeModules: false, skipped: false } } })
    await settle()
    assert.doesNotMatch(list.innerHTML, /5\.0 GB/, 'the older read\'s sizes are dropped')
    release[1]({ read: 2, sizes: { a: { bytes: 3 * 1024 ** 2, cut: false, nodeModules: false, skipped: false } } })
    await settle()
    assert.match(list.innerHTML, /3\.0 MB/)
  })
})
