// Which coordinator carries a record of autonomy: only one its run names by coordinator.handle, in a workspace of this computer.

import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as main from './worker'
import { nodeAutonomyFs } from './autonomy'
import { buildTree } from './model'
import type { Autonomy, RawTerminal, RawWorktree, RunHandles } from './types'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

afterEach(removeTempDirs)

const RUN = '2026-12-24-acme-cart'
const RECORD: Autonomy = { ended: false, may: 'merge in dev', asks: null, until: 'the cart ships', since: 1 }
const PANES = ['c', 'a', 'b']
const row = (over: Partial<RawWorktree> = {}): RawWorktree => ({
  ...worktree({ worktreeId: 'w', agents: PANES.map((p) => agent({ paneKey: `${p}:l`, address: `term_${p}`, taskTitle: p })) }),
  hostId: 'local', path: '/acme/api', ...over,
})
const run = (over: Partial<RunHandles> = {}): RunHandles => ({ run: RUN, dir: `/runs/${over.run ?? RUN}`, coordinator: 'term_c', coordinatorFile: true, agents: ['term_a', 'term_gone'], ...over })
const terminals: RawTerminal[] = PANES.map((p) => ({ ...terminal(`term_${p}`, p, 'l'), worktreeId: 'w', title: p === 'c' ? 'COORDENADOR' : p }))

/** What is asked for a set of runs, and the tree. */
function read(runs: RunHandles[], wt: RawWorktree = row()) {
  const asked: [string, string][] = []
  const tree = buildTree({ worktrees: [wt], terminals, dispatches: [], runs, autonomyOf: (ws, name) => { asked.push([ws, name]); return RECORD } })
  return { asked, tree, with: Object.values(tree.agents).filter((a) => a.autonomy).map((a) => a.handle) }
}

test('the coordinator its run names is asked for once, and it alone carries the answer', () => {
  const r = read([run()])
  assert.deepEqual(r.asked, [['/acme/api', RUN]])
  assert.deepEqual(r.with, ['term_c'])
  assert.deepEqual(r.tree.agents['c:l'].autonomy, RECORD)
})

test('also with no agent of its run alive, and with no hostId, which is this computer', () => {
  assert.deepEqual(read([run({ agents: ['term_gone'] })]).with, ['term_c'])
  assert.deepEqual(read([run()], row({ hostId: undefined })).with, ['term_c'])
})

test('another computer, a bot, or a workspace with no path is not asked for', () => {
  for (const over of [{ hostId: 'ssh-1' }, { bot: 'Acme' }, { botHome: true }, { path: null }, { path: '' }] as Partial<RawWorktree>[]) assert.deepEqual(read([run()], row(over)).asked, [], JSON.stringify(over))
})

test('a coordinator found by the name of its tab is not asked for', () => {
  const r = read([run({ coordinator: null, coordinatorFile: false })])
  assert.equal(r.tree.agents['a:l'].parentId, 'c:l', 'it leads its run')
  assert.deepEqual(r.asked, [])
})

test('of two runs of one coordinator the last by name counts, also when the pane is an agent of a third', () => {
  const first = run({ run: '2026-12-01-acme-old', agents: [] })
  assert.deepEqual(read([run(), first]).asked, [['/acme/api', RUN]])
  const r = read([run(), first, run({ run: '2026-12-25-acme-next', coordinator: 'term_b', agents: ['term_c'] })])
  assert.equal(r.tree.agents['c:l'].run, '2026-12-25-acme-next')
  assert.deepEqual(r.asked, [['/acme/api', RUN], ['/acme/api', '2026-12-25-acme-next']], 'each for the run it leads')
})

test('the name asked for is the folder\'s own, not the masked one', () => {
  const name = '2026-12-24-0123456789abcdef0123456789abcdef'
  const r = read([run({ run: name })])
  assert.notEqual(r.tree.agents['c:l'].run, name)
  assert.deepEqual(r.asked, [['/acme/api', name]])
})

test('with no record the tree is the one of before, with no new key', () => {
  const input = { worktrees: [row()], terminals, dispatches: [], runs: [run()] }
  const tree = buildTree(input)
  assert.deepEqual(buildTree({ ...input, autonomyOf: () => null }), tree)
  assert.ok(Object.values(tree.agents).every((a) => !('autonomy' in a)))
})

test('the worker gives it to the panel and to the Canvas, reads it again each time, and never with craftarRuns off', async () => {
  const home = tempDir(), ws = tempDir()
  const runs = join(home, '.local/share/acme-shop/orchestration/runs', RUN), dir = join(ws, 'docs/initiatives', RUN), file = join(dir, 'autonomy.md')
  mkdirSync(runs, { recursive: true })
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(runs, 'coordinator.handle'), 'term_c')
  const write = (until: string) => writeFileSync(file, `---\nschema: 1\nkind: autonomy\ngranted: 2026-12-24T13:38:00Z\nscope: ["merge in dev"]\nuntil: ${until}\n---\n`)
  write('the cart ships')
  main.setHomeForTests(home)
  main.setAntigravityForTests({ open: null })
  main.setCliRunnerForTests(async (args) => {
    const key = `${args[0]} ${args[1]}`
    if (key === 'worktree ps') return { worktrees: [row({ path: ws })] }
    if (key === 'terminal list') return { terminals }
    if (key === 'orchestration worker-list') return { workers: [] }
    if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
    if (key === 'bot list') return { bots: [] }
    if (key === 'repo list') return { repos: [] }
    throw new Error(`unexpected ${key}`)
  })
  let touched = 0
  main.setAutonomyFsForTests({ ...nodeAutonomyFs, lstat: (p) => { touched++; return nodeAutonomyFs.lstat(p) } })
  try {
    for (const on of [true, false]) {
      write('the cart ships')
      touched = 0
      const w = await mountWorker(main, { host: mockHost({ settings: { orcaCli: '', craftarRuns: on, refreshSeconds: 20, pricePerMillion: '' } }) })
      const until = async (name = 'graph.snapshot') => ((await w.request(name, { fresh: true })) as main.Snapshot).tree.agents['c:l'].autonomy?.until
      assert.equal(await until(), on ? 'the cart ships' : undefined)
      assert.equal(await until('graph.canvas'), on ? 'the cart ships' : undefined)
      write('Friday')
      assert.equal(await until(), on ? 'Friday' : undefined)
      writeFileSync(file, 'acme')
      assert.equal(await until(), undefined, 'a broken file leaves none, not the last good one')
      rmSync(file)
      assert.equal(await until(), undefined)
      assert.equal(touched > 0, on)
      await w.deactivate()
    }
  } finally {
    main.setAutonomyFsForTests(null)
  }
})
