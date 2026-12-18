import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { removeTempDirs } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })

const live = () => agent({ paneKey: 'tA:l', address: 'term_a', orcaSessionId: 'sa', taskTitle: 'Build acme' })
let now: () => unknown[] = () => [live()]
let psFails = false
const calls: string[][] = []
main.setCliRunnerForTests(async (args) => {
  calls.push(args)
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') {
    if (psFails) throw new Error('acme ps failed')
    return { worktrees: [worktree({ agents: now() as never })] }
  }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'agent send' || key === 'terminal send') return { accepted: true }
  throw new Error(`unexpected ${key}`)
})
afterEach(async () => { calls.length = 0; now = () => [live()]; psFails = false; await removeTempDirs() })

function host() {
  return mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: '', refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } })
}
const TEXT = 'Keep the acme route one more release'
const SEND = { id: 'tA:l', text: TEXT, shown: 'term_a', shownSession: 'sa' }
const keys = () => calls.map((a) => `${a[0]} ${a[1]}`)

async function ready() {
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  calls.length = 0
  return w
}

test('G14: a terminal send reads worktree ps again just before it and sends while the agent is still there', async () => {
  const w = await ready()
  const r = (await w.request('graph.chat.send', SEND)) as { ok: boolean }
  assert.equal(r.ok, true)
  assert.deepEqual(keys(), ['worktree ps', 'terminal send'])
  await w.deactivate()
})

test('G14: an agent that left its terminal since the last refresh gets nothing, said without naming a button a bot card lacks', async () => {
  const gone: (() => unknown[])[] = [
    () => [],
    () => [{ ...live(), hasLivePty: false }],
    () => [{ ...live(), agentType: 'unknown' }],
    () => [{ ...live(), agentType: '' }],
    () => [{ ...live(), address: 'term_z' }],
    () => [{ ...live(), orcaSessionId: 'sz' }],
    () => [{ ...live(), agentType: 'codex' }],
  ]
  for (const g of gone) {
    const w = await ready()
    now = g
    const r = (await w.request('graph.chat.send', SEND)) as { ok: boolean; message?: string }
    assert.equal(r.ok, false)
    assert.match(r.message ?? '', /Nothing was sent/)
    assert.ok(!/Open in Orca/.test(r.message ?? ''), 'no button a bot card lacks')
    assert.ok(!(r.message ?? '').includes(TEXT))
    assert.ok(!keys().includes('terminal send'), JSON.stringify(g()))
    calls.length = 0
    now = () => [live()]
    await w.deactivate()
  }
})

test('G14: when worktree ps cannot be read before a terminal send, nothing is sent', async () => {
  const w = await ready()
  psFails = true
  const r = (await w.request('graph.chat.send', SEND)) as { ok: boolean; message?: string }
  assert.equal(r.ok, false)
  assert.ok(!keys().includes('terminal send'))
  assert.ok(!(r.message ?? '').includes('acme ps failed'))
  assert.match(r.message ?? '', /Nothing was sent/)
  assert.ok(!/Open in Orca/.test(r.message ?? ''), 'no button a bot card lacks')
  await w.deactivate()
})
