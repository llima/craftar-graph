import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { removeTempDirs } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })

const calls: string[][] = []
main.setCliRunnerForTests(async (args) => {
  calls.push(args)
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [
    agent({ paneKey: 'tA:l', address: 'term_a', orcaSessionId: 'sa', taskTitle: 'Build acme' }),
    agent({ paneKey: 'tE:l', address: 'term_e', taskTitle: 'Empty type acme', agentType: '' }),
    agent({ paneKey: 'tK:l', address: 'term_k', taskTitle: 'Capital type acme', agentType: 'Unknown' }),
    agent({ paneKey: 'structured-agent-session-dot:x', address: 'orca_session_id:s.1', orcaSessionId: 's.1', taskTitle: 'Dotted acme chat' }),
    agent({ paneKey: 'structured-agent-session-s9:x', address: 'orca_session_id:s9', orcaSessionId: 's1', taskTitle: 'Mismatched acme chat' }),
  ] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l'), terminal('term_e', 'tE', 'l'), terminal('term_k', 'tK', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'agent send' || key === 'terminal send') return { accepted: true }
  throw new Error(`unexpected ${key}`)
})
afterEach(async () => { calls.length = 0; main.setConversationSourceForTests(null); await removeTempDirs() })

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

test('G14: a terminal with an empty or differently written unknown type is not a recognized agent', async () => {
  const w = await ready()
  for (const id of ['tE:l', 'tK:l']) {
    const r = (await w.request('graph.chat.send', { id, text: TEXT })) as { ok: boolean; message?: string }
    assert.equal(r.ok, false, id)
    assert.match(r.message ?? '', /Nothing was sent/)
    assert.ok(!/Open in Orca/.test(r.message ?? ''), 'a bot card has no such button')
  }
  assert.deepEqual(sends(), [])
  await w.deactivate()
})

test('G14: a send whose shown session is no longer the card\'s sends nothing; the same one sends to the tree\'s', async () => {
  const w = await ready()
  const moved = (await w.request('graph.chat.send', { id: 'tA:l', text: TEXT, shown: 'term_old', shownSession: 'sa' })) as { ok: boolean; message?: string }
  assert.equal(moved.ok, false)
  assert.ok(!(moved.message ?? '').includes(TEXT))
  assert.deepEqual(sends(), [])
  const same = (await w.request('graph.chat.send', { id: 'tA:l', text: TEXT, shown: 'term_a', shownSession: 'sa' })) as { ok: boolean }
  assert.equal(same.ok, true)
  assert.deepEqual(sends(), [['terminal', 'send', '--terminal', 'term_a', '--text', TEXT, '--enter']])
  await w.deactivate()
})

test('G14: a send that does not name the session the drawer shows sends nothing', async () => {
  const w = await ready()
  const r = (await w.request('graph.chat.send', { id: 'tA:l', text: TEXT })) as { ok: boolean }
  assert.equal(r.ok, false)
  assert.deepEqual(sends(), [])
  await w.deactivate()
})

test('G14 §9: a tool state reaches the drawer masked', async () => {
  main.setConversationSourceForTests({
    conversationOf: () => ({ at: 1, messages: [{ role: 'tool', name: 'Bash', text: '', state: 'failed token=abcd1234efgh5678ijkl for ops@acme.example' }] }),
    prioritize: () => {},
  })
  const w = await ready()
  const r = (await w.request('graph.chat.read', { id: 'tA:l' })) as { ok: boolean; messages: { state?: string }[] }
  assert.equal(r.ok, true)
  assert.ok(r.messages[0].state, 'the state is kept')
  assert.ok(!r.messages[0].state?.includes('abcd1234efgh5678ijkl'), 'the token is masked')
  assert.ok(!r.messages[0].state?.includes('ops@acme.example'), 'the address is masked')
  await w.deactivate()
})

test('G14: a send whose session is not the one the drawer was opened on sends nothing; the same one sends', async () => {
  const w = await ready()
  for (const extra of [{}, { shownSession: 'sold' }, { shownSession: null }] as Record<string, string | null>[]) {
    const r = (await w.request('graph.chat.send', { id: 'tA:l', text: TEXT, shown: 'term_a', ...extra })) as { ok: boolean; message?: string }
    assert.equal(r.ok, false, JSON.stringify(extra))
    assert.match(r.message ?? '', /another session/)
  }
  assert.deepEqual(sends(), [])
  const same = (await w.request('graph.chat.send', { id: 'tA:l', text: TEXT, shown: 'term_a', shownSession: 'sa' })) as { ok: boolean }
  assert.equal(same.ok, true)
  assert.equal(sends().length, 1)
  await w.deactivate()
})

test('G14: a read naming another session than the card\'s now returns nothing of it', async () => {
  main.setConversationSourceForTests({
    conversationOf: () => ({ at: 1, messages: [{ role: 'assistant', text: 'Lines of the new acme session' }] }),
    prioritize: () => {},
  })
  const w = await ready()
  const moved = (await w.request('graph.chat.read', { id: 'tA:l', session: 'sold' })) as { ok: boolean; message?: string }
  assert.equal(moved.ok, false)
  assert.ok(!JSON.stringify(moved).includes('new acme session'))
  const same = (await w.request('graph.chat.read', { id: 'tA:l', session: 'sa' })) as { ok: boolean }
  assert.equal(same.ok, true)
  await w.deactivate()
})

test('G14: a chat whose address does not hold the session the drawer reads sends nothing', async () => {
  const w = await ready()
  const r = (await w.request('graph.chat.send', { id: 'structured-agent-session-s9:x', text: TEXT, shown: 'orca_session_id:s9', shownSession: 's1' })) as { ok: boolean }
  assert.equal(r.ok, false)
  assert.deepEqual(sends(), [])
  await w.deactivate()
})

test('G14: a session the send form does not admit is refused before anything runs, saying nothing was sent', async () => {
  const w = await ready()
  const r = (await w.request('graph.chat.send', { id: 'structured-agent-session-dot:x', text: TEXT, shown: 'orca_session_id:s.1', shownSession: 's.1' })) as { ok: boolean; message?: string }
  assert.equal(r.ok, false)
  assert.match(r.message ?? '', /Nothing was sent/)
  assert.deepEqual(sends(), [])
  await w.deactivate()
})
