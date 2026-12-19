import assert from 'node:assert/strict'
import { test } from 'node:test'
import { withFrame } from '../../test-support/frame-dom'

// Orca's frame holds `<script type="module" src="./main.ts">` and a global `orca`: it imports the entry and calls
// nothing it exports. This file does the same; the page's look is checked in a browser.
test('Orca only imports the Canvas entry: the page is built and graph.canvas is asked for, once', async () => {
  const asked: { name: string; input: unknown }[] = []
  // No answer: what the Canvas draws from one has its own tests.
  const request = (name: string, input: unknown) => { asked.push({ name, input }); return new Promise(() => {}) }
  await withFrame(request, async ({ head, body, timers }) => {
    await import('./main')
    assert.match(body.innerHTML, /CRAFTAR GRAPH/, 'the page is built')
    assert.deepEqual(asked, [{ name: 'graph.canvas', input: { fresh: true } }])
    assert.equal(head.kids.length, 1, 'one style element')
    for (const css of ['.app {', '.chat', '.dock']) assert.ok(head.kids[0].textContent.includes(css), css)
    assert.deepEqual(timers.map((t) => t.ms), [5000], 'one poll')
  })
})
