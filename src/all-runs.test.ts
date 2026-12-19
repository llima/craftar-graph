import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { chmodSync, mkdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as main from './worker'
import { buildTree } from './model'
import { ALL_RUNS, nodeRunFs, readRuns, type RunFs } from './runs'
import type { RawTerminal, RawWorktree } from './types'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

afterEach(removeTempDirs)

/** Writes one run of a workspace as its coordinator does: file name to handle. */
function run(home: string, workspace: string, name: string, files: Record<string, string>): string {
  const dir = join(home, '.local', 'share', workspace, 'orchestration', 'runs', name)
  mkdirSync(dir, { recursive: true })
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text)
  return dir
}
const read = (home: string, setting = ALL_RUNS) => readRuns(setting, home)

/** Tabs by worktree, each [handle, title]; every one holds an agent. */
function orca(tabs: Record<string, [string, string][]>): { worktrees: RawWorktree[]; terminals: RawTerminal[] } {
  const worktrees = Object.entries(tabs).map(([id, list]) => worktree({
    worktreeId: id, displayName: id, branch: id, isMainWorktree: false,
    agents: list.map(([h]) => agent({ paneKey: `${h}:l`, address: h, taskTitle: h })),
  }))
  const terminals = Object.entries(tabs).flatMap(([id, list]) => list.map(([h, title]) => ({ ...terminal(h, h, 'l'), worktreeId: id, title })))
  return { worktrees, terminals }
}
const link = (home: string, tabs: Parameters<typeof orca>[0], setting?: string) => {
  const tree = buildTree({ ...orca(tabs), dispatches: [], runs: read(home, setting) })
  return (h: string) => { const a = tree.agents[`${h}:l`]; return [a.parentId?.slice(0, -2) ?? null, a.role, a.run] }
}
const AGENTS: [string, string][] = [['term_a1', '[AGENT 1] cart'], ['term_a2', '[AGENT 2] refunds']]
const FILES = { 'agent-1.handle': 'term_a1', 'agent-2.handle': 'term_a2' }

test('the runs of every workspace are read by default, and only their handle files', () => {
  const home = tempDir()
  run(home, 'craftar', 'r1', { 'coordinator.handle': 'term_c', 'agent-1.handle': 'term_a' })
  const shop = run(home, 'acme-shop', 'r2', { 'agent-2.handle': 'term_b', 'agent-2-brief.md': 'acme', 'state.json': 'acme' })
  mkdirSync(join(home, '.local', 'share', 'acme-other', 'data'), { recursive: true })
  writeFileSync(join(home, '.local', 'share', 'acme-file'), 'acme')
  const opened: string[] = []
  const spy: RunFs = { ...nodeRunFs, readFile: (p) => { opened.push(p.slice(home.length + 1)); return nodeRunFs.readFile(p) } }
  const runs = readRuns(ALL_RUNS, home, spy)
  assert.deepEqual(runs.map((r) => [r.run, r.coordinator, r.coordinatorFile, r.agents]), [['r2', null, false, ['term_b']], ['r1', 'term_c', true, ['term_a']]])
  assert.equal(runs[0].dir, shop)
  assert.ok(opened.every((p) => /\/(coordinator|agent-\d+)\.handle$/.test(p)), opened.join(' '))
  // The default of 0.5.0 and before means the same; any other folder is the only one read.
  assert.deepEqual(read(home, '~/.local/share/craftar/orchestration/runs'), runs)
  assert.deepEqual(read(home, '~/.local/share/acme-shop/orchestration/runs').map((r) => r.run), ['r2'])
  assert.deepEqual(read(home, join(home, '.local/share/craftar/orchestration/runs')).map((r) => r.run), ['r1'])
  assert.deepEqual(read(tempDir()), [])
})

