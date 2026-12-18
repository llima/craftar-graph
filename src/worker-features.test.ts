import { afterEach, assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as main from './worker'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

// A test never reads the person's own ~/.gemini.
main.setAntigravityForTests({ open: null })

afterEach(removeTempDirs)

main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', orcaSessionId: 'sess-a' })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  return {}
})

test('the snapshot carries Direction and Cost, and storage still holds only the collapsed sections', async () => {
  const dir = tempDir()
  const plan = join(dir, 'plan.md')
  writeFileSync(plan, '# Acme\nGoal: ship acme\n')
  const host = mockHost({
    settings: { craftarRuns: false, refreshSeconds: 20, planPath: plan, pricePerMillion: '' },
    results: { 'agent.listSessions': () => ({ sessions: [
      { sessionId: 'sess-a', agent: 'claude', title: 'Build acme', workspaceId: 'wt-main', createdAt: 1, updatedAt: 2, totalTokens: 1234, running: true, hostId: 'local', branch: 'main', messageCount: 10 },
    ], truncated: false }) } as never,
  })
  const w = await mountWorker(main, { host })
  const s = (await w.request('graph.snapshot', { fresh: true })) as main.Snapshot & { direction: { plans: { goal: string }[] }; cost: { workspaces: { tokens: number }[] } }
  assert.equal(s.direction.plans[0].goal, 'ship acme')
  assert.equal(s.cost.workspaces[0].tokens, 1234)
  await w.request('graph.collapsed.set', { sections: { 'section:cost': true } })
  await w.request('graph.snapshot', { fresh: true })
  assert.deepEqual(Object.keys(w.host.data().storage), ['collapsed'])
  assert.deepEqual(w.refusals, [])
  await w.deactivate()
})

test('history unavailable: Cost says so and the tree still draws', async () => {
  const host = mockHost({
    settings: { craftarRuns: false, refreshSeconds: 20, planPath: '', pricePerMillion: '' },
    results: { 'agent.listSessions': () => { throw hostError('unavailable', 'history not available') } } as never,
  })
  const w = await mountWorker(main, { host })
  const s = (await w.request('graph.snapshot', { fresh: true })) as main.Snapshot & { cost: { error: string | null } }
  assert.ok(s.tree.agents['tA:l'])
  assert.equal(s.cost.error, 'Session history is not available')
  await w.deactivate()
})
