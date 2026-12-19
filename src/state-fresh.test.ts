import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
let state = 'working'
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ repo: 'acme-shop', agents: [agent({ paneKey: 'tA:l', address: 'term_a', state })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'repo list') return { repos: [] }
  if (key === 'bot list') return { bots: [] }
  throw new Error(`unexpected ${key}`)
})
afterEach(removeTempDirs)
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

// Busy agents send a status event every moment: each one used to push the read back, up to the 20 s poll.
test('a new state is read within seconds also while events never stop, and the Canvas is told', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: tempDir(), refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } }) })
  await w.request('graph.canvas', { fresh: true })
  const told = w.posts.filter((p) => p.event === 'graph.changed').length
  state = 'done'
  const from = Date.now()
  let seen: number | null = null
  while (seen === null && Date.now() - from < 4000) {
    await w.emit('agent.status.changed', { workspaceId: null, paneKey: 'tA:l', state: 'done', receivedAt: 1 })
    await wait(100)
    const s = (await w.request('graph.canvas', {})) as main.CanvasSnapshot
    if (Object.values(s.tree.agents)[0].state === 'done') seen = Date.now() - from
  }
  assert.ok(seen !== null && seen < 3000, `seen after ${seen} ms`)
  assert.ok(w.posts.filter((p) => p.event === 'graph.changed').length > told)
  await w.deactivate()
})
