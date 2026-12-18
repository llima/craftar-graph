import { afterEach, assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { nonJsonPath } from '../test-support/orca-json'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
main.setFaviconGetterForTests(async () => { throw new Error('no network in tests') })
afterEach(removeTempDirs)

let failRead = false
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (failRead && key === 'worktree ps') throw new Error('Orca not readable')
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', orcaSessionId: 'sess-a' })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'repo list') return { repos: [] }
  if (key === 'bot list') return { bots: [] }
  return {}
})

const SETTINGS = { craftarRuns: false, refreshSeconds: 20, planPath: '', pricePerMillion: '2.5' }

// agent.listSessions as the host builds it: createdAt, updatedAt and totalTokens are copied as Orca has them,
// so a session Orca holds no count or date for comes with those fields undefined.
const SPARSE = { sessions: [
  { sessionId: 'sess-a', agent: 'claude', title: 'Build acme', workspaceId: 'wt-main', hostId: 'local', branch: 'main', createdAt: undefined, updatedAt: 2, messageCount: undefined, totalTokens: undefined, running: true },
  { sessionId: 'sess-b', agent: 'codex', title: 'Review acme', workspaceId: null, hostId: 'local', branch: null, createdAt: 1, updatedAt: 3, messageCount: 4, totalTokens: 900, running: false },
], truncated: false }

for (const name of ['graph.snapshot', 'graph.canvas']) {
  test(`${name}: the answer is JSON Orca accepts when a history session has no count or date`, async () => {
    failRead = false
    main.setHomeForTests(tempDir())
    const w = await mountWorker(main, { host: mockHost({ settings: SETTINGS, results: { 'agent.listSessions': () => SPARSE } as never }) })
    const answer = await w.request(name, { fresh: true })
    assert.equal(nonJsonPath(answer), null)
    await w.deactivate()
  })

  test(`${name}: the answer is JSON Orca accepts when the first read fails`, async () => {
    failRead = true
    main.setHomeForTests(tempDir())
    const w = await mountWorker(main, { host: mockHost({ settings: SETTINGS, results: { 'agent.listSessions': () => { throw hostError('unavailable', 'no history') } } as never }) })
    const answer = (await w.request(name, { fresh: true })) as { error: string | null }
    assert.equal(nonJsonPath(answer), null)
    assert.ok(answer.error, 'the read error reaches the panel')
    await w.deactivate()
    failRead = false
  })
}
