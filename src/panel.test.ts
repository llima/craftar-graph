import assert from 'node:assert/strict'
import { test } from 'node:test'
import { El, withFrame } from '../test-support/frame-dom'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

const tree = (name: string, state = 'working') => buildTree({
  worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: name, state })] })],
  terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [],
})
const settle = () => new Promise((r) => setImmediate(r))
/** A click on an element of the list with these data attributes. */
const clickOn = (dataset: Record<string, string>) => ({ target: { closest: () => ({ dataset }) } })

// Orca only imports the panel's entry. How the page looks, its focus and its widths are checked in a browser.
test('the panel, as Orca loads it: what it asks, what a click does, and what a failed read leaves', async () => {
  const asked: [string, unknown][] = []
  let snapshot: unknown = { tree: tree('Build acme'), at: 1, error: null, today: null }
  let canvas: Promise<unknown> = Promise.resolve({ ok: true })
  const request = async (name: string, input: unknown) => {
    asked.push([name, input])
    if (name === 'graph.canvas.open') return canvas
    if (name !== 'graph.snapshot') return { ok: true }
    if (held) return held()
    if (snapshot instanceof Error) throw snapshot
    return JSON.parse(JSON.stringify(snapshot))
  }
  let held: (() => Promise<unknown>) | null = null
  const last = () => asked.splice(0)
  await withFrame(request, async ({ head, byId, post, animations }) => {
    await import('./panel')
    await settle()
    assert.equal(head.kids.length, 1, 'one style element')
    assert.deepEqual(last(), [['graph.snapshot', { fresh: false, watching: true, opened: true }]], 'it says that it opens')
    post('graph.changed')
    await settle()
    assert.deepEqual(last(), [['graph.snapshot', { fresh: false, watching: true }]], 'and only then')

    const list = byId('list'), say = byId('say'), fault = byId('fault'), open = byId('openCanvas')
    const doc = (globalThis as unknown as { document: { activeElement: El | null; body: El; hasFocus: () => boolean; querySelectorAll(s: string): El[] } }).document
    const tabs = doc.querySelectorAll('[data-tab]'), on = [true, false, false], pressed = ['', '', '']
    tabs.forEach((b, i) => {
      b.classList.toggle = ((_: string, to: boolean) => (on[i] = to)) as never
      b.setAttribute = ((_: string, to: string) => { pressed[i] = to }) as never
    })
    // A browser's list goes back to its top, and loses the focus, when its markup is replaced.
    let html = list.innerHTML, drawn = 0
    doc.hasFocus = () => true
    const focused: string[] = []
    const focusable = (selector: string) => Object.assign(new El(), { focus: () => { focused.push(selector) } })
    Object.defineProperty(list, 'innerHTML', { get: () => html, set: (x: string) => { html = x; drawn++; list.scrollTop = 0; doc.activeElement = doc.body } })
    list.contains = ((e: El) => e.dataset.agent !== undefined) as never
    list.querySelector = ((selector: string) => (html.includes(selector.slice(1, -1)) ? focusable(selector) : null)) as never
    list.scrollTop = 30
    tabs[1].onclick!()
    assert.match(list.innerHTML, /data-agent="tA:l" aria-pressed="false"/)
    assert.deepEqual([on, pressed, list.scrollTop], [[false, true, false], ['false', 'true', 'false'], 0])
    tabs[0].onclick!()
    assert.equal(list.scrollTop, 30, 'each tab keeps its place')
    tabs[1].onclick!()
    list.on.click(clickOn({ agent: 'tA:l' }))
    assert.match(list.innerHTML, /data-agent="tA:l" aria-pressed="true"/)
    assert.deepEqual(last(), [], 'a press on a row only chooses it')
    list.on.click(clickOn({ open: 'tA:l' }))
    assert.deepEqual(last(), [['graph.open', { id: 'tA:l' }]])
    list.on.click(clickOn({ group: 'working' }))
    assert.ok(!list.innerHTML.includes('data-agent'), 'a group closes')
    list.on.click(clickOn({ group: 'working' }))

    list.scrollTop = 70
    const row = () => Object.assign(new El(), { dataset: { agent: 'tA:l' } })
    doc.activeElement = row()
    snapshot = { tree: tree('Paint acme'), at: 2, error: null, today: null }
    byId('readAgain').onclick!()
    await settle()
    assert.deepEqual(last(), [['graph.snapshot', { fresh: true, watching: true }]], 'Read again reads anew')
    assert.match(list.innerHTML, /Paint acme/)
    assert.match(list.innerHTML, /aria-pressed="true"/, 'the chosen row stays')
    assert.equal(list.scrollTop, 70)
    assert.deepEqual(focused.splice(0), ['[data-agent="tA:l"]'], 'the focused row stays focused')

    doc.activeElement = doc.body
    const before = drawn
    post('graph.changed')
    await settle()
    assert.equal(drawn, before, 'the same list is not drawn again')

    animations.push({ animationName: 'cg-spin', startTime: 5 })
    doc.activeElement = row()
    snapshot = { tree: tree('Paint acme', 'done'), at: 3, error: null, today: null }
    post('graph.changed')
    await settle()
    assert.deepEqual(focused.splice(0), ['[data-group="done"]'], 'a row that went into a closed group leaves the focus on it')
    assert.equal(animations[0].startTime, 0, 'the state marks keep turning where they were')

    snapshot = { tree: tree('Paint acme', 'waiting'), at: 4, error: null, today: null }
    post('graph.changed')
    await settle()
    assert.deepEqual([tabs[0].textContent, tabs[0].kids.map((k) => k.textContent)], ['Feed ', ['1']], 'how many wait')

    // Two reads at once: the older answer comes last, and is not drawn.
    const answers: ((x: unknown) => void)[] = []
    held = () => new Promise((r) => { answers.push(r) })
    post('graph.changed')
    post('graph.changed')
    answers[1]({ tree: tree('New acme'), at: 6, error: null, today: null })
    await settle()
    answers[0]({ tree: tree('Old acme'), at: 5, error: null, today: null })
    await settle()
    assert.match(list.innerHTML, /New acme/)
    // A late failure says nothing over a newer answer; a late answer still stands when only the newer read failed.
    answers.length = 0
    const fails: ((e: Error) => void)[] = []
    held = () => new Promise((r, no) => { answers.push(r); fails.push(no) })
    for (let i = 0; i < 4; i++) post('graph.changed')
    answers[1]({ tree: tree('New acme'), at: 7, error: null, today: null })
    await settle()
    fails[0](new Error('Orca CLI not found'))
    await settle()
    assert.equal(fault.hidden, true)
    fails[3](new Error('Orca CLI not found'))
    await settle()
    assert.equal(fault.hidden, false)
    answers[2]({ tree: tree('Late acme'), at: 8, error: null, today: null })
    await settle()
    assert.match(list.innerHTML, /Late acme/)
    assert.equal(fault.hidden, true)
    held = null
    last()

    let answer = (_: unknown) => {}
    canvas = new Promise((r) => { answer = r })
    let refocused = 0
    Object.assign(open, { focus: () => { refocused++ } })
    doc.activeElement = open
    open.onclick!()
    doc.activeElement = doc.body // as a browser does when the focused button is disabled
    open.onclick!()
    assert.equal(open.disabled, true)
    assert.equal(last().length, 1, 'one at a time')
    answer({ ok: false, message: 'Use the + menu' })
    await settle()
    assert.deepEqual([open.disabled, say.hidden, say.textContent], [false, false, 'Use the + menu'])
    assert.equal(refocused, 1, 'the button has its focus back')
    // Moved meanwhile, in the panel or out of it: the focus stays where the person put it.
    canvas = Promise.resolve({ ok: true })
    for (const [to, here] of [[row(), true], [doc.body, false]] as const) {
      doc.activeElement = open
      open.onclick!()
      doc.activeElement = to
      doc.hasFocus = () => here
      await settle()
    }
    assert.equal(refocused, 1)
    open.onclick!()
    await settle()
    assert.equal(say.hidden, true, 'a new try takes the old message down')

    canvas = Promise.resolve({ ok: false, message: 'Use the + menu' })
    open.onclick!()
    snapshot = new Error('Orca CLI not found')
    post('graph.changed')
    await settle()
    assert.match(fault.textContent, /Orca CLI not found/)
    assert.deepEqual([fault.hidden, say.hidden, say.textContent], [false, false, 'Use the + menu'], 'an error does not hide the answer of Open Canvas')
    assert.match(list.innerHTML, /Late acme/, 'a failed read keeps what was read before')
    snapshot = { tree: tree('New acme'), at: 7, error: null, today: null }
    post('graph.changed')
    await settle()
    assert.equal(fault.hidden, true, 'a good read takes the error down')
    snapshot = { tree: tree('New acme'), at: 8, error: 'Orca CLI not found', today: null }
    post('graph.changed')
    await settle()
    assert.match(fault.textContent, /Orca CLI not found/, 'an error the worker says is shown too')
  })
})
