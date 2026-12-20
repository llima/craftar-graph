import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { removeTempDirs } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'
import type { Conversation } from './chat'

main.setAntigravityForTests({ open: null })

const calls: string[][] = []
main.setCliRunnerForTests(async (args) => {
  calls.push(args)
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [
    agent({ paneKey: 'tA:l', address: 'term_a', orcaSessionId: 'sa', taskTitle: 'Build acme' }),
    agent({ paneKey: 'tN:l', address: 'term_n', orcaSessionId: null, taskTitle: 'No session acme' }),
  ] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l'), terminal('term_n', 'tN', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  throw new Error(`unexpected ${key}`)
})
const prioritized: string[] = []
const store: Record<string, Conversation> = {
  sa: { at: 1_766_000_000_000, messages: [
    { role: 'user', text: 'Read the acme brief' },
    { role: 'tool', name: 'Read', text: 'src/acme.ts' },
    { role: 'assistant', text: 'Done. The key was token=abcd1234efgh5678ijkl and mail ops@acme.example' },
  ] },
}
afterEach(async () => { calls.length = 0; prioritized.length = 0; main.setConversationSourceForTests(null); await removeTempDirs() })

function host() {
  return mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: '', refreshSeconds: 20, pricePerMillion: '' } })
}
async function ready() {
  main.setConversationSourceForTests({ conversationOf: (id) => store[id] ?? null, prioritize: (id) => { prioritized.push(id) } })
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  calls.length = 0
  return w
}

test('criterion 22: the drawer reads the conversation from memory, masked, with no CLI call and nothing stored', async () => {
  const w = await ready()
  const before = JSON.stringify({ ...w.host.data().storage, today: undefined })
  const r = (await w.request('graph.chat.read', { id: 'tA:l' })) as { ok: boolean; at: number | null; messages: { role: string; text: string }[] }
  assert.equal(r.ok, true)
  assert.equal(r.at, 1_766_000_000_000)
  assert.deepEqual(r.messages.map((m) => m.role), ['user', 'tool', 'assistant'])
  const all = JSON.stringify(r.messages)
  assert.ok(!all.includes('abcd1234efgh5678ijkl'), 'the token is masked')
  assert.ok(!all.includes('ops@acme.example'), 'the address is masked')
  assert.deepEqual(prioritized, ['sa'])
  assert.deepEqual(calls, [])
  assert.equal(JSON.stringify({ ...w.host.data().storage, today: undefined }), before)
  assert.ok(!JSON.stringify(w.host.calls).includes('Read the acme brief'))
  await w.deactivate()
})

test('criterion 22: no conversation yet, no source, an agent without session, an unknown id', async () => {
  const w = await ready()
  store.sa2 = undefined as never
  main.setConversationSourceForTests({ conversationOf: () => null, prioritize: (id) => { prioritized.push(id) } })
  assert.deepEqual(await w.request('graph.chat.read', { id: 'tA:l' }), { ok: true, at: null, messages: [] })
  main.setConversationSourceForTests(null)
  assert.deepEqual(await w.request('graph.chat.read', { id: 'tA:l' }), { ok: true, at: null, messages: [] })
  assert.equal(((await w.request('graph.chat.read', { id: 'tN:l' })) as { ok: boolean }).ok, false)
  assert.equal(((await w.request('graph.chat.read', { id: 'tZ:l' })) as { ok: boolean }).ok, false)
  assert.equal(((await w.request('graph.chat.read', null as never)) as { ok: boolean }).ok, false)
  assert.deepEqual(calls, [])
  await w.deactivate()
})
