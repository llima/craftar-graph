// The side panel's Feed cards, the review's cases: a selection is not a press, one press at a time, a held key opens
// once, a button's Enter is its own click, a focused card keeps its focus, and a terminal agent with no handle is not
// called a chat. Acme data only.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { El, withFrame } from '../test-support/frame-dom'
import { buildTree } from './model'
import { listHtml, type PanelSnapshot } from './panel-view'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

const settle = () => new Promise((r) => setImmediate(r))
const build = (title: string) => buildTree({
  worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', conversationName: title, state: 'waiting' })] })],
  terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [],
})
const on = (dataset: Record<string, string>, extra: object = {}, tag = 'article') => {
  let prevented = 0
  const hits = (s: string) => s.split(',').map((x) => x.trim()).some((x) => x === '[data-open]' || x === `${tag}[data-open]`)
  const e = { target: { closest: (s: string) => (hits(s) ? { dataset } : null) }, preventDefault: () => { prevented++ }, ...extra }
  return { e, prevented: () => prevented }
}

test('a terminal agent with no handle: its card is not a button, and is not called a chat', () => {
  const tree = build('acme a')
  tree.agents['tA:l'].handle = null
  const s: PanelSnapshot = { tree, at: 1, error: null, today: null }
  const html = listHtml(s, { tab: 'feed', selected: null, open: {} }, 1)
  assert.ok(!html.includes('data-open'))
  assert.ok(!html.includes('A chat with no terminal'))
  assert.ok(!html.includes('class="c-go'))
})

test('Feed cards: a selection, a second press, a held key and a button\'s Enter open nothing more; the focus stays', async () => {
  const asked: [string, unknown][] = []
  let snapshot = { tree: build('acme a'), at: 1, error: null, today: null }
  let release: (() => void) | null = null
  const request = async (name: string, input: unknown) => {
    asked.push([name, input])
    if (name === 'graph.open') {
      if (release === null) return { ok: true }
      await new Promise<void>((r) => { const go = release!; release = () => { go(); r() } })
      return { ok: true }
    }
    return JSON.parse(JSON.stringify(snapshot))
  }
  await withFrame(request, async ({ byId, post }) => {
    await import('./panel')
    await settle()
    asked.length = 0
    const list = byId('list')
    const doc = (globalThis as unknown as { document: Record<string, unknown> & { activeElement: El | null; body: El } }).document

    // Text selected in a card: the click that ends the drag opens nothing
    doc.getSelection = () => ({ isCollapsed: false })
    list.on.click(on({ open: 'tA:l' }).e)
    await settle()
    assert.deepEqual(asked.splice(0), [], 'a selection is not a press')
    // A selection does not stop Tasks' Open session button
    list.on.click(on({ open: 'tA:l' }, {}, 'button').e)
    await settle()
    assert.deepEqual(asked.splice(0), [['graph.open', { id: 'tA:l' }]], 'the button still opens')
    doc.getSelection = () => ({ isCollapsed: true })

    // Two presses while the first is on its way: one request
    release = () => {}
    list.on.click(on({ open: 'tA:l' }).e)
    list.on.click(on({ open: 'tA:l' }).e)
    await settle()
    assert.deepEqual(asked.splice(0), [['graph.open', { id: 'tA:l' }]], 'one at a time')
    release!()
    release = null
    await settle()
    list.on.click(on({ open: 'tA:l' }).e)
    await settle()
    assert.deepEqual(asked.splice(0), [['graph.open', { id: 'tA:l' }]], 'and again once it answered')

    // A held key repeats: only its first press opens
    const held = on({ open: 'tA:l' }, { key: 'Enter', repeat: true })
    list.on.keydown(held.e)
    await settle()
    assert.deepEqual([asked.splice(0), held.prevented()], [[], 1], 'a repeat opens nothing and does not scroll')

    // Enter on a button (Open session): the keydown leaves it to the button's own click
    const button = on({ open: 'tA:l' }, { key: 'Enter' }, 'button')
    list.on.keydown(button.e)
    await settle()
    assert.deepEqual([asked.splice(0), button.prevented()], [[], 0], 'a button answers Enter with its click')

    // A focused card keeps the focus when the list is drawn again
    const focused: string[] = []
    let html = list.innerHTML
    Object.defineProperty(list, 'innerHTML', { get: () => html, set: (x: string) => { html = x; doc.activeElement = doc.body } })
    list.contains = ((x: El) => x?.dataset?.open !== undefined) as never
    list.querySelector = ((selector: string) => (html.includes(selector.slice(1, -1)) ? Object.assign(new El(), { focus: () => { focused.push(selector) } }) : null)) as never
    doc.activeElement = Object.assign(new El(), { dataset: { open: 'tA:l' } })
    // One more waiting agent: the list is drawn again
    snapshot = { tree: buildTree({
      worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', conversationName: 'acme a', state: 'waiting' }), agent({ paneKey: 'tB:l', address: 'term_b', conversationName: 'acme b', state: 'waiting' })] })],
      terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l')], dispatches: [], runs: [],
    }), at: 2, error: null, today: null }
    post('graph.changed')
    await settle()
    assert.deepEqual(focused, ['[data-open="tA:l"]'], 'the focused card stays focused')
  })
})
