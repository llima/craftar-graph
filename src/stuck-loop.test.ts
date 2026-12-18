import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { actionSig, detectStuck, stuckSettings, stuckText, trailLoop, STUCK_DEFAULTS, type TrailStep } from './stuck'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

// A test never reads the person's own ~/.gemini.
main.setAntigravityForTests({ open: null })

const now = 1_800_000_000_000
const step = (tool: string, input: string, at: number): TrailStep => ({ ...actionSig({ tool, toolInput: input })!, at })

test('going in circles: one action at least N times in the last 2N, among at most two', () => {
  assert.deepEqual(STUCK_DEFAULTS, { idleMin: 30, permissionMin: 10, loopRepeats: 4 })
  assert.equal(stuckSettings({ stuckLoopRepeats: 1 }).loopRepeats, 3)
  assert.equal(stuckSettings({ stuckLoopRepeats: 99 }).loopRepeats, 20)
  const abab = ['npm test', 'npm run lint', 'npm test', 'npm run lint', 'npm test', 'npm run lint', 'npm test'].map((x, i) => step('Bash', x, now - (7 - i) * 60_000))
  assert.deepEqual(trailLoop(abab, 4), { count: 4, what: 'Bash: npm test' })
  assert.equal(trailLoop(abab.slice(0, 5), 4), null)
  const three = ['a', 'b', 'c', 'a', 'b', 'c', 'a', 'a'].map((x, i) => step('Bash', x, now - i))
  assert.equal(trailLoop(three, 4), null)
  const t = buildTree({ worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', state: 'working', updatedAt: now })] })], terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [] })
  const a = t.agents['tA:l']
  assert.deepEqual(detectStuck(a, now, STUCK_DEFAULTS, abab), { kind: 'loop', count: 4, what: 'Bash: npm test' })
  assert.equal(detectStuck({ ...a, monitoring: true }, now, STUCK_DEFAULTS, abab), null)
  assert.equal(stuckText({ kind: 'loop', count: 4, what: 'Bash: npm test' }), 'going in circles: the same thing 4 times: Bash: npm test')
})

let call = 0
afterEach(() => { call = 0 })

test('the worker keeps the trail in memory across refreshes, masked, and marks the loop', async () => {
  const inputs = ['npm test --token=ghp_Z1y2X3w4V5u6T7s8R9q0P1o2N3m4L5k6J7i8', 'npm run lint']
  main.setCliRunnerForTests(async (args) => {
    const key = `${args[0]} ${args[1]}`
    if (key === 'worktree ps') {
      const input = inputs[call++ % 2]
      return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', state: 'working', toolName: 'Bash', toolInput: input, updatedAt: Date.now() })] })] }
    }
    if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
    if (key === 'orchestration worker-list') return { workers: [] }
    return {}
  })
  const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 20 } }) })
  let s = (await w.request('graph.snapshot', { fresh: true })) as main.Snapshot
  for (let i = 0; i < 6; i++) s = (await w.request('graph.snapshot', { fresh: true })) as main.Snapshot
  const why = s.tree.agents['tA:l'].stuck
  assert.equal(why?.kind, 'loop')
  assert.equal((why as { count: number }).count, 4)
  const text = JSON.stringify([s, w.logs, w.posts, w.host.data().storage])
  assert.ok(!text.includes('ghp_Z1y2X3w4V5u6T7s8R9q0P1o2N3m4L5k6J7i8'))
  assert.deepEqual(Object.keys(w.host.data().storage), [])
  await w.deactivate()
})
