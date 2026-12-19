import assert from 'node:assert/strict'
import { test } from 'node:test'
import { El, withFrame } from '../test-support/frame-dom'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

const tree = (name: string) => buildTree({
  worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: name })] })],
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
    if (snapshot instanceof Error) throw snapshot
    return JSON.parse(JSON.stringify(snapshot))
  }
  const last = () => asked.splice(0)
  await withFrame(request, async ({ head, byId, post }) => {
    await import('./panel')
    await settle()
    assert.equal(head.kids.length, 1, 'one style element')
    assert.deepEqual(last(), [['graph.snapshot', { fresh: false, watching: true, opened: true }]], 'it says that it opens')
    post('graph.changed')
    await settle()
    assert.deepEqual(last(), [['graph.snapshot', { fresh: false, watching: true }]], 'and only then')

    const list = byId('list'), say = byId('say'), open = byId('openCanvas')
    const tabs = (globalThis as unknown as { document: { querySelectorAll(s: string): El[] } }).document.querySelectorAll('[data-tab]')
    tabs[1].onclick!()
    assert.match(list.innerHTML, /data-agent="tA:l" aria-pressed="false"/)
    list.on.click(clickOn({ agent: 'tA:l' }))
    assert.match(list.innerHTML, /data-agent="tA:l" aria-pressed="true"/)
    assert.deepEqual(last(), [], 'a press on a row only chooses it')
    list.on.click(clickOn({ open: 'tA:l' }))
    assert.deepEqual(last(), [['graph.open', { id: 'tA:l' }]])
    list.on.click(clickOn({ group: 'working' }))
    assert.ok(!list.innerHTML.includes('data-agent'), 'a group closes')
    list.on.click(clickOn({ group: 'working' }))

    list.scrollTop = 70
    snapshot = { tree: tree('Paint acme'), at: 2, error: null, today: null }
    byId('readAgain').onclick!()
    await settle()
    assert.deepEqual(last(), [['graph.snapshot', { fresh: true, watching: true }]], 'Read again reads anew')
    assert.match(list.innerHTML, /Paint acme/)
    assert.match(list.innerHTML, /aria-pressed="true"/, 'the chosen row stays')
    assert.equal(list.scrollTop, 70)

    let answer = (_: unknown) => {}
    canvas = new Promise((r) => { answer = r })
    open.onclick!()
    open.onclick!()
    assert.equal(open.disabled, true)
    assert.equal(last().length, 1, 'one at a time')
    answer({ ok: false, message: 'Use the + menu' })
    await settle()
    assert.deepEqual([open.disabled, say.hidden, say.textContent], [false, false, 'Use the + menu'])
    canvas = Promise.resolve({ ok: true })
    open.onclick!()
    await settle()
    assert.equal(say.hidden, true, 'a new try takes the old message down')

    snapshot = new Error('Orca CLI not found')
    post('graph.changed')
    await settle()
    assert.match(say.textContent, /Orca CLI not found/)
    assert.equal(say.hidden, false)
    assert.match(list.innerHTML, /Paint acme/, 'a failed read keeps what was read before')
  })
})
