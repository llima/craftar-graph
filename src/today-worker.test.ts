import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
let state = 'working'
let stateStartedAt: number | null = null
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme ops@acme.example', state, stateStartedAt })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  return {}
})

test('Today lives in worker memory: a finish seen between refreshes is listed, masked, and only the Today record is stored', async () => {
  const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 20 } }) })
  await w.request('graph.snapshot', { fresh: true })
  state = 'done'
  stateStartedAt = Date.now() // Set the state started time so it counts as since the start
  const s = (await w.request('graph.snapshot', { fresh: true })) as main.Snapshot & { today: { entries: { kind: string; agentId: string | null }[]; digest: { workers: { done: number } } } }
  assert.ok(s.today.entries.some((e) => e.kind === 'done' && e.agentId === 'tA:l'))
  assert.equal(s.today.digest.workers.done, 1)
  const text = JSON.stringify([s.today, w.logs, w.posts, w.host.data().storage])
  assert.ok(!text.includes('ops@acme.example'))
  assert.ok(Object.keys(w.host.data().storage).every((k) => k === 'today'))
  stateStartedAt = null
  await w.deactivate()
})
