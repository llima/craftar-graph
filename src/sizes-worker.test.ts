import { test } from 'node:test'
import { mockHost, mountWorker } from 'orca/testing'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as main from './worker'
import { type GitRunner } from './git'
import { worktree } from '../test-support/fixtures/acme'
import { tempDir } from '../test-support/tmp'

const root = tempDir()
const shop = join(root, 'shop'), linked = join(shop, '.worktrees', 'feat', 'a')
mkdirSync(join(shop, '.git'), { recursive: true })
writeFileSync(join(shop, '.git', 'pack'), Buffer.alloc(256 * 1024))
writeFileSync(join(shop, 'readme'), Buffer.alloc(8 * 1024))
mkdirSync(join(linked, 'node_modules'), { recursive: true })
writeFileSync(join(linked, 'node_modules', 'x.js'), Buffer.alloc(128 * 1024))
writeFileSync(join(linked, '.git'), 'gitdir: ../../../.git/worktrees/a\n')

main.setAntigravityForTests({ open: null })
main.setCliRunnerForTests(async (args) => (args[0] === 'worktree' ? { worktrees: [{ ...worktree({ path: shop, repo: 'acme-shop' }), hostId: 'local' }] } : {}))
main.setGitRunnerForTests((): GitRunner => async (_cwd, args) => {
  if (args[0] === 'worktree') return { code: 0, out: `worktree ${shop}\0HEAD a\0branch refs/heads/main\0\0worktree ${linked}\0HEAD b\0branch refs/heads/feat/a\0\0` }
  return { code: 0, out: args[0] === 'rev-list' ? '0\n' : '' }
})

type View = { read: number; rows: { id: string; branch: string }[] }
type Sizes = { read: number; sizes: Record<string, { bytes: number; cut: boolean; nodeModules: boolean; skipped: boolean }> }

test('sizes: asked after a Worktrees read, for that read only, each row by its key; the main checkout without .git or the worktree inside it', async () => {
  const host = mockHost()
  const w = await mountWorker(main, { host })
  const view = (await w.request('graph.worktrees', {})) as View
  assert.equal(typeof view.read, 'number')
  const r = (await w.request('graph.worktrees.sizes', { read: view.read })) as Sizes
  assert.equal(r.read, view.read)
  const main_ = view.rows.find((x) => x.branch === 'main')!, feat = view.rows.find((x) => x.branch === 'feat/a')!
  const a = r.sizes[main_.id], b = r.sizes[feat.id]
  assert.ok(a.bytes >= 8 * 1024 && a.bytes < 128 * 1024, `main: ${a.bytes}`)
  assert.equal(a.skipped, true)
  assert.ok(b.bytes >= 128 * 1024, `feat/a: ${b.bytes}`)
  assert.equal(b.nodeModules, true)
  assert.ok(!JSON.stringify(r).includes(root), 'no path in the answer')
  assert.deepEqual(Object.keys(host.data().storage ?? {}).filter((k) => k !== 'today'), [], 'nothing stored')
  await w.deactivate()
})

test('sizes: a request for an older read, or with no read, sizes nothing', async () => {
  const w = await mountWorker(main, { host: mockHost() })
  const first = (await w.request('graph.worktrees', {})) as View
  const second = (await w.request('graph.worktrees', {})) as View
  assert.notEqual(first.read, second.read)
  assert.deepEqual(await w.request('graph.worktrees.sizes', { read: first.read }), { stale: true })
  assert.deepEqual(await w.request('graph.worktrees.sizes', {}), { stale: true })
  assert.deepEqual(await w.request('graph.worktrees.sizes', { read: second.read + 1, path: root }), { stale: true })
  await w.deactivate()
})

test('sizes: never on the snapshot reads', async () => {
  const w = await mountWorker(main, { host: mockHost() })
  await w.request('graph.snapshot', { fresh: true, watching: true, opened: true })
  assert.deepEqual(await w.request('graph.worktrees.sizes', { read: 1 }), { stale: true })
  await w.deactivate()
})