test('a link is never followed, in place of a workspace, its folders, a run or a file', () => {
  const home = tempDir(), away = tempDir()
  const real = run(away, 'acme', 'r', { 'coordinator.handle': 'term_c', ...FILES })
  const share = join(home, '.local', 'share')
  for (const d of ['one', 'two/orchestration', 'three/orchestration/runs', 'four/orchestration/runs/r']) mkdirSync(join(share, d), { recursive: true })
  symlinkSync(join(away, '.local/share/acme'), join(share, 'zero'))
  symlinkSync(join(away, '.local/share/acme/orchestration'), join(share, 'one/orchestration'))
  symlinkSync(join(away, '.local/share/acme/orchestration/runs'), join(share, 'two/orchestration/runs'))
  symlinkSync(real, join(share, 'three/orchestration/runs/r'))
  symlinkSync(join(real, 'agent-1.handle'), join(share, 'four/orchestration/runs/r/agent-1.handle'))
  assert.deepEqual(read(home), [])
})

test('without a coordinator.handle, the one tab named COORDENADOR beside the live agents leads them', () => {
  for (const title of ['COORDENADOR', 'COORDINATOR', '\u2733 COORDENADOR', '\u2802 COORDINATOR']) {
    const home = tempDir()
    run(home, 'acme-shop', '2026-12-18-cart', { ...FILES, 'agent-3.handle': 'term_gone' })
    const of = link(home, { w: [['term_c', title], ...AGENTS] })
    assert.deepEqual(of('term_a1'), ['term_c', 'agent', '2026-12-18-cart'], title)
    assert.deepEqual(of('term_a2'), ['term_c', 'agent', '2026-12-18-cart'], title)
    assert.deepEqual(of('term_c'), [null, 'coordinator', '2026-12-18-cart'], title)
  }
})

test('a shell beside the coordinator in its split tab changes nothing', () => {
  const home = tempDir()
  run(home, 'acme-shop', 'r', FILES)
  const { worktrees, terminals } = orca({ w: [['term_c', 'COORDENADOR'], ...AGENTS] })
  const shell = { ...terminal('term_sh', 'term_c', 'l2'), worktreeId: 'w', title: 'COORDENADOR' }
  const tree = (more: RawTerminal[]) => buildTree({ worktrees, terminals: [...terminals, ...more], dispatches: [], runs: read(home) })
  assert.equal(tree([shell]).agents['term_a1:l'].parentId, 'term_c:l')
  assert.equal(tree([{ ...shell, tabId: 'other' }]).agents['term_a1:l'].parentId, null, 'a tab of its own is a second one')
})

