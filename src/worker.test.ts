import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as main from './worker'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

// A test never reads the person's own ~/.gemini.
main.setAntigravityForTests({ open: null })

const calls: string[][] = []
let answers: Record<string, unknown> = {}
main.setCliRunnerForTests(async (args) => {
  calls.push(args)
  const key = `${args[0]} ${args[1]}`
  if (key in answers) return answers[key]
  if (key === 'terminal switch') return {}
  throw new Error(`unexpected ${key}`)
})
let runsDir = ''
afterEach(async () => { calls.length = 0; await removeTempDirs() })

function acme(): void {
  answers = {
    'worktree ps': { worktrees: [worktree({ agents: [
      agent({ paneKey: 'tC:l', address: 'term_c', taskTitle: 'Coordinate acme' }),
      agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme', subagents: [
        { id: 's1', agentType: 'Explore', description: 'Read acme', state: 'working', startedAt: 1 }] }),
    ] })] },
    'terminal list': { terminals: [terminal('term_c', 'tC', 'l'), terminal('term_a', 'tA', 'l')] },
    'orchestration worker-list': { workers: [] },
    'account list': { claude: { accounts: [], activeAccountId: null }, rateLimits: {} },
  }
  const root = tempDir()
  mkdirSync(join(root, '2026-12-17-acme'))
  writeFileSync(join(root, '2026-12-17-acme', 'coordinator.handle'), 'term_c\n')
  writeFileSync(join(root, '2026-12-17-acme', 'agent-1.handle'), 'term_a\n')
  runsDir = root
}

function host(settings: Record<string, unknown> = {}) {
  return mockHost({ settings: { orcaCli: '', craftarRuns: true, craftarRunsDir: runsDir, refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '', ...settings } })
}

test('the snapshot builds the tree from the stub and the run directory, with read-only calls', async () => {
  acme()
  const w = await mountWorker(main, { host: host() })
  const s = (await w.request('graph.snapshot', { fresh: true })) as main.Snapshot
  assert.equal(s.tree.agents['tA:l'].parentId, 'tC:l')
  assert.equal(s.tree.agents['tA:l'].source, 'craftar-run')
  const heads = new Set(calls.map((a) => `${a[0]} ${a[1]}`))
  assert.deepEqual([...heads].sort(), ['account list', 'orchestration worker-list', 'terminal list', 'worktree ps'])
  assert.ok(w.posts.some((p) => p.event === 'graph.changed'))
  assert.deepEqual(w.refusals, [])
  await w.deactivate()
})

test('criterion 8: a click runs terminal switch with that handle and nothing else, and writes nothing', async () => {
  acme()
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  calls.length = 0
  const before = JSON.stringify(w.host.data().storage)
  const hostCalls = w.host.calls.length
  const r = (await w.request('graph.open', { id: 'tA:l' })) as { ok: boolean }
  assert.equal(r.ok, true)
  assert.deepEqual(calls, [['terminal', 'switch', '--terminal', 'term_a']])
  assert.equal(JSON.stringify(w.host.data().storage), before)
  assert.equal(w.host.calls.slice(hostCalls).filter((c) => !/^(log|settings\.get|storage\.get)/.test(c.method)).length, 0)
  await w.deactivate()
})

test('criterion 8: an unknown id runs nothing', async () => {
  acme()
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  calls.length = 0
  const r = (await w.request('graph.open', { id: 'project:acme-portal' })) as { ok: boolean }
  assert.equal(r.ok, false)
  assert.deepEqual(calls, [])
  await w.deactivate()
})

test('criterion 14: storage holds only the collapsed sections after a full refresh', async () => {
  acme()
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  // Storage keeps only section keys matching ^section:[a-z]+$
  await w.request('graph.collapsed.set', { sections: { 'section:cost': true, 'section:direction': false, 'project:acme-portal': true, 'wt:/home/acme': false, 'tA:l': true, bad: 'x' } as never })
  await w.request('graph.snapshot', { fresh: true })
  assert.deepEqual(Object.keys(w.host.data().storage), [main.COLLAPSED_KEY])
  // Only section keys are stored; project, worktree and agent keys are dropped
  assert.deepEqual(w.host.data().storage[main.COLLAPSED_KEY], { 'section:cost': true, 'section:direction': false })
  assert.deepEqual(await w.request('graph.collapsed.get', {}), { 'section:cost': true, 'section:direction': false })
  await w.deactivate()
})

test('criterion 15: a refreshSeconds below 10 is read as 10', () => {
  assert.equal(main.clampRefresh(3), 10)
  assert.equal(main.clampRefresh(0), 10)
  assert.equal(main.clampRefresh(-5), 10)
  assert.equal(main.clampRefresh(10), 10)
  assert.equal(main.clampRefresh(45), 45)
  assert.equal(main.clampRefresh(9000), 600)
  assert.equal(main.clampRefresh('x'), 20)
  assert.equal(main.clampRefresh(undefined), 20)
})

test('one read at a time: concurrent refreshes share the read in flight', async () => {
  acme()
  const w = await mountWorker(main, { host: host() })
  await Promise.all([
    w.request('graph.snapshot', { fresh: true }),
    w.request('graph.snapshot', { fresh: true }),
    w.request('graph.snapshot', { fresh: true }),
  ])
  const ps = calls.filter((a) => a[0] === 'worktree' && a[1] === 'ps').length
  assert.ok(ps <= 2, `worktree ps ran ${ps} times`)
  await w.deactivate()
})

test('a failed read keeps the last tree and masks its error', async () => {
  acme()
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  answers['worktree ps'] = undefined
  delete answers['worktree ps']
  main.setCliRunnerForTests(async (args) => {
    calls.push(args)
    throw new Error('boom token=abcdefghijklmnopqrstuvwxyz0123456789 for dev@acme.example')
  })
  const s = (await w.request('graph.snapshot', { fresh: true })) as main.Snapshot
  assert.ok(s.tree.agents['tA:l'])
  assert.ok(s.error)
  assert.ok(!s.error!.includes('dev@acme.example'))
  assert.ok(!s.error!.includes('abcdefghijklmnopqrstuvwxyz0123456789'))
  main.setCliRunnerForTests(async (args) => {
    calls.push(args)
    const key = `${args[0]} ${args[1]}`
    if (key in answers) return answers[key]
    if (key === 'terminal switch') return {}
    throw new Error(`unexpected ${key}`)
  })
  await w.deactivate()
})

test('the run adapter is silent with the setting off', async () => {
  acme()
  const w = await mountWorker(main, { host: host({ craftarRuns: false }) })
  const s = (await w.request('graph.snapshot', { fresh: true })) as main.Snapshot
  assert.equal(s.tree.agents['tA:l'].parentId, null)
  await w.deactivate()
})
