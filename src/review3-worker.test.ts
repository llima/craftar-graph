import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as main from './worker'
import { isCanvasOpen, CANVAS_WATCH_MS } from './worker'
import { avatarFdMatches } from './canvas-extras'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
const FAV = 'https://icons.acme.example/other.png'
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ repo: 'acme-shop', agents: [agent({ paneKey: 'tA:l', address: 'term_a' })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'repo list') return { repos: [
    { displayName: 'acme-shop', badgeColor: '#6366f1', repoIcon: null },
    { displayName: 'acme-other', badgeColor: '#10b981', repoIcon: { type: 'image', src: FAV, source: 'favicon', label: 'acme.example' } },
  ] }
  if (key === 'bot list') return { bots: [] }
  throw new Error(`unexpected ${key}`)
})
const gets: string[] = []
main.setFaviconGetterForTests(async (url) => { gets.push(url); throw new Error('no network in tests') })
afterEach(async () => { gets.length = 0; await removeTempDirs() })

test('§5.2: only a repo matched to a drawn project leaves the worker, and only its favicon is fetched', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: tempDir(), refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } }) })
  const s = (await w.request('graph.canvas', { fresh: true })) as main.CanvasSnapshot
  await new Promise((r) => setTimeout(r, 20))
  const names = s.tree.projects.map((p) => p.name)
  assert.deepEqual(Object.keys(s.extras.projects).filter((n) => !names.includes(n)), [])
  assert.ok(!JSON.stringify(s.extras).includes('acme-other'))
  assert.deepEqual(gets, [])
  await w.deactivate()
})

test('the Canvas counts as open for 20 s after its last request, whatever refreshSeconds is', () => {
  assert.equal(CANVAS_WATCH_MS, 20_000)
  assert.equal(isCanvasOpen(1_000, 1_000 + 19_000), true)
  assert.equal(isCanvasOpen(1_000, 1_000 + 21_000), false)
  assert.equal(isCanvasOpen(0, 600_000), false)
})

test('an avatar whose descriptor is not the file the lstat saw is refused', () => {
  const d = tempDir()
  mkdirSync(join(d, 'b'))
  writeFileSync(join(d, 'b', 'avatar.png'), 'png')
  const st = { size: 3, mtimeMs: 10, isFile: () => true }
  assert.equal(avatarFdMatches(st, st), true)
  assert.equal(avatarFdMatches({ ...st, size: 4 }, st), false)
  assert.equal(avatarFdMatches({ ...st, mtimeMs: 11 }, st), false)
  assert.equal(avatarFdMatches({ ...st, isFile: () => false }, st), false)
})

test('an avatar descriptor on another device or inode is refused', () => {
  const st = { size: 3, mtimeMs: 10, dev: 1, ino: 7, isFile: () => true }
  assert.equal(avatarFdMatches(st, st), true)
  assert.equal(avatarFdMatches({ ...st, dev: 2 }, st), false)
  assert.equal(avatarFdMatches({ ...st, ino: 8 }, st), false)
})