const NOBODY = [null, 'agent', null]
const nobody = (name: string, tabs: Parameters<typeof orca>[0], more: (home: string) => void = () => {}, files: Record<string, string> = FILES) => test(`no coordinator by name: ${name}`, () => {
  const home = tempDir()
  run(home, 'acme-shop', 'r', files)
  more(home)
  const of = link(home, tabs)
  assert.deepEqual(of('term_a1'), NOBODY)
  assert.deepEqual(of('term_a2'), NOBODY)
})
nobody('no such tab', { w: AGENTS })
nobody('two such tabs', { w: [['term_c', 'COORDENADOR'], ['term_d', 'COORDINATOR'], ...AGENTS] })
nobody('a title that only contains the word', { w: [['term_c', 'COORDENADOR 2'], ['term_d', 'my COORDINATOR'], ['term_e', 'Coordinator'], ['term_f', '[COORDENADOR]'], ...AGENTS] })
nobody('the tab stands in another worktree', { w: AGENTS, x: [['term_c', 'COORDENADOR']] })
nobody('one such tab in each of the two worktrees', { w: [['term_c', 'COORDENADOR'], AGENTS[0]], x: [['term_d', 'COORDENADOR'], AGENTS[1]] })
nobody('the tab is an agent of the run', { w: [['term_a1', 'COORDENADOR'], AGENTS[1]] })
nobody('another run names the tab as its agent', { w: [['term_c', 'COORDENADOR'], ...AGENTS] }, (home) => { run(home, 'acme-old', 'old', { 'coordinator.handle': 'term_gone', 'agent-7.handle': 'term_c' }) })
nobody('another run names the tab as its coordinator', { w: [['term_c', 'COORDENADOR'], ...AGENTS] }, (home) => { run(home, 'acme-old', 'old', { 'coordinator.handle': 'term_c' }) })
nobody('another run with a live agent there lost its coordinator', { w: [['term_c', 'COORDENADOR'], ['term_b', 'acme'], ...AGENTS] }, (home) => { run(home, 'acme-old', 'old', { 'coordinator.handle': 'term_closed', 'agent-7.handle': 'term_b' }) })
nobody('a coordinator.handle that is a link still wins', { w: [['term_c', 'COORDENADOR'], ...AGENTS] }, (home) => {
  const dir = join(home, '.local/share/acme-shop/orchestration/runs/r')
  symlinkSync(join(dir, 'agent-1.handle'), join(dir, 'coordinator.handle'))
})
nobody('a coordinator.handle of a closed tab still wins', { w: [['term_c', 'COORDENADOR'], ...AGENTS] }, undefined, { ...FILES, 'coordinator.handle': 'term_closed' })
nobody('a coordinator.handle that holds no handle still wins', { w: [['term_c', 'COORDENADOR'], ...AGENTS] }, undefined, { ...FILES, 'coordinator.handle': 'acme' })

test('agents in two worktrees follow the only such tab that stands in one of them', () => {
  const home = tempDir()
  run(home, 'acme-shop', 'r', FILES)
  const of = link(home, { w: [['term_c', 'COORDENADOR'], AGENTS[0]], x: [AGENTS[1]], y: [['term_z', 'COORDENADOR']] })
  assert.deepEqual([of('term_a1')[0], of('term_a2')[0]], ['term_c', 'term_c'])
})

test('two live runs that would take the same tab by name: neither does; a run with no live agent takes none', () => {
  const home = tempDir()
  run(home, 'acme-shop', 'r1', { 'agent-1.handle': 'term_a1' })
  const second = run(home, 'acme-shop', 'r2', { 'agent-2.handle': 'term_a2' })
  const tabs: Parameters<typeof orca>[0] = { w: [['term_c', 'COORDENADOR'], ...AGENTS] }
  assert.deepEqual([link(home, tabs)('term_a1'), link(home, tabs)('term_a2')], [NOBODY, NOBODY])
  writeFileSync(join(second, 'agent-2.handle'), 'term_gone')
  assert.equal(link(home, tabs)('term_a1')[0], 'term_c')
})

test('a run that lost its coordinator but has no live agent there leaves the tab free', () => {
  const home = tempDir()
  run(home, 'acme-shop', 'r', FILES)
  run(home, 'acme-old', 'old', { 'coordinator.handle': 'term_closed', 'agent-7.handle': 'term_b' })
  assert.equal(link(home, { w: [['term_c', 'COORDENADOR'], ...AGENTS], x: [['term_b', 'acme']] })('term_a1')[0], 'term_c')
})

test('a live coordinator.handle keeps its agent, also from a later run led by a tab\'s name', () => {
  const home = tempDir()
  run(home, 'acme-shop', '2026-12-17', { 'coordinator.handle': 'term_x', 'agent-1.handle': 'term_a1' })
  run(home, 'acme-shop', '2026-12-18', FILES)
  const of = link(home, { w: [['term_c', 'COORDENADOR'], ...AGENTS], x: [['term_x', 'acme']] })
  assert.deepEqual(of('term_a1'), ['term_x', 'agent', '2026-12-17'])
  assert.equal(of('term_a2')[0], 'term_c')
})

