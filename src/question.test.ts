import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LONG, MANY, ONE, RULE, screenOf, TWO, TWO_SECOND, TYPED } from '../test-support/fixtures/question'
import { answersFor, answerText, askedText, readForm } from './question'

const read = (x: { rows: string[]; agent: typeof ONE.agent }) => readForm(screenOf(x.rows), x.agent)

test('one question: its text, its options and their descriptions, without the terminal\'s own line', () => {
  const f = read(ONE)
  assert.ok(f)
  assert.equal(f.typed, false)
  assert.equal(f.questions.length, 1)
  const [q] = f.questions
  assert.equal(q.header, 'Colour')
  assert.equal(q.question, 'Which acme colour should the shop use?')
  assert.equal(q.multi, false)
  assert.deepEqual(q.options.map((o) => o.label), ['Red', 'Green (Recommended)', 'Blue'])
  assert.equal(q.options[0].description, 'The acme classic, bold and loud')
})

test('several choices are told by their boxes, ticked in the terminal or not', () => {
  const f = read(MANY)
  assert.equal(f?.questions[0].multi, true)
  assert.deepEqual(f?.questions[0].options.map((o) => [o.label, o.description]), [['Small', 'acme S'], ['Medium', 'acme M'], ['Large', 'acme L']])
  assert.deepEqual(read({ ...MANY, rows: MANY.rows.map((r) => r.replace('1. [ ]', '1. [✔]')) })?.questions, f?.questions)
})

test('two questions in one call: the options of the one on screen, the text of the other', () => {
  const f = read(TWO)
  assert.deepEqual(f?.questions.map((q) => [q.header, q.question, q.options.length]), [['Colour', 'Which acme colour should the shop use?', 3], ['Sizes', 'Which acme sizes should we stock?', 0]])
})

test('with three questions the others go by their names: their texts run together in worktree ps', () => {
  const f = read({ rows: ['  Ask  Colour   Sizes   Door   Submit', ...TWO.rows.slice(1)], agent: { ...TWO.agent, toolInput: `${TWO.agent.toolInput}, Which door, left, or right?` } })
  assert.deepEqual(f?.questions.map((q) => [q.header, q.question]), [['Colour', 'Which acme colour should the shop use?'], ['Sizes', ''], ['Door', '']])
})

test('a question drawn with a bar, and one whose input worktree ps cut', () => {
  assert.equal(read(LONG)?.questions[0].options.length, 4)
  assert.equal(read({ ...LONG, agent: { ...LONG.agent, toolInput: `${LONG.agent.toolInput}, and many more acme words of a third question`.slice(0, 160) } })?.questions[1].question, '')
})

test('wrapped rows are put together along the labels worktree ps gives', () => {
  const rows = ['  Ask · Plan', '  │ Which acme plan should the shop', '  │ follow?', '  ❯ 1. Open early on weekdays and', '       close late', '       Calm, for the', '       acme shop', '    2. Keep', '       As it is', '    3. Type something else', '  enter to select · esc to cancel']
  const agent = { ...ONE.agent, toolInput: 'Which acme plan should the shop follow?', programStatus: { ...ONE.agent.programStatus, message: 'answer: Which acme plan should the shop follow? (Open early on weekdays and close late · Keep)' } }
  assert.deepEqual(read({ rows, agent })?.questions[0].options, [{ label: 'Open early on weekdays and close late', description: 'Calm, for the acme shop' }, { label: 'Keep', description: 'As it is' }])
})

test('an answer typed in the terminal is seen, also on a ticked line', () => {
  assert.equal(read(TYPED)?.typed, true)
  assert.equal(read({ ...MANY, rows: MANY.rows.map((r) => r.replace('4. [ ] Type something else', '4. [✔] acme XL')) })?.typed, true)
  assert.equal(read({ ...TYPED, rows: TYPED.rows.flatMap((r) => (r.includes('4. teal') ? [r, '       and more teal'] : [r])) })?.typed, true)
})

