import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })

const SID = '00000000-0000-4000-8000-00000000000a'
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
afterEach(async () => { calls.length = 0; await removeTempDirs() })

function host() {
  return mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: tempDir(), refreshSeconds: 20, pricePerMillion: '' } })
}
const reads = () => calls.filter((a) => a[0] === 'agent' && a[1] === 'read')

test('criterion 24: the panel alone never starts an agent read', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  await w.request('graph.snapshot', {})
  const c = main.canvasConsolesForTests()
  assert.ok(c)
  assert.equal(await c.pass(), 0)
  assert.deepEqual(reads(), [])
  await w.deactivate()
})

test('G12: graph.canvas returns the tree, the header sources and masked console lines, and stores nothing', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: host() })
  const before = JSON.stringify({ ...w.host.data().storage, today: undefined })
  const first = (await w.request('graph.canvas', { fresh: true })) as main.CanvasSnapshot
  assert.ok(first.tree.agents['tA:l'])
  assert.ok('tokensToday' in first && 'accounts' in first)
  const c = main.canvasConsolesForTests()
  assert.ok(c)
  assert.equal(await c.pass(), 1)
  assert.deepEqual(reads(), [['agent', 'read', '--id', SID, '--limit', '60']])
  const s = (await w.request('graph.canvas', {})) as main.CanvasSnapshot
  const log = s.logs['tA:l']
  assert.ok(log.length > 0)
  assert.ok(!/acmeHunter2pass/.test(JSON.stringify(s)))
  assert.equal(JSON.stringify({ ...w.host.data().storage, today: undefined }), before)
  assert.deepEqual(w.refusals, [])
  await w.deactivate()
})