test('a run folder that cannot be entered is left out, and the others are read', () => {
  const home = tempDir()
  run(home, 'acme-shop', 'good', FILES)
  const bad = run(home, 'acme-old', 'bad', FILES)
  chmodSync(bad, 0o444)
  try {
    assert.deepEqual(read(home).map((r) => r.run), ['good'])
  } finally {
    chmodSync(bad, 0o755)
  }
})

test('the default is read also when blank or written with a slash at its end', () => {
  const home = tempDir()
  run(home, 'acme-shop', 'r', FILES)
  for (const setting of ['', '  ', ALL_RUNS + '/', '~/.local/share/acme-shop/orchestration/runs/']) assert.deepEqual(read(home, setting).map((r) => r.run), ['r'], setting)
})

test('a setting of one slash is that folder, not every workspace', () => {
  const listed: string[] = []
  assert.deepEqual(readRuns('/', tempDir(), { ...nodeRunFs, readdir: (d) => { listed.push(d); return [] } }), [])
  assert.deepEqual(listed, ['/'])
})

test('two runs with one name never mix', () => {
  const home = tempDir()
  run(home, 'acme-one', 'same', { 'coordinator.handle': 'term_c', 'agent-1.handle': 'term_a1' })
  run(home, 'acme-two', 'same', { 'coordinator.handle': 'term_d', 'agent-1.handle': 'term_a1', 'agent-2.handle': 'term_a2' })
  const tree = buildTree({ ...orca({ w: [['term_c', 'one'], ['term_d', 'two'], ...AGENTS] }), dispatches: [], runs: read(home) })
  assert.equal(tree.agents['term_a2:l'].parentId, 'term_d:l')
  assert.equal(tree.agents['term_a1:l'].parentId, 'term_d:l')
  assert.deepEqual(tree.agents['term_a1:l'].alsoClaimedBy, ['same'], 'the other run is told, also under the same name')
})

test('a second read opens only what changed, also a handle written again in place', () => {
  const home = tempDir(), cache = new Map()
  const dir = run(home, 'acme-shop', 'r', { 'coordinator.handle': 'term_c', ...FILES })
  const long = new Date(Date.now() - 60_000)
  utimesSync(join(dir, 'agent-1.handle'), long, long)
  let opened: string[] = [], clock = 60_000
  // As nodeRunFs, with a clock the test moves: a file system gives no say over a change's own time.
  const fs: RunFs = { ...nodeRunFs, readFile: (p) => { opened.push(p.slice(dir.length + 1)); return nodeRunFs.readFile(p) }, stamp: (p) => {
    const now = Date.now
    Date.now = () => now() + clock
    try { return nodeRunFs.stamp!(p) } finally { Date.now = now }
  } }
  const again = () => { opened = []; return readRuns(ALL_RUNS, home, fs, cache) }
  const first = again()
  assert.equal(opened.length, 3)
  assert.deepEqual([again(), opened], [first, []])
  writeFileSync(join(dir, 'agent-1.handle'), 'term_a9')
  utimesSync(join(dir, 'agent-1.handle'), long, long)
  assert.deepEqual([again()[0].agents, opened], [['term_a9', 'term_a2'], ['agent-1.handle']], 'the same size and date: its change time tells')
  rmSync(join(dir, 'coordinator.handle'))
  writeFileSync(join(dir, 'agent-3.handle'), 'term_a3')
  const third = again()[0]
  assert.deepEqual([third.coordinator, third.coordinatorFile, third.agents, opened], [null, false, ['term_a9', 'term_a2', 'term_a3'], ['agent-3.handle']])
  rmSync(join(dir, 'agent-3.handle'))
  symlinkSync(join(dir, 'agent-1.handle'), join(dir, 'agent-3.handle'))
  assert.deepEqual(again()[0].agents, ['term_a9', 'term_a2'], 'a link put in a file\'s place')
  clock = 0
  again()
  assert.equal(again().length, 1)
  assert.equal(opened.length, 2, 'a change this fresh is read again')
  rmSync(dir, { recursive: true })
  assert.deepEqual([again(), cache.size], [[], 0])
})

