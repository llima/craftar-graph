import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { removeTempDirs } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })

const calls: string[][] = []
let failSend: Error | null = null
let hold: Promise<void> | null = null
main.setCliRunnerForTests(async (args) => {
  calls.push(args)
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [
    agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme' }),
    agent({ paneKey: 'tU:l', address: 'term_u', taskTitle: 'Plain acme shell', agentType: 'unknown' }),
    agent({ paneKey: 'structured-agent-session-s1:x', address: 'orca_session_id:s1', orcaSessionId: 's1', taskTitle: 'Acme chat' }),
  ] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l'), terminal('term_u', 'tU', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'terminal switch') return {}
  if (key === 'agent send' || key === 'terminal send') {
    if (hold) await hold
    if (failSend) throw failSend
    return { accepted: true }
  }
  throw new Error(`unexpected ${key}`)
})
afterEach(async () => { calls.length = 0; failSend = null; hold = null; await removeTempDirs() })

function host() {
  return mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: '', refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } })
}
const sends = () => calls.filter((a) => a[1] === 'send')
const TEXT = 'Keep the acme route one more release'

async function ready() {
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  calls.length = 0
  return w
}

test('criterion 23: a terminal agent gets terminal send with --enter, once, and nothing is stored', async () => {
  const w = await ready()
  const before = JSON.stringify(w.host.data().storage)
  const r = (await w.request('graph.chat.send', { id: 'tA:l', text: TEXT, shown: 'term_a', shownSession: null })) as { ok: boolean }
  assert.equal(r.ok, true)
  // worktree ps is read again just before a terminal send (G14: the agent must still be there)
  assert.deepEqual(calls, [['worktree', 'ps', '--limit', '500'], ['terminal', 'send', '--terminal', 'term_a', '--text', TEXT, '--enter']])
  assert.equal(JSON.stringify(w.host.data().storage), before)
  assert.ok(!JSON.stringify(w.host.data().storage).includes(TEXT))
  assert.ok(!JSON.stringify(w.host.calls).includes(TEXT), 'the text is in no host call (log, storage, post)')
  assert.ok(!JSON.stringify(w.posts).includes(TEXT))
  await w.deactivate()
})

test('criterion 23: a chat gets agent send with its own session, once', async () => {
  const w = await ready()
  const r = (await w.request('graph.chat.send', { id: 'structured-agent-session-s1:x', text: 'Hello acme chat', shown: 'orca_session_id:s1', shownSession: 's1' })) as { ok: boolean }
  assert.equal(r.ok, true)
  assert.deepEqual(calls, [['agent', 'send', '--id', 'orca_session_id:s1', '--text', 'Hello acme chat']])
  await w.deactivate()
})

test('criterion 23: no send on a refresh, a snapshot or an open', async () => {
  const w = await ready()
  await w.request('graph.snapshot', { fresh: true })
  await w.request('graph.snapshot', {})
  await w.request('graph.open', { id: 'tA:l' })
  assert.deepEqual(sends(), [])
  await w.deactivate()
})

test('criterion 23: the session comes from the tree, never from the input', async () => {
  const w = await ready()
  await w.request('graph.chat.send', { id: 'tA:l', text: TEXT, shown: 'term_a', shownSession: null, handle: 'term_u', session: 'orca_session_id:zz', terminal: 'term_zz' })
  assert.deepEqual(sends(), [['terminal', 'send', '--terminal', 'term_a', '--text', TEXT, '--enter']])
  await w.deactivate()
})

test('criterion 23: an unknown id, a project id or bad input sends nothing', async () => {
  const w = await ready()
  for (const input of [{ id: 'tZ:l', text: TEXT }, { id: 'project:acme-portal', text: TEXT }, { text: TEXT }, 'tA:l', null]) {
    const r = (await w.request('graph.chat.send', input as never)) as { ok: boolean }
    assert.equal(r.ok, false, JSON.stringify(input))
  }
  assert.deepEqual(sends(), [])
  await w.deactivate()
})

test('criterion 23: a refused text sends nothing and says why', async () => {
  const w = await ready()
  const cases: [unknown, string][] = [
    ['', 'Type a message first.'],
    ['   ', 'Type a message first.'],
    ['a'.repeat(4001), 'The message is longer than 4000 characters.'],
    ['clear \u001b[2J', 'The message holds control characters. Remove them and send again.'],
    ['--now', 'A message cannot start with "-": Orca would read it as an option.'],
    [42, 'Type a message first.'],
  ]
  for (const [text, message] of cases) {
    const r = (await w.request('graph.chat.send', { id: 'tA:l', text, shown: 'term_a', shownSession: null } as never)) as { ok: boolean; message?: string }
    assert.equal(r.ok, false)
    assert.equal(r.message, message)
  }
  assert.deepEqual(sends(), [])
  await w.deactivate()
})

test('G14: a terminal Orca does not see as a running agent gets no send', async () => {
  const w = await ready()
  const r = (await w.request('graph.chat.send', { id: 'tU:l', text: TEXT, shown: 'term_u', shownSession: null })) as { ok: boolean; message?: string }
  assert.equal(r.ok, false)
  assert.equal(r.message, 'Orca does not see a running agent in this terminal. Use Open in Orca.')
  assert.deepEqual(sends(), [])
  await w.deactivate()
})

test('G14: a failed send is not retried and its error never comes back with the text', async () => {
  const w = await ready()
  failSend = new Error(`agent_unknown: could not deliver "${TEXT}"`)
  const r = (await w.request('graph.chat.send', { id: 'tA:l', text: TEXT, shown: 'term_a', shownSession: null })) as { ok: boolean; message?: string }
  assert.equal(r.ok, false)
  assert.equal(r.message, 'Not confirmed. Check the session in Orca before sending again.')
  assert.equal(sends().length, 1)
  assert.ok(!JSON.stringify(w.host.calls).includes(TEXT))
  await w.deactivate()
})

test('G14: one send in flight per session', async () => {
  const w = await ready()
  let release!: () => void
  hold = new Promise<void>((r) => { release = r })
  const first = w.request('graph.chat.send', { id: 'tA:l', text: TEXT, shown: 'term_a', shownSession: null })
  await new Promise((r) => setTimeout(r, 20))
  const second = (await w.request('graph.chat.send', { id: 'tA:l', text: TEXT, shown: 'term_a', shownSession: null })) as { ok: boolean; message?: string }
  assert.equal(second.ok, false)
  assert.equal(second.message, 'A message to this session is still being sent.')
  release()
  assert.equal(((await first) as { ok: boolean }).ok, true)
  assert.equal(sends().length, 1)
  hold = null
  const third = (await w.request('graph.chat.send', { id: 'tA:l', text: TEXT, shown: 'term_a', shownSession: null })) as { ok: boolean }
  assert.equal(third.ok, true, 'the lock is released')
  assert.equal(sends().length, 2)
  await w.deactivate()
})
