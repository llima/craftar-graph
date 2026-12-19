import { test } from 'node:test'
import { afterEach, mockHost, mountWorker } from 'orca/testing'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, statSync, symlinkSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as main from './worker'
import { orcaDataDir, parseClaude, parseCodex, parseOpenCode, parseStats, readOrcaStats, type StatsCache } from './orca-stats'
import { removeTempDirs, tempDir } from '../test-support/tmp'

main.setAntigravityForTests({ open: null })
afterEach(async () => { main.setHomeForTests(null); main.setCliRunnerForTests(null); await removeTempDirs() })
const skip = process.platform === 'win32'

const NOW = new Date(2026, 11, 19, 15, 50).getTime()
// Every text Orca keeps beside the numbers, made up: none may leave the reader
const SECRET = 'zebra-secret'
const names = { model: `${SECRET}-model`, projectKey: `${SECRET}-key`, projectLabel: `${SECRET}-label`, repoId: `${SECRET}-repo` }
const claude = (day: string, n: number, over: object = {}) => ({ day, ...names, worktreeId: `${SECRET}-worktree`, turnCount: 1, inputTokens: n, outputTokens: n, cacheReadTokens: 90 * n, cacheWriteTokens: 8 * n, ...over })
const codex = (day: string, n: number, over: object = {}) => ({ day, ...names, worktreeId: `${SECRET}-worktree`, eventCount: 1, inputTokens: 100 * n, cachedInputTokens: 90 * n, outputTokens: n, totalTokens: 101 * n, ...over })
const usage = (schemaVersion: number, rows: object[]) => ({ schemaVersion, worktreeFingerprint: SECRET, sessions: [{ sessionId: SECRET, lastCwd: `/home/acme/${SECRET}`, lastGitBranch: SECRET }], dailyAggregates: rows, scanState: { enabled: true, lastScanError: SECRET } })
const STATS = { schemaVersion: 1, events: [], aggregates: { totalAgentsSpawned: 1234, totalPRsCreated: 7, totalAgentTimeMs: 7_200_000, countedPRs: [`https://acme.example/${SECRET}/1`], firstEventAt: 1_577_923_200_000 } }
const FILES: Record<string, unknown> = {
  'orca-stats.json': STATS,
  'orca-claude-usage.json': usage(7, [claude('2026-12-19', 1000), claude('2026-12-18', 1000), claude('2026-11-20', 1000), claude('2026-11-19', 5_000_000), claude('2026-12-10', 7_000_000, { worktreeId: null })]),
  'orca-codex-usage.json': usage(7, [codex('2026-12-19', 1000), codex('2026-12-01', 1000)]),
  'orca-opencode-usage.json': usage(8, []),
}
function folder(files: Record<string, unknown> = FILES, dir = tempDir()): string {
  for (const [n, v] of Object.entries(files)) writeFileSync(join(dir, n), typeof v === 'string' ? v : JSON.stringify(v))
  return dir
}
const read = (dir: string, cache: StatsCache = new Map()) => readOrcaStats(dir, cache, NOW)

test('the numbers are those of Orca\'s screen: its workspaces, the last 30 days, the cache read and written', async () => {
  const s = await read(folder())
  // Claude: 3 days of 100 k; Codex: 2 days of 101 k. The day before the period and the row of no workspace are out
  assert.deepEqual(s, {
    started: 1234, workedMs: 7_200_000, prs: 7, since: 1_577_923_200_000,
    tokens: 502_000, activeDays: 4, cacheShare: (3 * 98_000 + 2 * 90_000) / (3 * 99_000 + 2 * 100_000),
    engines: ['Claude', 'Codex'], at: NOW,
  })
})

test('only numbers and days leave the reader: no name, folder, branch, model, session id or pull request', async () => {
  const cache: StatsCache = new Map()
  const s = await read(folder(), cache)
  const kept = JSON.stringify([s, [...cache.values()].map((c) => (c.value instanceof Map ? [...c.value] : c.value))])
  assert.ok(!kept.includes('zebra'), kept)
  assert.ok(kept.includes('2026-12-18'), 'the days are kept')
})

