import assert from 'node:assert/strict'
import { test } from 'node:test'

// Orca's frame holds `<script type="module" src="./main.ts">` and a global `orca`: it imports the entry and calls
// nothing it exports. This file does the same, on the few DOM calls the page makes; its look is checked in a browser.
class El {
  id = ''
  className = ''
  style: Record<string, string> = {}
  dataset: Record<string, string> = {}
  kids: El[] = []
  textContent = ''
  innerHTML = ''
  clientWidth = 0
  clientHeight = 0
  classList = { add: () => {}, remove: () => {}, toggle: () => false, contains: () => false }
  get firstChild(): El | null { return this.kids[0] ?? null }
  get firstElementChild(): El | null { return this.kids[0] ?? null }
  get nextSibling(): El | null { return null }
  appendChild(k: El): El { this.kids.push(k); return k }
  append(...k: El[]): void { this.kids.push(...k) }
  replaceChildren(...k: El[]): void { this.kids = k }
  removeChild(k: El): El { this.kids = this.kids.filter((x) => x !== k); return k }
  setAttribute(): void {}
  getAttribute(): string | null { return null }
  addEventListener(): void {}
  querySelector(): El | null { return null }
  querySelectorAll(): El[] { return [] }
  getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 } }
}

test('Orca only imports the Canvas entry: the page is built and graph.canvas is asked for, once', async () => {
  const g = globalThis as Record<string, unknown>
  const before = { orca: g.orca, document: g.document, window: g.window }
  const head = new El(), body = new El()
  const byId = new Map<string, El>()
  const asked: { name: string; input: unknown }[] = []
  const timers: number[] = []
  g.document = {
    head,
    body,
    createElement: () => new El(),
    createTextNode: () => new El(),
    querySelector: () => null,
    // Only an id the page was really built with is found, as in a browser.
    getElementById: (id: string) => {
      if (!body.innerHTML.includes(`id="${id}"`)) return null
      if (!byId.has(id)) byId.set(id, new El())
      return byId.get(id)
    },
  }
  g.window = { setInterval: (_: unknown, ms: number) => timers.push(ms), addEventListener: () => {} }
  // No answer: what the Canvas draws from one has its own tests.
  g.orca = { plugin: { request: (name: string, input: unknown) => { asked.push({ name, input }); return new Promise(() => {}) } } }
  try {
    await import('./main')
    assert.match(body.innerHTML, /CRAFTAR GRAPH/, 'the page is built')
    assert.deepEqual(asked, [{ name: 'graph.canvas', input: { fresh: true } }])
    assert.equal(head.kids.length, 1, 'one style element')
    for (const css of ['.app {', '.chat', '.dock']) assert.ok(head.kids[0].textContent.includes(css), css)
    assert.deepEqual(timers, [5000], 'one poll')
  } finally {
    Object.assign(g, before)
  }
})