test('of two runs with one name the later folder wins, whatever the order they come in', () => {
  const of = (dir: string, coordinator: string) => ({ dir, run: 'same', coordinator, coordinatorFile: true, agents: ['term_a1'] })
  const runs = [of('/acme/one/same', 'term_c'), of('/acme/two/same', 'term_d')]
  for (const list of [runs, [...runs].reverse()]) {
    const tree = buildTree({ ...orca({ w: [['term_c', 'one'], ['term_d', 'two'], ...AGENTS] }), dispatches: [], runs: list })
    assert.equal(tree.agents['term_a1:l'].parentId, 'term_d:l')
  }
})

test('a name found by tab is masked like any other', () => {
  const home = tempDir()
  run(home, 'acme-shop', 'ops@acme.example', FILES)
  assert.ok(!JSON.stringify(link(home, { w: [['term_c', 'COORDENADOR'], ...AGENTS] })('term_a1')).includes('ops@acme.example'))
})

test('the worker opens no handle file again while its stamp stays, and a folder setting that is cleared goes back to the default', async () => {
  const home = tempDir()
  run(home, 'acme-shop', 'r', FILES)
  main.setHomeForTests(home)
  main.setAntigravityForTests({ open: null })
  const settings = { orcaCli: '', craftarRuns: true, craftarRunsDir: ' ', refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' }
  main.setCliRunnerForTests(async (args) => {
    const key = `${args[0]} ${args[1]}`
    if (key === 'worktree ps') return { worktrees: [] }
    if (key === 'terminal list') return { terminals: [] }
    if (key === 'orchestration worker-list') return { workers: [] }
    if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
    throw new Error(`unexpected ${key}`)
  })
  let opened = 0
  main.setRunFsForTests({ ...nodeRunFs, stamp: () => 'same', readFile: (p) => { opened++; return nodeRunFs.readFile(p) } })
  try {
    const w = await mountWorker(main, { host: mockHost({ results: { 'settings.get': () => ({ settings: { ...settings } }) } }) })
    const opens = async (dir: string) => { opened = 0; settings.craftarRunsDir = dir; await w.request('graph.snapshot', { fresh: true }); return opened }
    assert.deepEqual([await opens(' '), await opens(' ')], [2, 0])
    assert.equal(await opens('/acme/nowhere'), 0)
    assert.equal(await opens(''), 2)
    await w.deactivate()
  } finally {
    main.setRunFsForTests(null)
  }
})

test('the worker reads every workspace\'s runs by default, and none with craftarRuns off', async () => {
  const home = tempDir()
  run(home, 'acme-shop', 'r', FILES)
  const { worktrees, terminals } = orca({ w: [['term_c', 'COORDENADOR'], ...AGENTS] })
  main.setHomeForTests(home)
  main.setAntigravityForTests({ open: null })
  main.setCliRunnerForTests(async (args) => {
    const key = `${args[0]} ${args[1]}`
    if (key === 'worktree ps') return { worktrees }
    if (key === 'terminal list') return { terminals }
    if (key === 'orchestration worker-list') return { workers: [] }
    if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
    throw new Error(`unexpected ${key}`)
  })
  let touched = 0
  main.setRunFsForTests({ ...nodeRunFs, readdir: (d) => { touched++; return nodeRunFs.readdir(d) } })
  try {
    for (const on of [true, false]) {
      touched = 0
      const w = await mountWorker(main, { host: mockHost({ settings: { orcaCli: '', craftarRuns: on, refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } }) })
      const s = (await w.request('graph.snapshot', { fresh: true })) as main.Snapshot
      assert.equal(s.tree.agents['term_a1:l'].parentId, on ? 'term_c:l' : null)
      assert.equal(touched > 0, on)
      await w.deactivate()
    }
  } finally {
    main.setRunFsForTests(null)
  }
})
