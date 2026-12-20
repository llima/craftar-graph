import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MANY, NAMED_RULE, ONE, RULE, screenOf, TYPED } from '../test-support/fixtures/question'
import { worktree } from '../test-support/fixtures/acme'
import { answerQuestion, IDLE_MS, keyOf } from './answer'
import { readForm } from './question'
import { assertAllowed } from './sources'
import type { RawAgent } from './types'

const ESC = '\u001b'
const T = { id: 'tA:l', handle: 'term_a', session: 'sa' }
const KEY = keyOf(readForm(screenOf(ONE.rows), ONE.agent)!, ONE.agent)
const GREEN = [{ picks: [1], text: '' }]
const IDLE: RawAgent = { ...ONE.agent, programStatus: { state: 'idle', observedAt: 2000 } }
const PERMISSION: RawAgent = { ...ONE.agent, toolName: 'Bash', toolInput: 'touch acme.txt', programStatus: { state: 'blocked', kind: 'permission', message: 'approve Bash: touch acme.txt', observedAt: 2000 } }
const PROMPT = ['❯', RULE, '  manual mode on']

type World = { start?: number; slowLook?: number; agent?: RawAgent | null; after?: (look: number) => RawAgent | null; screen?: unknown; prompt?: unknown; fail?: (args: string[]) => unknown }
/** A terminal that asks until its Esc; records what reached it. Every command goes through the real allow list. */
async function answer(world: World = {}, key: unknown = KEY, given: unknown = GREEN) {
  const calls: string[] = [], sent: string[][] = []
  let closed = false, looks = 0, now = world.start ?? 0
  const run = async (args: string[]): Promise<unknown> => {
    assertAllowed(args)
    const isEsc = args[1] === 'send' && args[5] === ESC
    calls.push(isEsc ? 'esc' : `${args[0]} ${args[1]}`)
    if (args[1] === 'send') sent.push(args)
    const error = world.fail?.(args)
    if (error) throw error
    if (isEsc) closed = true
    if (args[0] === 'worktree') {
      if (closed) now += world.slowLook ?? 0
      const a = closed ? (world.after ?? (() => IDLE))(looks++) : world.agent === undefined ? ONE.agent : world.agent
      return { worktrees: [worktree({ agents: a ? [a] : [] })] }
    }
    if (args[1] === 'read') return { terminal: closed ? world.prompt ?? screenOf(PROMPT) : world.screen === undefined ? screenOf(ONE.rows) : world.screen }
    return { accepted: true }
  }
  const outcome = await answerQuestion(run, T, key, given, { now: () => now, wait: async (ms) => { now += ms } })
  return { outcome, calls, sent, waited: now - (world.start ?? 0) }
}

test('an answer is one look, the screen, one Esc, the prompt seen empty, and one message', async () => {
  const { outcome, calls, sent } = await answer()
  assert.deepEqual(outcome, { ok: true })
  assert.deepEqual(calls, ['worktree ps', 'terminal read', 'esc', 'worktree ps', 'terminal read', 'terminal send'])
  assert.deepEqual(sent[0], ['terminal', 'send', '--terminal', 'term_a', '--text', ESC])
  assert.equal(sent[1].at(-1), '--enter')
  assert.match(sent[1][5], /Question: Which acme colour should the shop use\?\nMy answer: Green \(Recommended\)\n/)
})

test('a session with a name: the rule with its name under the form and under the prompt changes nothing', async () => {
  const { outcome, calls, sent } = await answer({ screen: screenOf([...ONE.rows, NAMED_RULE]), prompt: screenOf(['❯', RULE, NAMED_RULE]) })
  assert.deepEqual(outcome, { ok: true })
  assert.deepEqual(calls, ['worktree ps', 'terminal read', 'esc', 'worktree ps', 'terminal read', 'terminal send'])
  assert.match(sent[1][5], /My answer: Green \(Recommended\)\n/)
})

test('a session with a name and another line under its rule: no form, so not even the Esc', async () => {
  const { outcome, calls } = await answer({ screen: screenOf([...ONE.rows, NAMED_RULE, '  acme']) })
  assert.deepEqual(outcome, { ok: false, why: 'cg.ask.unread' })
  assert.ok(!calls.includes('esc'))
})