test('a screen that is not understood whole gives no form', () => {
  const swap = (from: string, to: string) => screenOf(ONE.rows.map((r) => r.replace(from, to)))
  const bad: [string, unknown, typeof ONE.agent][] = [
    ['a label drawn over another', swap('1. Red', '1. Green (Recommended)'), ONE.agent],
    ['a label cut', swap('2. Green (Recommended)', '2. Green (Recom'), ONE.agent],
    ['a label missing', screenOf(ONE.rows.filter((r) => !r.includes('2. Green'))), ONE.agent],
    ['rows above the screen', screenOf(ONE.rows.slice(3)), ONE.agent],
    ['no header', screenOf(ONE.rows.slice(1)), ONE.agent],
    ['no last line', screenOf(ONE.rows.slice(0, -1)), ONE.agent],
    ['stray text', swap('    3. Blue', ' ling (hooks 1/2)'), ONE.agent],
    ['another question', swap('colour should', 'color should'), ONE.agent],
    ['the second question in front', screenOf(TWO_SECOND.rows), TWO_SECOND.agent],
    ['the stream, not the screen', screenOf(ONE.rows, { source: 'screen-unavailable' }), ONE.agent],
    ['cut short', screenOf(ONE.rows, { limited: true }), ONE.agent],
    ['older rows gone', screenOf(ONE.rows, { truncated: true }), ONE.agent],
    ['words below it', screenOf([...ONE.rows, '  acme words']), ONE.agent],
    ['a rule below it', screenOf([...ONE.rows, RULE, '❯', RULE]), ONE.agent],
    ['nothing', null, ONE.agent],
    ['another tool', screenOf(ONE.rows), { ...ONE.agent, toolName: 'Bash' }],
    ['another input', screenOf(ONE.rows), { ...ONE.agent, toolInput: 'Which acme door?' }],
    ['more questions than tabs', screenOf(ONE.rows), TWO.agent],
    ['a permission', screenOf(ONE.rows), { ...ONE.agent, programStatus: { ...ONE.agent.programStatus, kind: 'permission' } }],
    ['closed', screenOf(ONE.rows), { ...ONE.agent, programStatus: { state: 'idle', observedAt: 2 } }],
    ['a message cut', screenOf(ONE.rows), { ...ONE.agent, programStatus: { ...ONE.agent.programStatus, message: 'answer: Which acme colour should the shop use? (Red · Gre' } }],
  ]
  for (const [what, screen, a] of bad) assert.equal(readForm(screen, a), null, what)
  // The permission prompt measured on 2026-12-19, its folder left out
  const permission = [' Do you want to proceed?', ' ❯ 1. Yes', '   2. Yes, and always allow access from this project', '   4. No', ' tab to amend · ctrl+x r to report unwanted prompt · esc to cancel']
  assert.equal(readForm(screenOf(permission), ONE.agent), null)
})

test('the question\'s text, only while one is open', () => {
  assert.equal(askedText(ONE.agent), 'Which acme colour should the shop use? (Red · Green (Recommended) · Blue)')
  for (const programStatus of [null, undefined, { state: 'idle' }, { state: 'blocked', kind: 'permission', message: 'approve Bash: acme' }, { state: 'blocked', kind: 'question' }]) assert.equal(askedText({ ...ONE.agent, programStatus }), null)
})

test('answers that do not fit the form are refused', () => {
  const one = read(ONE)!.questions, many = read(MANY)!.questions
  const a = (picks: unknown, text: unknown = '') => [{ picks, text }]
  for (const x of [null, [], {}, a([3]), a([-1]), a([0.5]), a(['0']), a([0, 1]), a(0), a([0], 7), [...a([0]), ...a([0])]]) assert.equal(answersFor(one, x), null, JSON.stringify(x))
  assert.equal(answersFor(many, a([1, 1])), null)
  assert.deepEqual(answersFor(many, a([2, 0], ' acme XL ')), [{ picks: [0, 2], text: 'acme XL' }])
})

test('one message holds each question with its answer, and asks the agent to go on and to ask again', () => {
  const two = read(TWO)!.questions
  const text = answerText(two, [{ picks: [1], text: 'the pale one' }, { picks: [], text: 'Small' }])
  assert.match(text, /Question: Which acme colour should the shop use\?\nMy answer: Green \(Recommended\)\nI add: the pale one\n\nQuestion: Which acme sizes should we stock\?\nMy answer: Small\n/)
  assert.match(text, /go on with this answer/)
  assert.match(text, /AskUserQuestion again/)
  assert.equal(answerText(read(ONE)!.questions, [{ picks: [0], text: '' }], false), 'Question: Which acme colour should the shop use?\nMy answer: Red')
  assert.match(answerText(read(MANY)!.questions, [{ picks: [0, 2], text: '' }]), /My answer: Small; Large\n\n/)
})
