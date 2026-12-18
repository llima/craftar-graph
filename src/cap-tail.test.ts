import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { parseProgress } from './canvas/views'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
const MSG = 'Acme step one.\n' + 'acme '.repeat(700) + '\nprogress: 70%'
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ repo: 'acme-shop', agents: [agent({ paneKey: 'tA:l', address: 'term_a', lastAssistantMessage: MSG })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'repo list') return { repos: [] }
  if (key === 'bot list') return { bots: [] }
  throw new Error(`unexpected ${key}`)
})
main.setFaviconGetterForTests(async () => { throw new Error('no network in tests') })
afterEach(removeTempDirs)

test('a long last message keeps its first line and its last progress mark within 2000 characters', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: tempDir(), refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } }) })
  const s = (await w.request('graph.canvas', { fresh: true })) as main.CanvasSnapshot
  const m = Object.values(s.tree.agents)[0].lastMessage ?? ''
  assert.ok(m.length <= 2000)
  assert.ok(m.startsWith('Acme step one.'))
  assert.equal(parseProgress(m), 70)
  await w.deactivate()
})
