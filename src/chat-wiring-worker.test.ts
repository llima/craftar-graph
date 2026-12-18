import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })

const SID = '00000000-0000-4000-8000-00000000000b'
const calls: string[][] = []
main.setCliRunnerForTests(async (args) => {
  calls.push(args)
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', orcaSessionId: SID, taskTitle: 'Build acme' })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'agent read') return { entries: [{ kind: 'message', role: 'assistant', text: 'Shipped acme, password=acmeHunter2pass' }] }
  if (key === 'repo list') return { repos: [] }
  if (key === 'bot list') return { bots: [] }
  throw new Error(`unexpected ${key}`)
})
main.setFaviconGetterForTests(async () => { throw new Error('no network in tests') })
afterEach(async () => { calls.length = 0; main.setConversationSourceForTests(null); await removeTempDirs() })

function host() {
  return mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: tempDir(), refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } })
}

test('G14: the drawer reads what the Canvas console read, masked, with no CLI call of its own', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.canvas', { fresh: true })
  const c = main.canvasConsolesForTests()
  assert.ok(c)
  assert.equal(await c.pass(), 1)
  calls.length = 0
  const r = (await w.request('graph.chat.read', { id: 'tA:l' })) as { ok: boolean; at: number | null; messages: { role: string; text: string }[] }
  assert.equal(r.ok, true)
  assert.equal(typeof r.at, 'number')
  assert.deepEqual(r.messages.map((m) => m.role), ['assistant'])
  assert.ok(r.messages[0].text.includes('Shipped acme'))
  assert.ok(!JSON.stringify(r).includes('acmeHunter2pass'))
  assert.deepEqual(calls, [])
  await w.deactivate()
})
