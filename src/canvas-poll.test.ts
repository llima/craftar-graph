import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ repo: 'acme-shop', agents: [agent({ paneKey: 'tA:l', address: 'term_a' })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'repo list') return { repos: [] }
  if (key === 'bot list') return { bots: [] }
  throw new Error(`unexpected ${key}`)
})
main.setFaviconGetterForTests(async () => { throw new Error('no network in tests') })
afterEach(removeTempDirs)

test('spec 64 §6.3: a Canvas asking every 5 s never pushes the periodic refresh back', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: tempDir(), refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } }) })
  await w.request('graph.canvas', { fresh: true })
  const due = main.pollDueForTests()
  assert.ok(due !== null, 'a refresh is armed')
  await new Promise((r) => setTimeout(r, 30))
  await w.request('graph.canvas', {})
  await w.request('graph.canvas', {})
  assert.equal(main.pollDueForTests(), due, 'the same refresh, not a later one')
  await w.deactivate()
})
