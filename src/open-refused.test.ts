// graph.open, the panel's Open session and Feed card: a terminal switch Orca refuses comes back masked.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
const calls: string[][] = []
main.setCliRunnerForTests(async (args) => {
  calls.push(args)
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', state: 'waiting' })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'terminal switch') throw new Error(`terminal term_a is gone, token ghp_${'a'.repeat(36)}`)
  throw new Error(`unexpected ${key}`)
})

test('a terminal switch Orca refuses: ok false, one call, the message masked', async () => {
  const w = await mountWorker(main, { host: mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: '', refreshSeconds: 20, pricePerMillion: '' } }) })
  await w.request('graph.snapshot', { fresh: true })
  calls.length = 0
  const r = (await w.request('graph.open', { id: 'tA:l' })) as { ok: boolean; message: string }
  assert.equal(r.ok, false)
  assert.deepEqual(calls, [['terminal', 'switch', '--terminal', 'term_a']])
  assert.match(r.message, /terminal term_a is gone/)
  assert.ok(!r.message.includes('a'.repeat(36)), 'the token is masked')
  await w.deactivate()
})