test('whatever else stands in the terminal gets nothing, not even the Esc', async () => {
  const other = { ...ONE.agent, stateStartedAt: 5000 }
  const cases: [string, World, unknown, unknown, string][] = [
    ['the agent left', { agent: null }, KEY, GREEN, 'cg.chat.agentGone'],
    ['its terminal closed', { agent: { ...ONE.agent, hasLivePty: false } }, KEY, GREEN, 'cg.chat.agentGone'],
    ['another session', { agent: { ...ONE.agent, orcaSessionId: 'sb' } }, KEY, GREEN, 'cg.chat.agentGone'],
    ['another terminal', { agent: { ...ONE.agent, address: 'term_b' } }, KEY, GREEN, 'cg.chat.agentGone'],
    ['another engine', { agent: { ...ONE.agent, agentType: 'codex' } }, KEY, GREEN, 'cg.chat.agentGone'],
    ['a permission request', { agent: PERMISSION }, KEY, GREEN, 'cg.ask.permission'],
    ['no question any more', { agent: IDLE }, KEY, GREEN, 'cg.ask.none'],
    ['the agent works', { agent: { ...ONE.agent, state: 'working', programStatus: { state: 'working' } } }, KEY, GREEN, 'cg.ask.none'],
    ['another question', { agent: MANY.agent, screen: screenOf(MANY.rows) }, KEY, GREEN, 'cg.ask.changed'],
    ['the same question asked again', { agent: other }, KEY, GREEN, 'cg.ask.changed'],
    ['a screen already past it', { screen: screenOf(PROMPT) }, KEY, GREEN, 'cg.ask.unread'],
    ['a screen that cannot be read', { fail: (a) => a[1] === 'read' && new Error('acme') }, KEY, GREEN, 'cg.ask.unread'],
    ['worktree ps fails', { fail: (a) => a[1] === 'ps' && new Error('acme') }, KEY, GREEN, 'cg.chat.checkFailed'],
    ['text typed there', { screen: screenOf(TYPED.rows) }, KEY, GREEN, 'cg.ask.typed'],
    ['no key', {}, null, GREEN, 'cg.ask.changed'],
    ['no answer', {}, KEY, [{ picks: [], text: '  ' }], 'cg.ask.incomplete'],
    ['an option that is not there', {}, KEY, [{ picks: [9], text: '' }], 'cg.ask.incomplete'],
    ['an answer too long', {}, KEY, [{ picks: [], text: 'a'.repeat(4000) }], 'cg.chat.tooLong'],
    ['control characters', {}, KEY, [{ picks: [], text: `a${ESC}[C` }], 'cg.chat.control'],
  ]
  for (const [what, world, key, given, why] of cases) {
    const { outcome, sent } = await answer(world, key, given)
    assert.deepEqual(outcome, { ok: false, why }, what)
    assert.deepEqual(sent, [], what)
  }
})

test('after the Esc the message waits for the prompt, and only for this question\'s', async () => {
  const late = await answer({ after: (n) => (n < 4 ? ONE.agent : IDLE) })
  assert.deepEqual(late.outcome, { ok: true })
  assert.equal(late.sent.length, 2)
  const never: [string, World, string][] = [
    ['it works on', { after: () => ({ ...ONE.agent, state: 'working', programStatus: { state: 'working' } }) }, 'cg.ask.notIdle'],
    ['a permission request came', { after: () => PERMISSION }, 'cg.ask.notIdle'],
    ['idle after something else', { after: () => ({ ...IDLE, toolName: 'Bash', toolInput: 'touch acme.txt' }) }, 'cg.ask.notIdle'],
    ['idle after another question', { after: () => ({ ...IDLE, toolInput: 'Which acme door?' }) }, 'cg.ask.notIdle'],
    ['idle with no tool, from before the Esc', { start: 5000, after: () => ({ ...IDLE, toolName: undefined, toolInput: undefined }) }, 'cg.ask.notIdle'],
    ['idle with no tool, and no time', { after: () => ({ ...IDLE, toolName: undefined, toolInput: undefined, stateStartedAt: undefined }) }, 'cg.ask.notIdle'],
    ['text at the prompt that Orca does not name', { prompt: screenOf(['❯ an older acme message', RULE, '❯ teal', RULE]) }, 'cg.ask.draft'],
    ['no prompt on screen', { prompt: screenOf([RULE]) }, 'cg.ask.notIdle'],
    ['text left at the prompt', { prompt: screenOf(PROMPT, { draft: 'teal' }) }, 'cg.ask.draft'],
    ['the question still on screen', { prompt: screenOf(ONE.rows) }, 'cg.ask.notIdle'],
    ['no screen to check', { prompt: screenOf(PROMPT, { source: 'stream' }) }, 'cg.ask.notIdle'],
  ]
  for (const [what, world, why] of never) {
    const { outcome, calls, waited } = await answer(world)
    assert.deepEqual(outcome, { ok: false, why, closed: true }, what)
    assert.deepEqual(calls.filter((c) => c === 'esc' || c === 'terminal send'), ['esc'], what)
    assert.ok(what === 'a permission request came' ? waited === 0 : waited <= IDLE_MS + 200, what)
  }
})

test('a question drawn at another width is the same question', () => {
  const form = readForm(screenOf(ONE.rows), ONE.agent)!
  const wrapped = { ...form, questions: form.questions.map((q) => ({ ...q, options: q.options.map((o) => ({ ...o, description: o.description.replace(' ', '  ') })) })) }
  assert.equal(keyOf(wrapped, ONE.agent), KEY)
  assert.notEqual(keyOf({ ...form, questions: form.questions.map((q) => ({ ...q, options: q.options.slice(1) })) }, ONE.agent), KEY)
})

