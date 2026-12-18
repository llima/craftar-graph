import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'
import { buildTree } from './model'
import { costView } from './cost'

// A test never reads the person's own ~/.gemini.
main.setAntigravityForTests({ open: null })

const SEL = 'identity:wt2:local:0000aaaa-1111-2222-3333-444455556666'
const WT_ID = 'repo-acme::/home/acme/acme-portal'

test('Cost matches a session by the worktree address, as Orca writes it', () => {
  const wt = worktree({ worktreeId: WT_ID, address: { worktree: SEL }, agents: [agent({ paneKey: 'tA:l', address: 'term_a' })] })
  const tree = buildTree({ worktrees: [wt], terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [] })
  const v = costView({ tree, worktrees: [wt], price: null, agentTokens: {}, sessions: [{ sessionId: 's1', workspaceId: SEL, totalTokens: 700 }] })
  assert.deepEqual(v.workspaces.map((w) => w.tokens), [700])
})

const calls: string[][] = []
afterEach(() => { calls.length = 0 })

test('a chat session with no terminal runs nothing when opened', async () => {
  main.setCliRunnerForTests(async (args) => {
    calls.push(args)
    const key = `${args[0]} ${args[1]}`
    if (key === 'worktree ps') return { worktrees: [worktree({ agents: [agent({ paneKey: 'structured-agent-session-abc:1', address: 'orca_session_id:abc', state: 'done' })] })] }
    if (key === 'terminal list') return { terminals: [] }
    if (key === 'orchestration worker-list') return { workers: [] }
    return {}
  })
  const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 20 } }) })
  await w.request('graph.snapshot', { fresh: true })
  calls.length = 0
  const r = (await w.request('graph.open', { id: 'structured-agent-session-abc:1' })) as { ok: boolean; message: string }
  assert.equal(r.ok, false)
  assert.match(r.message, /chat session/)
  assert.deepEqual(calls, [])
  await w.deactivate()
})

test('criterion 10 across every surface: no token or address in any worker answer', async () => {
  const SECRETS = ['sk-ant-api03-ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ1', 'ops@acme.example', 'ghp_Z1y2X3w4V5u6T7s8R9q0P1o2N3m4L5k6J7i8']
  main.setCliRunnerForTests(async (args) => {
    const key = `${args[0]} ${args[1]}`
    if (key === 'worktree ps') return { worktrees: [worktree({ displayName: 'feat/acme ops@acme.example', agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: `Use ${SECRETS[0]}`, prompt: `mail ${SECRETS[1]}`, toolName: 'Bash', toolInput: `git clone https://x:${SECRETS[2]}@github.com/acme/portal` })] })] }
    if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
    if (key === 'orchestration worker-list') throw new Error(`worker-list failed for ${SECRETS[1]} with ${SECRETS[0]}`)
    if (key === 'account list') throw new Error(`account list failed for ${SECRETS[1]}`)
    if (key === 'workspace cleanup') return { rows: [] }
    if (key === 'terminal switch') throw new Error(`switch failed token=${SECRETS[2]}`)
    return {}
  })
  const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 20, planPath: '/nonexistent/ops@acme.example/plan.md' } }) })
  const answers: unknown[] = []
  answers.push(await w.request('graph.snapshot', { fresh: true }))
  answers.push(await w.request('graph.open', { id: 'tA:l' }))
  answers.push(await w.request('graph.cleanup.scan', {}))
  answers.push(w.posts, w.logs)
  const text = JSON.stringify(answers)
  for (const s of SECRETS) assert.ok(!text.includes(s), s)
  await w.deactivate()
})
