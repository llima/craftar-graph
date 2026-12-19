import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { nonJsonPath } from '../test-support/orca-json'
import { removeTempDirs } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

// Orca parses every answer with z.json() (llima/craftar-graph#6): the drawer's handlers answer plain JSON too,
// on the main paths of each: read and send, accepted, refused and not confirmed.
main.setAntigravityForTests({ open: null })
main.setFaviconGetterForTests(async () => { throw new Error('no network in tests') })

let failSend = false
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [
    agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme' }),
    agent({ paneKey: 'structured-agent-session-s1:x', address: 'orca_session_id:s1', orcaSessionId: 's1', taskTitle: 'Acme chat' }),
  ] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'terminal send') { if (failSend) throw new Error('timeout'); return { accepted: true } }
  return {}
})
afterEach(async () => { failSend = false; main.setConversationSourceForTests(null); await removeTempDirs() })

const SETTINGS = { craftarRuns: false, refreshSeconds: 20, planPath: '', pricePerMillion: '' }

test('G14: the main answers of graph.chat.read, graph.chat.send and graph.open are JSON Orca accepts', async () => {
  const w = await mountWorker(main, { host: mockHost({ settings: SETTINGS }) })
  await w.request('graph.snapshot', { fresh: true })
  const answers: unknown[] = []
  main.setConversationSourceForTests({ prioritize: () => {}, conversationOf: () => ({ at: 5, messages: [{ role: 'user', text: 'hi acme' }, { role: 'tool', text: 'ls', name: 'Bash', state: 'done' }] as never }) })
  answers.push(await w.request('graph.chat.read', { id: 's1-missing' }))
  answers.push(await w.request('graph.chat.read', { id: 'structured-agent-session-s1:x' }))
  answers.push(await w.request('graph.chat.read', { id: 'structured-agent-session-s1:x', session: 'other' }))
  main.setConversationSourceForTests({ prioritize: () => {}, conversationOf: () => null })
  answers.push(await w.request('graph.chat.read', { id: 'structured-agent-session-s1:x' }))
  answers.push(await w.request('graph.chat.send', { id: 'tA:l', text: 'Run the acme tests', shown: 'term_a', shownSession: null }))
  failSend = true
  answers.push(await w.request('graph.chat.send', { id: 'tA:l', text: 'Run the acme tests', shown: 'term_a', shownSession: null }))
  answers.push(await w.request('graph.chat.send', { id: 'structured-agent-session-s1:x', text: 'hi', shown: 'orca_session_id:s1', shownSession: 's1' }))
  answers.push(await w.request('graph.chat.send', { id: 'tA:l', text: '', shown: 'term_a', shownSession: null }))
  answers.push(await w.request('graph.chat.send', { nope: 1 }))
  answers.push(await w.request('graph.open', { id: 'structured-agent-session-s1:x' }))
  for (const [i, a] of answers.entries()) assert.equal(nonJsonPath(a), null, `answer ${i}`)
  await w.deactivate()
})
