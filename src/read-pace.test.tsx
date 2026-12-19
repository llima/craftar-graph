import { afterEach, assert, mockHost, mount, mountWorker, test } from 'orca/testing'
import { mock } from 'node:test'
import * as main from './worker'
import * as panel from './panel'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

// Each read costs Orca several processes, and busy agents send an event every moment: here the clock is the test's own.
let state: 'working' | 'done' = 'working'
let reads: number[] = []
let broken = false
let slow: Promise<void> | null = null // what a read waits for, when a test holds one
main.setAntigravityForTests({ open: null })
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') {
    reads.push(Date.now())
    if (broken) throw new Error('acme: no answer')
    await slow
    return { worktrees: [worktree({ repo: 'acme-shop', agents: [agent({ paneKey: 'tA:l', address: 'term_a', state })] })] }
  }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'repo list') return { repos: [] }
  if (key === 'bot list') return { bots: [] }
  throw new Error(`unexpected ${key}`)
})
afterEach(async () => { mock.timers.reset(); await removeTempDirs() })

/** Lets what a timer or an event set off run to its end; setImmediate is not mocked. */
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)) }
const pass = async (ms: number) => { for (let t = 0; t < ms; t += 100) { mock.timers.tick(100); await settle() } }

async function start(refreshSeconds: number) {
  state = 'working'
  reads = []
  broken = false
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 })
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: mockHost({ settings: { orcaCli: '', craftarRuns: false, refreshSeconds, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } }) })
  await settle()
  const event = async () => { void w.emit('agent.status.changed', { workspaceId: null, paneKey: 'tA:l', state, receivedAt: 1 }); await settle() }
  const ask = async (name: string, input: Record<string, boolean>) => {
    const answer = w.request(name, input) as Promise<main.Snapshot>
    await settle()
    return Object.values((await answer).tree.agents)[0]?.state
  }
  /** Events 600 ms apart, as from agents that never pause. */
  const busy = async (ms: number, each: () => Promise<unknown> = async () => {}) => { for (let t = 0; t < ms; t += 600) { await event(); await each(); await pass(600) } }
  return { w, event, ask, busy }
}
const gaps = () => reads.slice(1).map((t, i) => t - reads[i])

test('with the Canvas open, events start at most one read every two seconds, and a new state shows within that', async () => {
  const { w, event, ask, busy } = await start(600)
  await ask('graph.canvas', { fresh: true })
  await busy(60_000, () => ask('graph.canvas', {}))
  assert.ok(gaps().every((g) => g >= 2_000), gaps().join(' '))
  assert.ok(reads.length >= 25 && reads.length <= 31, `${reads.length} reads in a minute`)
  state = 'done'
  const from = Date.now()
  while (await ask('graph.canvas', {}) !== 'done' && Date.now() - from < 10_000) { await event(); await pass(100) }
  assert.ok(Date.now() - from <= 2_100, `${Date.now() - from} ms`)
  await pass(10_000)
  const before = reads.length, at = Date.now()
  await event()
  await pass(1_000)
  assert.equal(reads.length, before + 1)
  assert.ok(reads.at(-1)! - at <= 500, 'after a quiet time one event is read at once')
  await w.deactivate()
})

test('with both closed, events start at most one read per refreshSeconds, and still some for Today', async () => {
  const { w, busy } = await start(20)
  await busy(60_000)
  assert.ok(gaps().every((g) => g >= 20_000), gaps().join(' '))
  assert.equal(reads.length, 3)
  await w.deactivate()
})

test('opening the panel or the Canvas reads at once when the tree is older than two seconds', async () => {
  for (const [name, input] of [['graph.snapshot', { fresh: false, watching: true, opened: true }], ['graph.canvas', { fresh: false }]] as const) {
    const { w, event, ask } = await start(20)
    await event()
    await pass(3_000)
    state = 'done'
    await event()
    await pass(1_000)
    assert.equal(reads.length, 1, `${name}: held back while closed`)
    assert.equal(await ask(name, input), 'done', `${name}: never opens on an old state`)
    assert.equal(reads.length, 2)
    await pass(15_000)
    assert.equal(reads.length, 2, `${name}: the read that was held back is not made a second time`)
    await w.deactivate()
    mock.timers.reset()
  }
})

