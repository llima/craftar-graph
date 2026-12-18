import { afterEach, assert, mockHost, mountWorker, mount, test, type TestPanel } from 'orca/testing'
import * as main from './worker'
import * as panel from './panel'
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
let view: TestPanel | undefined
afterEach(() => view?.unmount())

test('Today lives in worker memory: a finish seen between refreshes is listed, masked, and nothing is stored', async () => {
  const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 20 } }) })
  await w.request('graph.snapshot', { fresh: true })
  state = 'done'
  stateStartedAt = Date.now() // Set the state started time so it counts as since the start
  const s = (await w.request('graph.snapshot', { fresh: true })) as main.Snapshot & { today: { entries: { kind: string; agentId: string | null }[]; digest: { workers: { done: number } } } }
  assert.ok(s.today.entries.some((e) => e.kind === 'done' && e.agentId === 'tA:l'))
  assert.equal(s.today.digest.workers.done, 1)
  const text = JSON.stringify([s.today, w.logs, w.posts, w.host.data().storage])
  assert.ok(!text.includes('ops@acme.example'))
  assert.deepEqual(Object.keys(w.host.data().storage), [])
  stateStartedAt = null
  await w.deactivate()
})

test('the panel draws Today above the tree and choosing an entry selects the agent, running nothing', async () => {
  const opened: string[] = []
  state = 'waiting'
  const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 20 } }) })
  const snap = await w.request('graph.snapshot', { fresh: true })
  await w.deactivate()
  const host = mockHost({
    requests: {
      'graph.snapshot': () => snap,
      'graph.collapsed.get': () => ({}),
      'graph.collapsed.set': () => ({ ok: true }),
      'graph.open': (input: unknown) => { opened.push((input as { id: string }).id); return { ok: true } },
    } as never,
  })
  view = await mount(panel, { host })
  assert.deepEqual(view.warnings, [])
  assert.ok(view.find({ text: /^since \d\d:\d\d: / }))
  const today = view.find({ label: 'Today' })!
  const agents = view.find({ label: 'Agents' })!
  assert.ok(today.path < agents.path, `${today.path} before ${agents.path}`)
  await view.press({ text: /waiting for you/ })
  assert.deepEqual(opened, [])
  assert.ok(view.find({ text: /Description/ }), 'the agent details show: it is selected')
})
