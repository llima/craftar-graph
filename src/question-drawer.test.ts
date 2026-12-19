import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ChatCard } from './chat'
import { createDrawer, type DrawerCard } from './canvas/drawer'
import { createDrawerController, type DrawerState } from './canvas/drawer-controller'
import { answerText, type Asked } from './question'

const tick = () => new Promise((r) => setTimeout(r, 0))
const COLOUR: Asked = { header: 'Colour', question: 'Which acme colour?', multi: false, options: [{ label: 'Red', description: 'Bold' }, { label: 'Green', description: '' }] }
const SIZES: Asked = { header: 'Sizes', question: 'Which acme sizes?', multi: true, options: [{ label: 'Small', description: '' }, { label: 'Large', description: '' }] }
const card = (over: Partial<ChatCard> = {}): ChatCard => ({ id: 'tA:l', name: 'acme', engine: 'claude', state: 'waiting', project: 'acme-shop', branch: 'main', kind: 'terminal', handle: 'term_a', session: 's1', asks: 'Which acme colour? (Red · Green)', ...over })
type Form = { key: string; questions: Asked[] } | null

async function drawer(form: Form | (() => Form), answer: () => unknown = () => ({ ok: true }), shown = card()) {
  const asked: [string, unknown][] = []
  let state: DrawerState | null = null
  const c = createDrawerController({
    request: async (name, input) => {
      asked.push([name, input])
      if (name === 'graph.chat.read') return { ok: true, at: 1, messages: [] }
      if (name === 'graph.question.read') return { ok: true, form: typeof form === 'function' ? form() : form }
      return answer()
    },
    render: (s) => { state = s },
  })
  c.open(shown)
  await tick()
  return { c, state: () => state!, of: (name: string) => asked.filter(([n]) => n === name).map(([, i]) => i) }
}
const ONE = { key: 'k1', questions: [COLOUR] }

test('choosing sends nothing; one Send answer sends the choice, once', async () => {
  const d = await drawer(ONE)
  d.c.sendAnswer()
  assert.equal(d.of('graph.question.answer').length, 0, 'nothing chosen')
  d.c.pick(0, 0)
  d.c.pick(0, 1)
  d.c.write(0, 'pale')
  await tick()
  assert.deepEqual(d.state().question?.answers, [{ picks: [1], text: 'pale' }], 'one choice replaces the other')
  assert.equal(d.of('graph.question.answer').length + d.of('graph.chat.send').length, 0)
  d.c.sendAnswer()
  d.c.sendAnswer()
  await tick()
  assert.deepEqual(d.of('graph.question.answer'), [{ id: 'tA:l', shown: 'term_a', shownSession: 's1', key: 'k1', answers: [{ picks: [1], text: 'pale' }] }])
  assert.equal(d.state().question, null)
  assert.equal(d.state().sent.length, 1)
  // The snapshot still names the question until the next read: its form does not come back
  d.c.sync(card())
  await tick()
  assert.equal(d.state().question, null)
  assert.equal(d.state().closedHere, true)
  assert.deepEqual([d.state().text, d.state().error], ['', null])
})

test('several choices add up, and every question needs an answer', async () => {
  const d = await drawer({ key: 'k', questions: [SIZES, { ...COLOUR, options: [] }] })
  d.c.pick(0, 0)
  d.c.pick(0, 1)
  d.c.pick(0, 0)
  assert.deepEqual(d.state().question?.answers[0].picks, [1])
  d.c.sendAnswer()
  assert.equal(d.of('graph.question.answer').length, 0)
  d.c.write(1, 'Red')
  d.c.sendAnswer()
  assert.equal(d.of('graph.question.answer').length, 1)
})

test('an answer that did not go keeps the form while the question is open', async () => {
  const d = await drawer(ONE, () => ({ ok: false, message: 'Nothing was sent.' }))
  d.c.pick(0, 1)
  d.c.sendAnswer()
  await tick()
  assert.deepEqual([d.state().error, d.state().question?.answers[0].picks, d.state().text], ['Nothing was sent.', [1], ''])
})

test('once the question is closed, an answer that did not go waits in the reply box, held when it may have arrived', async () => {
  const want = answerText([COLOUR], [{ picks: [1], text: '' }])
  const d = await drawer(ONE, () => ({ ok: false, message: 'Closed.', closed: true }))
  d.c.input('my draft')
  d.c.pick(0, 1)
  d.c.sendAnswer()
  await tick()
  assert.deepEqual([d.state().question, d.state().text, d.state().error, d.state().unconfirmed ?? false], [null, `${want}\n\nmy draft`, 'Closed.', false])
  for (const reply of [() => ({ ok: false, message: 'Maybe.', closed: true, unconfirmed: true }), () => { throw new Error('gone') }]) {
    const u = await drawer(ONE, reply)
    u.c.pick(0, 1)
    u.c.sendAnswer()
    await tick()
    assert.deepEqual([u.state().text, u.state().unconfirmed], [want, true])
    u.c.send()
    await tick()
    assert.equal(u.of('graph.chat.send').length, 0, 'only Send again sends it')
  }
})

