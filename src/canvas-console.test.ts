import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertAllowed } from './sources'
import { buildLog, CONSOLE_TIMING, installCanvasConsoles, promptLine, toMessages } from './canvas-console'
import type { Tree, TreeAgent } from './types'

function ag(id: string, over: Partial<TreeAgent> = {}): TreeAgent {
  return {
    id, handle: `term_${id}`, orcaSessionId: `00000000-0000-4000-8000-${id.padStart(12, '0')}`, role: 'agent', agentType: 'claude',
    shellLabel: 'claude', state: 'working', stateSince: null, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`,
    description: null, tool: null, toolInput: null, project: 'acme-portal', worktreeId: 'wt-main', worktreeSelector: null,
    worktreeLabel: 'main', parentId: null, source: 'none', run: null, alsoClaimedBy: [], children: [], subagents: [], ...over,
  }
}
function tree(n: number, over: (i: number) => Partial<TreeAgent> = () => ({})): Tree {
  const agents: Record<string, TreeAgent> = {}
  for (let i = 1; i <= n; i++) agents[String(i)] = ag(String(i), over(i))
  return { projects: [], agents }
}

test('G12: agent read passes only as agent read --id <session> --limit <1..100>', () => {
  assert.doesNotThrow(() => assertAllowed(['agent', 'read', '--id', '00000000-0000-4000-8000-000000000001', '--limit', '60']))
  assert.doesNotThrow(() => assertAllowed(['agent', 'read', '--id', 'acme-session_1', '--limit', '1']))
  assert.doesNotThrow(() => assertAllowed(['agent', 'read', '--id', 'acme', '--limit', '100']))
  for (const args of [
    ['agent', 'read'],
    ['agent', 'read', '--id', 'acme'],
    ['agent', 'read', '--limit', '60', '--id', 'acme'],
    ['agent', 'read', '--id', 'acme', '--limit', '0'],
    ['agent', 'read', '--id', 'acme', '--limit', '101'],
    ['agent', 'read', '--id', 'acme', '--limit', '6x'],
    ['agent', 'read', '--id', 'acme', '--limit', '60', '--environment', 'acme-box'],
    ['agent', 'read', '--id', 'acme', '--limit', '60', '--json'],
    ['agent', 'read', '--id', '--environment', '--limit', '60'],
    ['agent', 'read', '--id', '-x', '--limit', '60'],
    ['agent', 'read', '--id', '', '--limit', '60'],
    ['agent', 'read', '--id', 'acme; touch /tmp/x', '--limit', '60'],
    ['agent', 'read', '--id', 'a'.repeat(201), '--limit', '60'],
    ['agent', 'send', '--id', 'acme', '--text', 'hi'],
    ['terminal', 'send', '--terminal', 'term_acme1', '--text', 'hi'],
    ['terminal', 'send', '--terminal', 'term_acme1', '--text', 'hi', '--now'],
    ['terminal', 'send', '--terminal', 'acme1', '--text', 'hi', '--enter'],
    ['agent', 'send', '--id', 'orca_session_id:acme', '--text', 'hi', '--interrupt'],
    ['agent', 'send', '--id', 'orca_session_id:acme', '--text', 'hi', '--environment', 'acme-box'],
    ['agent', 'list'],
  ]) assert.throws(() => assertAllowed(args), /not allowed/, args.join(' '))
})

test('G12 §9: console lines mask a secret, an e-mail and a home folder from an acme transcript', () => {
  const entries = [
    { kind: 'message', role: 'user', text: 'Deploy acme with API_KEY=sk-acme1234567890abcdef1234 please' },
    { kind: 'message', role: 'assistant', text: 'Mailed ops@acme.example from /home/acmeuser/acme-portal' },
    { kind: 'tool', name: 'Bash', state: 'failed' },
  ]
  const log = buildLog(entries, [], 0)
  const text = JSON.stringify(log)
  assert.doesNotMatch(text, /sk-acme1234567890abcdef1234/)
  assert.doesNotMatch(text, /ops@acme\.example/)
  assert.doesNotMatch(text, /acmeuser/)
  assert.deepEqual(log.map((l) => l.k), ['ask', 'say', 'tool'])
  assert.equal(log[2].s, 'bad')
  const msgs = JSON.stringify(toMessages(entries))
  assert.doesNotMatch(msgs, /sk-acme1234567890abcdef1234|ops@acme\.example|acmeuser/)
  assert.match(msgs, /"role":"user"/)
  assert.match(msgs, /"role":"tool"/)
})

test('promptLine keeps the task of a dispatched prompt and drops Orca notes', () => {
  assert.equal(promptLine('preamble\n=== TASK ===\nBuild the acme cart'), 'Build the acme cart')
  assert.equal(promptLine('You have 2 orchestration messages waiting'), '')
  assert.equal(promptLine('\u2014\u2014 From: acme-coordinator\nSubject: Review acme\n\nbody'), 'Review acme')
})

test('criterion 24: no read at all while no Canvas watches', async () => {
  const calls: string[][] = []
  const c = installCanvasConsoles({ run: async (a) => { calls.push(a); return { entries: [] } }, tree: () => tree(3), watching: () => false, timers: false })
  assert.equal(await c.pass(), 0)
  c.wake()
  c.prioritize('00000000-0000-4000-8000-000000000001')
  assert.deepEqual(calls, [])
  c.dispose()
})

test('criterion 24: at most 8 sessions a pass, 3 at once, each with --limit 60, no reread within 25 s', async () => {
  let t = 1_000_000
  let inFlight = 0
  let peak = 0
  const calls: string[][] = []
  const run = async (a: string[]) => {
    calls.push(a)
    inFlight++
    peak = Math.max(peak, inFlight)
    await new Promise((r) => setTimeout(r, 5))
    inFlight--
    return { entries: [{ kind: 'message', role: 'assistant', text: 'acme ok' }] }
  }
  const tr = tree(12)
  const c = installCanvasConsoles({ run, tree: () => tr, watching: () => true, timers: false, now: () => t })
  assert.equal(await c.pass(), CONSOLE_TIMING.perPass)
  assert.equal(calls.length, 8)
  assert.ok(peak <= 3, `peak ${peak}`)
  for (const a of calls) {
    assert.deepEqual(a.slice(0, 2), ['agent', 'read'])
    assert.equal(a[2], '--id')
    assert.deepEqual(a.slice(4), ['--limit', '60'])
  }
  assert.equal(await c.pass(), 4) // the four never read
  assert.equal(calls.length, 12)
  for (const a of Object.values(tr.agents)) a.updatedAt = 2 // all moved
  t += 24_999
  assert.equal(await c.pass(), 0)
  t += 1
  assert.equal(await c.pass(), 8)
  assert.equal(new Set(calls.map((a) => a[3])).size, 12)
  c.dispose()
})

test('S3: conversationOf gives the masked messages of the last read; prioritize puts a session first', async () => {
  let t = 5_000_000
  const calls: string[][] = []
  const tr = tree(10)
  const c = installCanvasConsoles({
    run: async (a) => { calls.push(a); return { entries: [{ kind: 'message', role: 'assistant', text: 'token=acmeSECRETvalue123 and ops@acme.example' }] } },
    tree: () => tr, watching: () => true, timers: false, now: () => t,
  })
  const last = tr.agents['10'].orcaSessionId as string
  assert.equal(c.conversationOf(last), null)
  c.prioritize(last)
  await c.pass()
  assert.equal(calls[0][3], last)
  const conv = c.conversationOf(last)
  assert.ok(conv)
  assert.equal(conv.at, t)
  assert.equal(conv.messages.length, 1)
  assert.doesNotMatch(JSON.stringify(conv), /acmeSECRETvalue123|ops@acme\.example/)
  // a prioritized session still waits 25 s
  calls.length = 0
  c.prioritize(last)
  t += 1_000
  await c.pass()
  assert.ok(!calls.some((a) => a[3] === last))
  c.dispose()
  assert.equal(c.conversationOf(last), null)
})

test('an agent with no session id is never read, and a failed read keeps the live actions', async () => {
  const calls: string[][] = []
  const tr = tree(2, (i) => (i === 1 ? { orcaSessionId: null } : { tool: 'Bash', toolInput: 'npm test' }))
  const c = installCanvasConsoles({ run: async (a) => { calls.push(a); throw new Error('no transcript') }, tree: () => tr, watching: () => true, timers: false })
  c.observe(tr, 10)
  await c.pass()
  assert.equal(calls.length, 1)
  const logs = c.logs(tr)
  assert.deepEqual(logs['1'], [])
  assert.equal(logs['2'][0].k, 'tool')
  assert.equal(logs['2'][0].d, 'npm test')
  c.dispose()
})

test('the pass pace: 200 ms after a Canvas asks, then 1.5 s while a session is unread, then 15 s', async () => {
  const calls: string[][] = []
  const c = installCanvasConsoles({ run: async (a) => { calls.push(a); return { entries: [] } }, tree: () => tree(10), watching: () => true })
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
  c.wake()
  assert.equal(calls.length, 0, 'nothing at once')
  await wait(400)
  assert.equal(calls.length, CONSOLE_TIMING.perPass, 'the first pass 200 ms after the ask')
  await wait(700)
  assert.equal(calls.length, CONSOLE_TIMING.perPass, 'no second pass before 1.5 s')
  await wait(1_100)
  assert.equal(calls.length, 10, 'the unread rest 1.5 s later')
  await wait(1_600)
  assert.equal(calls.length, 10, 'all read: the next pass waits 15 s')
  c.dispose()
})