// Measured: a question open some minutes comes back idle after its Esc with no tool named, its state started at the Esc
test('a question open long comes back idle with no tool named: that is still its own prompt', async () => {
  const esc = 9000
  const long = await answer({ start: esc, after: () => ({ ...IDLE, toolName: undefined, toolInput: undefined, stateStartedAt: esc + 40 }) })
  assert.deepEqual([long.outcome, long.sent.length], [{ ok: true }, 2])
  const at = await answer({ start: esc, after: () => ({ ...IDLE, toolName: undefined, toolInput: undefined, stateStartedAt: esc }) })
  assert.deepEqual(at.outcome, { ok: true }, 'started at the Esc itself')
  const bare = { ...IDLE, toolName: undefined, toolInput: undefined }
  const never: [string, World][] = [
    ['it worked on something first', { start: esc, after: (n) => (n < 2 ? { ...ONE.agent, toolName: undefined, toolInput: undefined, state: 'working', programStatus: { state: 'working' }, stateStartedAt: esc + 10 } : { ...bare, stateStartedAt: esc + 300 }) }],
    ['its idle began well after the Esc', { start: esc, after: () => ({ ...bare, stateStartedAt: esc + 3000 }) }],
  ]
  for (const [what, world] of never) assert.deepEqual((await answer(world)).outcome, { ok: false, why: 'cg.ask.notIdle', closed: true }, what)
})

test('a prompt seen after the five seconds gets no message', async () => {
  const slow = await answer({ slowLook: 9000 })
  assert.deepEqual([slow.outcome, slow.sent.length], [{ ok: false, why: 'cg.ask.notIdle', closed: true }, 1])
})

test('a question not seen to close is not called closed', async () => {
  const cases: [string, World][] = [['still open', { after: () => ONE.agent }], ['the agent is not seen', { after: () => null }]]
  for (const [what, world] of cases) {
    const { outcome, sent } = await answer(world)
    assert.deepEqual([outcome, sent.length], [{ ok: false, why: 'cg.ask.stillOpen' }, 1], what)
  }
  const again = await answer({ after: () => ({ ...ONE.agent, stateStartedAt: 5000 }) })
  assert.deepEqual(again.outcome, { ok: false, why: 'cg.ask.notIdle', closed: true }, 'asked again: this one did close')
})

test('nothing is sent twice: not the Esc, not a refused message, not an unconfirmed one', async () => {
  const esc = await answer({ fail: (a) => a[5] === ESC && new Error('acme') })
  assert.deepEqual([esc.outcome, esc.sent.length], [{ ok: false, why: 'cg.ask.escLost' }, 1])
  const isMessage = (a: string[]) => a.at(-1) === '--enter'
  const refused = await answer({ fail: (a) => isMessage(a) && Object.assign(new Error('acme'), { code: 'agent_prompt_blocked' }) })
  assert.deepEqual([refused.outcome, refused.sent.length], [{ ok: false, why: 'cg.ask.refused', closed: true, unconfirmed: true }, 2])
  const lost = await answer({ fail: (a) => isMessage(a) && new Error('acme') })
  assert.deepEqual([lost.outcome, lost.sent.length], [{ ok: false, why: 'cg.ask.notConfirmed', closed: true, unconfirmed: true }, 2])
})

test('the writes are two and no more: a message with Enter, and the one Esc; the one screen read is of one terminal', () => {
  const key = (...text: string[]) => ['terminal', 'send', '--terminal', 'term_a', '--text', ...text]
  for (const ok of [key(ESC), key('hi', '--enter'), ['terminal', 'read', '--terminal', 'term_a', '--screen']]) assert.doesNotThrow(() => assertAllowed(ok))
  for (const bad of [
    key('1'), key('\r'), key(`${ESC}[C`), key(ESC + ESC), key(' '), key(''), key(ESC, '--enter'), key(ESC, '--interrupt'), key(),
    ['terminal', 'send', '--terminal', 'term_a', '--enter'], ['terminal', 'send', '--text', ESC, '--terminal', 'term_a'], ['terminal', 'send', '--terminal', 'acme', '--text', ESC],
    ['terminal', 'read', '--terminal', 'term_a'], ['terminal', 'read', '--screen'], ['terminal', 'read', '--terminal', 'term_a', '--screen', '--limit', '9'],
    ['terminal', 'read', '--terminal', 'term_a', '--cursor', '1'], ['terminal', 'read', '--terminal', 'acme', '--screen'], ['terminal', 'close', '--terminal', 'term_a'],
  ]) assert.throws(() => assertAllowed(bad), /not allowed/, JSON.stringify(bad))
})