test('a question answered elsewhere takes its form away, and what was chosen stays readable', async () => {
  const d = await drawer(ONE)
  d.c.pick(0, 1)
  d.c.sync(card({ asks: undefined, state: 'working' }))
  assert.equal(d.state().question, null)
  assert.match(d.state().text, /My answer: Green/)
  assert.match(d.state().error ?? '', /no longer open. Nothing was sent/)
  const untouched = await drawer(ONE)
  untouched.c.sync(card({ asks: undefined, state: 'working' }))
  assert.deepEqual([untouched.state().text, untouched.state().error], ['', null])
})

test('another question brings another form; a screen caught half drawn changes nothing', async () => {
  let form: Form = ONE
  const d = await drawer(() => form)
  d.c.pick(0, 1)
  form = null
  d.c.sync(card())
  await tick()
  assert.deepEqual(d.state().question?.answers[0].picks, [1])
  form = { key: 'k2', questions: [SIZES] }
  d.c.sync(card())
  await tick()
  assert.deepEqual([d.state().question?.key, d.state().question?.answers[0].picks], ['k2', []])
  assert.match(d.state().text, /My answer: Green/)
})

test('no form: another engine, a chat, a moved session and a screen not understood show the text only', async () => {
  for (const other of [card({ engine: 'codex' }), card({ kind: 'chat', handle: 'orca_session_id:s1' })]) {
    const d = await drawer(ONE, undefined, other)
    assert.deepEqual([d.of('graph.question.read').length, d.state().question ?? null, d.state().noForm], [0, null, true])
  }
  const unread = await drawer(null)
  assert.deepEqual([unread.state().question ?? null, unread.state().noForm], [null, true])
  const moved = await drawer(ONE)
  moved.c.sync(card({ session: 's2' }))
  moved.c.sendAnswer()
  assert.deepEqual([moved.state().question, moved.of('graph.question.answer').length], [null, 0])
  const quiet = await drawer(ONE, undefined, card({ asks: undefined }))
  assert.equal(quiet.of('graph.question.read').length, 0, 'no question, no screen read')
})

class El {
  className = ''; style: Record<string, string> = {}; value = ''; type = ''; name = ''; checked = false; disabled = false; placeholder = ''
  scrollHeight = 0; scrollTop = 0; clientHeight = 0; kids: El[] = []; text = ''
  on: Record<string, (e: unknown) => void> = {}
  classList = { add: () => {}, remove: () => {} }
  constructor(public tag = '') {}
  get textContent(): string { return this.text + this.kids.map((k) => k.textContent).join('') }
  set textContent(x: string) { this.text = x; this.kids = [] }
  set innerHTML(x: string) { if (this.tag !== 'template') throw new Error(`markup written: ${x}`) }
  appendChild(k: El): El { this.kids.push(k); return k }
  replaceChildren(...k: El[]): void { this.text = ''; this.kids = k }
  addEventListener(name: string, f: (e: unknown) => void): void { this.on[name] = f }
  setAttribute(): void {}
  querySelectorAll(): El[] { return [] }
  get content(): El { return new El() }
  all(test: (e: El) => boolean): El[] { return [...(test(this) ? [this] : []), ...this.kids.flatMap((k) => k.all(test))] }
  one(name: string): El { const [e] = this.all((x) => x.className.split(' ').includes(name)); assert.ok(e, name); return e }
}

test('the drawer draws the form as text, one button sends it, and the reply box steps aside', async () => {
  const g = globalThis as { document?: unknown }, before = g.document
  g.document = { createElement: (tag: string) => new El(tag), createTextNode: (x: string) => { const t = new El(); t.text = x; return t } }
  try {
    const root = new El(), sent: unknown[] = []
    const odd = { ...COLOUR, question: '<img src=x> acme?' }
    let form: Form = { key: 'k1', questions: [odd, { ...SIZES, options: [] }] }
    const d = createDrawer(root as never, async (name, input) => {
      if (name === 'graph.question.read') return { ok: true, form }
      if (name === 'graph.question.answer') { sent.push(input); return { ok: true } }
      return { ok: true, at: 1, messages: [] }
    })
    d.open(card() as DrawerCard)
    await tick()
    const ask = root.one('ask'), button = root.one('sendq')
    assert.match(ask.textContent, /<img src=x> acme\?.*Red.*Bold.*Green/)
    assert.equal(root.one('compose').style.display, 'none')
    const radios = ask.all((e) => e.type === 'radio'), texts = ask.all((e) => e.tag === 'textarea')
    assert.deepEqual([radios.length, texts.length, button.disabled], [2, 2, true])
    radios[1].on.change({})
    texts[1].value = 'Small'
    texts[1].on.input({})
    assert.deepEqual([radios.map((r) => r.checked), button.disabled], [[false, true], false])
    assert.equal(ask.all((e) => e.type === 'radio')[1], radios[1], 'not drawn again: the focus stays')
    assert.equal(sent.length, 0)
    button.on.click({})
    await tick()
    assert.equal(sent.length, 1)
    assert.deepEqual([ask.style.display, root.one('compose').style.display], ['none', ''])
    form = null
    d.open(card() as DrawerCard)
    await tick()
    assert.match(ask.textContent, /Which acme colour\? \(Red · Green\).*only be answered in its terminal. Open in Orca/)
    assert.deepEqual([ask.all((e) => e.type === 'radio' || e.tag === 'textarea').length, button.style.display], [0, 'none'])
  } finally {
    g.document = before
  }
})
