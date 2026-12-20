import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })

const SECRET = 'ghp_acme1234567890abcdefABCDEF123456'
const MAIL = 'ops@acme.example'
const LONG = 'acme '.repeat(2000)
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ repo: 'acme-shop', agents: [agent({ paneKey: 'tA:l', address: 'term_a', lastAssistantMessage: `Use ${SECRET} and write to ${MAIL} first.\n${LONG}` })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'repo list') return { repos: [] }
  if (key === 'bot list') return { bots: [] }
  throw new Error(`unexpected ${key}`)
})
main.setFaviconGetterForTests(async () => { throw new Error('no network in tests') })
afterEach(removeTempDirs)

function host() {
  return mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: tempDir(), refreshSeconds: 20, pricePerMillion: '' } })
}

test('the last message is masked on its first line, capped, and never stored, in the Canvas and the panel', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: host() })
  const before = JSON.stringify({ ...w.host.data().storage, today: undefined })
  const c = JSON.stringify(await w.request('graph.canvas', { fresh: true }))
  const p = JSON.stringify(await w.request('graph.snapshot', { fresh: true }))
  for (const s of [c, p]) {
    assert.ok(!s.includes(SECRET), 'token masked')
    assert.ok(!s.includes(MAIL), 'e-mail masked')
  }
  const snap = (await w.request('graph.canvas', {})) as main.CanvasSnapshot
  const a = Object.values(snap.tree.agents)[0]
  assert.ok(a.lastMessage != null && a.lastMessage.length <= 2000, 'capped at 2000 characters')
  assert.equal(JSON.stringify({ ...w.host.data().storage, today: undefined }), before)
  await w.deactivate()
})
