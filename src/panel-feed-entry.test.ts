// The side panel as Orca loads it: a press on a Feed card asks the worker for graph.open, and a refusal is said and the
// list read again. Acme data only.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { withFrame } from '../test-support/frame-dom'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

const settle = () => new Promise((r) => setImmediate(r))
const tree = buildTree({
  worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', conversationName: 'acme a', state: 'waiting' })] })],
  terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [],
})
/** An event on an element of the list: `closest` finds it only for a selector that matches its tag and data-open. */
const on = (dataset: Record<string, string>, extra: object = {}, tag = 'article') => {
  let prevented = 0
  const hits = (s: string) => s.split(',').map((x) => x.trim()).some((x) => x === '[data-open]' || x === `${tag}[data-open]`)
  const e = { target: { closest: (s: string) => (hits(s) ? { dataset } : null) }, preventDefault: () => { prevented++ }, ...extra }
  return { e, prevented: () => prevented }
}

test('a press on a Feed card opens that terminal; a refusal is said and the list is read again', async () => {
  const asked: [string, unknown][] = []
  let open: unknown = { ok: true }
  const request = async (name: string, input: unknown) => {
    asked.push([name, input])
    if (name === 'graph.open') { if (open instanceof Error) throw open; return open }
    return JSON.parse(JSON.stringify({ tree, at: 1, error: null, today: null }))
  }
  await withFrame(request, async ({ byId }) => {
    await import('./panel')
    await settle()
    asked.length = 0
    const list = byId('list'), say = byId('say')
    assert.match(list.innerHTML, /data-open="tA:l" role="button"/)

    list.on.click(on({ open: 'tA:l' }).e)
    await settle()
    assert.deepEqual(asked.splice(0), [['graph.open', { id: 'tA:l' }]], 'a click opens it once')
    assert.equal(say.hidden, true, 'nothing to say when it opened')

    for (const key of ['Enter', ' ']) {
      const k = on({ open: 'tA:l' }, { key })
      list.on.keydown(k.e)
      await settle()
      assert.deepEqual(asked.splice(0), [['graph.open', { id: 'tA:l' }]], `${JSON.stringify(key)} opens it`)
      assert.equal(k.prevented(), 1, `${JSON.stringify(key)} does not scroll the list`)
    }
    const tab = on({ open: 'tA:l' }, { key: 'Tab' })
    list.on.keydown(tab.e)
    await settle()
    assert.deepEqual([asked.splice(0), tab.prevented()], [[], 0], 'another key does nothing')

    open = { ok: false, message: 'agent not found' }
    list.on.click(on({ open: 'tA:l' }).e)
    await settle()
    assert.equal(say.hidden, false)
    assert.equal(say.textContent, 'That agent is no longer listed.')
    assert.deepEqual(asked.splice(0), [['graph.open', { id: 'tA:l' }], ['graph.snapshot', { fresh: true, watching: true }]], 'and the list is read again')

    open = { ok: false, message: 'Terminal not found' }
    list.on.click(on({ open: 'tA:l' }).e)
    await settle()
    assert.equal(say.textContent, 'Terminal not found', "Orca's refusal, as the worker gave it")
    assert.deepEqual(asked.splice(0).map(([n]) => n), ['graph.open', 'graph.snapshot'])

    open = new Error('Orca CLI not found')
    list.on.click(on({ open: 'tA:l' }).e)
    await settle()
    assert.equal(say.hidden, false)
    assert.notEqual(String(say.textContent), '', 'a failed request is said too')
    assert.deepEqual(asked.splice(0).map(([n]) => n), ['graph.open', 'graph.snapshot'])

    open = { ok: true }
    list.on.click(on({ open: 'tA:l' }).e)
    await settle()
    assert.equal(say.hidden, true, 'an opening that worked clears the line')

    open = new Error('')
    list.on.click(on({ open: 'tA:l' }).e)
    await settle()
    assert.equal(say.textContent, 'Not confirmed that the terminal opened. Open it from Tasks, or in Orca.', 'a failed request says what is not known')
  })
})