test('a panel opened again soon after it closed reads too, one that is just redrawn does not', async () => {
  const { w, ask } = await start(600)
  await ask('graph.snapshot', { fresh: false, watching: true, opened: true })
  await pass(5_000)
  await ask('graph.snapshot', { fresh: false, watching: true })
  assert.equal(reads.length, 1)
  await ask('graph.snapshot', { fresh: false, watching: true, opened: true })
  assert.equal(reads.length, 2)
  await pass(1_000)
  await ask('graph.snapshot', { fresh: false, watching: true, opened: true })
  assert.equal(reads.length, 2, 'the tree is younger than two seconds')
  await w.deactivate()
})

test('an event held back while closed is read at the open pace once someone looks', async () => {
  const { w, event, ask } = await start(20)
  await event()
  await pass(1_000)
  state = 'done'
  await event()
  assert.equal(await ask('graph.snapshot', { fresh: false, watching: true, opened: true }), 'working', 'the tree is half a second old')
  await pass(2_000)
  assert.equal(await ask('graph.snapshot', { fresh: false, watching: true }), 'done')
  assert.equal(reads.length, 2)
  await w.deactivate()
})

test('a request that does not watch opens nothing', async () => {
  const { w, ask } = await start(20)
  await ask('graph.snapshot', { fresh: true, watching: false })
  await pass(5_000)
  await ask('graph.snapshot', { fresh: false, watching: false })
  assert.equal(reads.length, 1)
  await w.deactivate()
})

test('opening during a read waits for that one, and an event that came during it is read at the open pace', async () => {
  const { w, event, ask } = await start(20)
  await event()
  await pass(30_000)
  assert.equal(reads.length, 1)
  let go = () => {}
  slow = new Promise((r) => { go = r })
  await event()
  await pass(600)
  assert.equal(reads.length, 2)
  await event()
  const answer = w.request('graph.snapshot', { fresh: false, watching: true, opened: true })
  await settle()
  slow = null
  go()
  await answer
  assert.equal(reads.length, 2, 'the read that was running answers')
  state = 'done'
  await pass(2_500)
  assert.equal(reads.length, 3)
  assert.equal(await ask('graph.snapshot', { fresh: false, watching: true }), 'done')
  await w.deactivate()
})

test('while no read has ever worked, the panel and the worker do not set each other off', async () => {
  const { w, ask } = await start(20)
  broken = true
  const changes = () => w.posts.filter((p) => p.event === 'graph.changed').length
  await ask('graph.snapshot', { fresh: false, watching: true, opened: true })
  assert.equal(reads.length, 1)
  // As the panel does: each graph.changed makes it ask again
  let heard = 0
  const listen = async (ms: number) => {
    for (let t = 0; t < ms; t += 100) {
      if (changes() > heard) { heard = changes(); await ask('graph.snapshot', { fresh: false, watching: true }) }
      await pass(100)
    }
  }
  await listen(60_000)
  assert.ok(reads.length >= 3 && reads.length <= 4, `${reads.length} reads in a minute`)
  broken = false
  await listen(21_000)
  assert.equal(await ask('graph.snapshot', { fresh: false, watching: true }), 'working', 'it goes on by itself once Orca answers')
  await w.deactivate()
})

test('a refresh by hand is never held back', async () => {
  const { w, ask } = await start(20)
  for (let i = 1; i <= 3; i++) {
    await ask('graph.canvas', { fresh: true })
    assert.equal(reads.length, i)
  }
  await w.deactivate()
})

test('the panel says when it opens, and only then', async () => {
  const asked: unknown[] = []
  const host = mockHost({ requests: { 'graph.snapshot': (input: unknown) => { asked.push(input); return { tree: { projects: [], agents: {} }, at: 1, error: null } }, 'graph.collapsed.get': () => ({}) } as never })
  const view = await mount(panel, { host })
  assert.deepEqual(asked, [{ fresh: false, watching: true, opened: true }])
  await view.post('graph.changed', {})
  assert.deepEqual(asked.slice(1), [{ fresh: false, watching: true }])
  view.unmount()
  asked.length = 0
  const again = await mount(panel, { host })
  assert.deepEqual(asked[0], { fresh: false, watching: true, opened: true }, 'each time it opens')
  again.unmount()
})