test('a cut file, another version or a field of another type hides its numbers, says nothing and leaves the rest', async () => {
  const cut = JSON.stringify(FILES['orca-claude-usage.json'])
  const lines: string[] = []
  const before = { log: console.log, error: console.error, warn: console.warn }
  console.log = console.error = console.warn = (...a: unknown[]) => { lines.push(a.join(' ')) }
  try {
    for (const bad of [cut.slice(0, cut.indexOf(SECRET) + 4), '', 'null', '[]', usage(9, [claude('2026-12-19', 1)]), { schemaVersion: 7 },
      usage(7, [claude('2026-12-19', 1), claude('2026-12-19', 1, { inputTokens: '1' })]), usage(7, [claude(SECRET, 1)]), usage(7, [claude('2026-12-19', 1, { cacheReadTokens: -1 })]), usage(7, [claude('2026-12-19', 1, { worktreeId: undefined })])]) {
      const s = await read(folder({ ...FILES, 'orca-claude-usage.json': bad }))
      assert.deepEqual([s?.engines, s?.tokens, s?.started], [['Codex'], 202_000, 1234], JSON.stringify(bad).slice(0, 60))
    }
    const odd = await read(folder({ ...FILES, 'orca-stats.json': { schemaVersion: 1, aggregates: { totalAgentsSpawned: 'many', totalPRsCreated: 7, firstEventAt: 0 } } }))
    assert.deepEqual([odd?.started, odd?.workedMs, odd?.prs, odd?.since, odd?.tokens], [null, null, 7, null, 502_000])
  } finally { Object.assign(console, before) }
  assert.deepEqual(lines, [])
  assert.equal(await read(tempDir()), null)
  assert.equal(await read(join(tempDir(), 'gone')), null)
  for (const p of [parseStats, parseClaude, parseCodex, parseOpenCode]) assert.equal(p(`{"${SECRET}`), null)
})

test('a link, a folder or a file too large is not read, and no file but the four', { skip }, async () => {
  const away = folder()
  const dir = tempDir()
  symlinkSync(join(away, 'orca-stats.json'), join(dir, 'orca-stats.json'))
  symlinkSync(join(away, 'orca-codex-usage.json'), join(dir, 'orca-codex-usage.json'))
  mkdirSync(join(dir, 'orca-opencode-usage.json'))
  writeFileSync(join(dir, 'orca-claude-usage.json'), JSON.stringify(FILES['orca-claude-usage.json']))
  truncateSync(join(dir, 'orca-claude-usage.json'), 64 * 1024 * 1024 + 1)
  const cache: StatsCache = new Map()
  assert.equal(await read(dir, cache), null)
  assert.equal(cache.size, 0)
  const link = join(tempDir(), 'orca')
  symlinkSync(away, link)
  assert.equal(await read(link), null, 'nor a link in place of the folder')
  await read(away, cache)
  assert.deepEqual([...cache.keys()].map((k) => k.slice(away.length + 1)).sort(), Object.keys(FILES).sort())
})

test('a file is parsed again only when its time or size changed', async () => {
  const dir = folder(), cache: StatsCache = new Map(), path = join(dir, 'orca-stats.json')
  await read(dir, cache)
  const { mtimeMs, mtime, atime } = statSync(path), kept = cache.get(path)!.value
  await read(dir, cache)
  assert.equal(cache.get(path)!.value, kept, 'the same object: not parsed')
  writeFileSync(path, JSON.stringify(STATS).replace('1234', '1235'))
  utimesSync(path, atime, new Date(mtime.getTime() + 5000))
  assert.equal((await read(dir, cache))?.started, 1235)
  assert.notEqual(cache.get(path)!.mtimeMs, mtimeMs)
})

test('Orca\'s data folder on each system', { skip }, () => {
  assert.equal(orcaDataDir('/home/acme', 'linux', {}), '/home/acme/.config/orca')
  assert.equal(orcaDataDir('/home/acme', 'linux', { XDG_CONFIG_HOME: '/home/acme/cfg' }), '/home/acme/cfg/orca')
  assert.equal(orcaDataDir('/Users/acme', 'darwin', {}), '/Users/acme/Library/Application Support/orca')
  assert.match(orcaDataDir('C:\\acme', 'win32', { APPDATA: 'C:\\acme\\Roaming' }), /Roaming.orca$/)
})

test('only the Canvas asks for them: the panel\'s snapshot has none, and no name reaches either answer or the log', { skip: process.platform !== 'linux' }, async () => {
  const home = tempDir()
  mkdirSync(join(home, '.config', 'orca'), { recursive: true })
  folder(FILES, join(home, '.config', 'orca'))
  main.setHomeForTests(home)
  main.setCliRunnerForTests(async () => ({}))
  const w = await mountWorker(main, { host: mockHost({}) })
  const panel = JSON.stringify(await w.request('graph.snapshot', { fresh: true }))
  assert.ok(!/"orca":/.test(panel))
  const canvas = (await w.request('graph.canvas', {})) as { orca: { started: number } }
  assert.equal(canvas.orca.started, 1234)
  assert.ok(!(panel + JSON.stringify(canvas) + JSON.stringify(w.logs)).includes('zebra'))
  await w.deactivate()
})

test('these are the only files of Orca the code names, and nothing else in its data folder', () => {
  const code = readFileSync(join(import.meta.dirname, 'orca-stats.ts'), 'utf8')
  assert.deepEqual([...new Set(code.match(/orca-[a-z-]+\.json/g))].sort(), Object.keys(FILES).sort())
  assert.doesNotMatch(code, /projectLabel|projectKey|lastCwd|lastGitBranch|sessionId|countedPRs|readdir|\.log\(/)
})
