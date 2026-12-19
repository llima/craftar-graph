import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { removeTempDirs } from '../test-support/tmp'
import { terminal, worktree } from '../test-support/fixtures/acme'
import { ONE, RULE, screenOf } from '../test-support/fixtures/question'
import type { RawAgent } from './types'

main.setAntigravityForTests({ open: null })
const ESC = '\u001b'
let now: RawAgent = ONE.agent, screen: unknown = screenOf(ONE.rows)
const calls: string[][] = []
main.setCliRunnerForTests(async (args) => {
  calls.push(args)
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [now] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'terminal read') return { terminal: screen }
  if (key === 'terminal send') {
    if (args[5] === ESC) {
      now = { ...now, programStatus: { state: 'idle', observedAt: 2000 } }
      screen = screenOf(['❯', RULE])
    }
    return { accepted: true }
  }
  throw new Error(`unexpected ${key}`)
})
afterEach(async () => { calls.length = 0; now = ONE.agent; screen = screenOf(ONE.rows); await removeTempDirs() })

async function ready() {
  const w = await mountWorker(main, { host: mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: '', refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } }) })
  await w.request('graph.snapshot', { fresh: true })
  calls.length = 0
  return w
}
const AT = { id: 'tA:l', shown: 'term_a', shownSession: 'sa' }
type Read = { form: { key: string; askedAt: number | null; questions: { question: string; options: { label: string }[] }[] } | null }

test('the form comes from the one terminal\'s screen, and the answer goes as an Esc and a message', async () => {
  const w = await ready()
  const { form } = (await w.request('graph.question.read', AT)) as Read
  assert.deepEqual(form?.questions[0].options.map((o) => o.label), ['Red', 'Green (Recommended)', 'Blue'])
  assert.equal(form?.askedAt, ONE.agent.stateStartedAt)
  assert.deepEqual(calls, [['terminal', 'read', '--terminal', 'term_a', '--screen']])
  calls.length = 0
  const answer = { ...AT, key: form!.key, answers: [{ picks: [2], text: '' }] }
  const [first, second] = (await Promise.all([w.request('graph.question.answer', answer), w.request('graph.question.answer', answer)])) as { ok: boolean }[]
  assert.deepEqual([first.ok, second.ok], [true, false], 'one at a time')
  const sends = calls.filter((c) => c[1] === 'send')
  assert.deepEqual(sends.map((c) => c.length), [6, 7])
  assert.match(sends[1][5], /My answer: Blue/)
  await w.deactivate()
})

test('an answer and a typed message never go at the same time', async () => {
  const w = await ready()
  const { form } = (await w.request('graph.question.read', AT)) as Read
  calls.length = 0
  const answer = w.request('graph.question.answer', { ...AT, key: form!.key, answers: [{ picks: [2], text: '' }] })
  const typed = (await w.request('graph.chat.send', { ...AT, text: 'acme' })) as { ok: boolean }
  assert.deepEqual([((await answer) as { ok: boolean }).ok, typed.ok], [true, false])
  assert.equal(calls.filter((c) => c[1] === 'send').length, 2)
  await w.deactivate()
})

test('a drawer opened on something else reads no screen and sends nothing', async () => {
  const w = await ready()
  for (const at of [null, { id: '' }, { ...AT, id: 'tZ:l' }, { ...AT, shown: 'term_z' }, { ...AT, shownSession: 'sz' }, { id: 'tA:l' }]) {
    assert.equal(((await w.request('graph.question.read', at)) as Read).form, null)
    assert.equal(((await w.request('graph.question.answer', at && { ...at, key: 'k', answers: [] })) as { ok: boolean }).ok, false)
  }
  assert.deepEqual(calls, [])
  await w.deactivate()
})

test('no question, another engine: no screen is read', async () => {
  for (const a of [{ ...ONE.agent, programStatus: null }, { ...ONE.agent, agentType: 'codex' }]) {
    now = a
    const w = await ready()
    assert.equal(((await w.request('graph.question.read', AT)) as Read).form, null)
    assert.deepEqual(calls, [])
    await w.deactivate()
  }
})

test('secrets in a question are masked on their way to the page', async () => {
  const mail = (s: string) => s.replace('Red', 'ops@acme.example')
  now = { ...ONE.agent, programStatus: { ...ONE.agent.programStatus, message: mail(ONE.agent.programStatus!.message!) } }
  screen = screenOf(ONE.rows.map(mail))
  const w = await ready()
  const { form } = (await w.request('graph.question.read', AT)) as Read
  assert.equal(form?.questions[0].options.length, 3)
  assert.ok(!JSON.stringify(form).includes('ops@acme.example'))
  await w.deactivate()
})
