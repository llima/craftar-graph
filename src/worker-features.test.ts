import { assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

// A test never reads the person's own ~/.gemini.
main.setAntigravityForTests({ open: null })

main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', orcaSessionId: 'sess-a' })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  return {}
})

test('the Canvas\'s answer carries Cost, the side panel\'s does not, and nothing is stored', async () => {
  const host = mockHost({
    settings: { craftarRuns: false, refreshSeconds: 20, pricePerMillion: '' },
    results: { 'agent.listSessions': () => ({ sessions: [
      { sessionId: 'sess-a', agent: 'claude', title: 'Build acme', workspaceId: 'wt-main', createdAt: 1, updatedAt: 2, totalTokens: 1234, running: true, hostId: 'local', branch: 'main', messageCount: 10 },
    ], truncated: false }) } as never,
  })
  const w = await mountWorker(main, { host })
  const s = (await w.request('graph.canvas', { fresh: true })) as main.Snapshot & { cost: { workspaces: { tokens: number }[] } }
  assert.equal(s.cost.workspaces[0].tokens, 1234)
  assert.deepEqual(Object.keys((await w.request('graph.snapshot', { fresh: true })) as object).sort(), ['at', 'error', 'today', 'tree'], 'the side panel gets only what it draws')
  assert.ok(Object.keys(w.host.data().storage).every((k) => k === 'today'))
  assert.deepEqual(w.refusals, [])
  await w.deactivate()
})

test('history unavailable: Cost says so and the tree still draws', async () => {
  const host = mockHost({
    settings: { craftarRuns: false, refreshSeconds: 20, pricePerMillion: '' },
    results: { 'agent.listSessions': () => { throw hostError('unavailable', 'history not available') } } as never,
  })
  const w = await mountWorker(main, { host })
  const s = (await w.request('graph.canvas', { fresh: true })) as main.Snapshot & { cost: { error: string | null } }
  assert.ok(s.tree.agents['tA:l'])
  assert.equal(s.cost.error, 'Session history is not available')
  await w.deactivate()
})
