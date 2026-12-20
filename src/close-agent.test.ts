import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { assertAllowed, closeArgs } from './sources'
import { removeTempDirs } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })

const live = () => agent({ paneKey: 'tA:l', address: 'term_a', orcaSessionId: 'sa', taskTitle: 'Build acme' })
let now: () => unknown[] = () => [live()]
let listed: () => unknown[] = () => [terminal('term_a', 'tA', 'l')]
let ps: (agents: unknown[]) => unknown = (agents) => ({ worktrees: [worktree({ agents: agents as never })] })
let closeAnswer: () => unknown = () => ({ close: { handle: 'term_a', tabId: 'tA', closeMode: 'tab', ptyKilled: false } })
const calls: string[][] = []
main.setCliRunnerForTests(async (args) => {
  calls.push(args)
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return ps(now())
  if (key === 'terminal list') return { terminals: listed() }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'terminal close') return closeAnswer()
  throw new Error(`unexpected ${key}`)
})
afterEach(async () => {
  calls.length = 0
  now = () => [live()]
  listed = () => [terminal('term_a', 'tA', 'l')]
  closeAnswer = () => ({ close: { handle: 'term_a', tabId: 'tA', closeMode: 'tab', ptyKilled: false } })
  await removeTempDirs()
})

const host = () => mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: '', refreshSeconds: 20, pricePerMillion: '' } })
const CLOSE = { id: 'tA:l', shown: 'term_a', shownSession: 'sa' }
const keys = () => calls.map((a) => `${a[0]} ${a[1]}`)
async function ready() {
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  calls.length = 0
  return w
}

test('close: the allow list takes terminal close of one handle and its tab, nothing wider', () => {
  assert.deepEqual(closeArgs('term_a'), ['terminal', 'close', '--terminal', 'term_a', '--tab'])
  assertAllowed(closeArgs('term_a'))
  for (const bad of [
    ['terminal', 'close', '--terminal', 'term_a'],
    ['terminal', 'close', '--worktree', 'active', '--all'],
    ['terminal', 'close', '--terminal', 'term_a', '--tab', '--all'],
    ['terminal', 'close', '--terminal', '--tab', 'term_a'],
    ['terminal', 'close', '--terminal', 'term a;x', '--tab'],
    ['terminal', 'close', '--terminal', 'term_a', '--tab', '--environment', 'x'],
  ]) {
    let refused = false
    try { assertAllowed(bad) } catch (e) { refused = /not allowed/.test(String(e)) }
    assert.ok(refused, JSON.stringify(bad))
  }
})

test('close: worktree ps and terminal list are read again just before, then one terminal close of that handle and its tab', async () => {
  const w = await ready()
  const r = (await w.request('graph.agent.close', CLOSE)) as { ok: boolean }
  assert.equal(r.ok, true)
  assert.deepEqual(keys().slice(0, 3), ['worktree ps', 'terminal list', 'terminal close'])
  assert.equal(keys().filter((k) => k === 'terminal close').length, 1)
  assert.deepEqual(calls[2], ['terminal', 'close', '--terminal', 'term_a', '--tab'])
  await w.deactivate()
})

test('close: an agent gone, moved, or a handle Orca no longer lists, closes nothing (a closed handle still answers ok)', async () => {
  const cases: [() => unknown[], () => unknown[]][] = [
    [() => [], () => [terminal('term_a', 'tA', 'l')]],
    [() => [{ ...live(), hasLivePty: false }], () => [terminal('term_a', 'tA', 'l')]],
    [() => [{ ...live(), address: 'term_z' }], () => [terminal('term_a', 'tA', 'l')]],
    [() => [{ ...live(), orcaSessionId: 'sz' }], () => [terminal('term_a', 'tA', 'l')]],
    [() => [live()], () => []],
    [() => [live()], () => [terminal('term_z', 'tA', 'l')]],
  ]
  for (const [ps, list] of cases) {
    const w = await ready()
    now = ps
    listed = list
    const r = (await w.request('graph.agent.close', CLOSE)) as { ok: boolean; message?: string }
    assert.equal(r.ok, false)
    assert.match(r.message ?? '', /Nothing was closed/)
    assert.ok(!keys().includes('terminal close'))
    calls.length = 0
    now = () => [live()]
    listed = () => [terminal('term_a', 'tA', 'l')]
    await w.deactivate()
  }
})

test('close: a request naming another handle or session than the tree\'s, a chat, or no agent closes nothing and reads nothing', async () => {
  const w = await ready()
  for (const input of [{ ...CLOSE, shown: 'term_z' }, { ...CLOSE, shownSession: 'sz' }, { id: 'tA:l' }, { ...CLOSE, id: 'nobody' }, null, 'tA:l']) {
    const r = (await w.request('graph.agent.close', input)) as { ok: boolean }
    assert.equal(r.ok, false, JSON.stringify(input))
  }
  assert.ok(!keys().includes('terminal close'))
  await w.deactivate()
})

test('close: Orca refusing is said in its words, masked, with Open in Orca; no retry, no other call', async () => {
  const w = await ready()
  closeAnswer = () => { throw Object.assign(new Error('not allowed for acme token sk-ant-api03-abcdefghijklmnopqrstuvwxyz'), { code: 'forbidden' }) }
  const r = (await w.request('graph.agent.close', CLOSE)) as { ok: boolean; message?: string }
  assert.equal(r.ok, false)
  assert.match(r.message ?? '', /Orca did not close it/)
  assert.match(r.message ?? '', /Open in Orca/)
  assert.ok(!(r.message ?? '').includes('abcdefghijklmnop'))
  assert.equal(keys().filter((k) => k === 'terminal close').length, 1)
  await w.deactivate()
})

test('close: one at a time per agent', async () => {
  const w = await ready()
  let release!: () => void
  closeAnswer = () => new Promise((r) => { release = () => r({ close: {} }) })
  const first = w.request('graph.agent.close', CLOSE)
  await new Promise((r) => setTimeout(r, 10))
  const second = (await w.request('graph.agent.close', CLOSE)) as { ok: boolean }
  assert.equal(second.ok, false)
  release()
  assert.equal(((await first) as { ok: boolean }).ok, true)
  assert.equal(keys().filter((k) => k === 'terminal close').length, 1)
  await w.deactivate()
})

test('review: a bot\'s agent, or an agent of a worktree on another host, is not closed; the worker says so', async () => {
  for (const over of [{ bot: 'Acme Desk' }, { hostId: 'ssh-acme' }]) {
    ps = (agents) => ({ worktrees: [{ ...worktree({ agents: agents as never }), ...over }] })
    const v = await ready()
    const r = (await v.request('graph.agent.close', CLOSE)) as { ok: boolean; message?: string }
    assert.equal(r.ok, false, JSON.stringify(over))
    assert.match(r.message ?? '', /Nothing was closed/)
    assert.ok(!keys().includes('terminal close'))
    ps = (agents) => ({ worktrees: [worktree({ agents: agents as never })] })
    await v.deactivate()
  }
})

test('review: a close Orca never answered is said as not confirmed, not as refused', async () => {
  const w = await ready()
  closeAnswer = () => { throw new Error('Command failed: orca terminal close (timed out)') }
  const r = (await w.request('graph.agent.close', CLOSE)) as { ok: boolean; message?: string }
  assert.equal(r.ok, false)
  assert.match(r.message ?? '', /Not confirmed/)
  assert.ok(!/did not close it/.test(r.message ?? ''))
  await w.deactivate()
})
