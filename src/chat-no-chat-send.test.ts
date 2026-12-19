import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { assertAllowed } from './sources'
import { createDrawerController, type DrawerState } from './canvas/drawer-controller'
import { drawerActions, type ChatCard } from './chat'
import { removeTempDirs } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

// The user's ruling (2026-12-18): until the chat form of agent send is measured in Orca, only terminals get the
// drawer's Send; a chat's drawer (a bot's chat card included) is read only.

main.setAntigravityForTests({ open: null })

const calls: string[][] = []
main.setCliRunnerForTests(async (args) => {
  calls.push(args)
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [
    agent({ paneKey: 'structured-agent-session-s1:x', address: 'orca_session_id:s1', orcaSessionId: 's1', taskTitle: 'Acme chat' }),
  ] })] }
  if (key === 'terminal list') return { terminals: [] as ReturnType<typeof terminal>[] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'agent send' || key === 'terminal send') return { accepted: true }
  throw new Error(`unexpected ${key}`)
})
afterEach(async () => { calls.length = 0; await removeTempDirs() })

function host() {
  return mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: '', refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } })
}

test('G14 ruling: the allow list refuses agent send in every form', () => {
  for (const args of [
    ['agent', 'send', '--id', 'orca_session_id:00000000-0000-4000-8000-000000000000', '--text', 'Hello acme'],
    ['agent', 'send', '--id', 's1', '--text', 'Hello acme'],
  ]) assert.throws(() => assertAllowed(args), /not allowed/)
})

test('G14 ruling: a send to a chat runs no agent send and says replying in a chat is not available yet', async () => {
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  calls.length = 0
  const r = (await w.request('graph.chat.send', { id: 'structured-agent-session-s1:x', text: 'Hello acme chat', shown: 'orca_session_id:s1', shownSession: 's1' })) as { ok: boolean; message?: string }
  assert.equal(r.ok, false)
  assert.match(r.message ?? '', /chat is not available yet/)
  assert.deepEqual(calls.filter((a) => a[0] === 'agent' && a[1] === 'send'), [])
  assert.deepEqual(calls, [])
  await w.deactivate()
})

const chat: ChatCard = { id: 'structured-agent-session-s1:x', name: 'Acme chat', engine: 'claude', state: 'done', project: 'acme-portal', branch: 'main', kind: 'chat', handle: 'orca_session_id:s1', session: 's1' }

test('G14 ruling: a chat drawer, a bot chat card included, is read only with one short line', async () => {
  assert.deepEqual(drawerActions(chat), { send: false, openInOrca: false })
  assert.deepEqual(drawerActions({ ...chat, bot: true }), { send: false, openInOrca: false })
  const requests: string[] = []
  let last: DrawerState | null = null
  const c = createDrawerController({
    request: async (name) => { requests.push(name); return name === 'graph.chat.read' ? { ok: true, at: 1, messages: [] } : { ok: true } },
    render: (s) => { last = s },
  })
  c.open({ ...chat, bot: true })
  assert.equal((last as DrawerState | null)?.error, 'Replying in a chat is not available yet.')
  c.input('Hello acme chat')
  c.send()
  await new Promise((r) => setTimeout(r, 0))
  assert.ok(!requests.includes('graph.chat.send'))
})
