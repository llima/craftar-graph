import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDock, PANE_TITLE, type PaneId } from './dock'
import type { CanvasSnapshot } from '../canvas-types'

class El {
  className = ''
  classes = new Set<string>()
  classList = { add: (c: string) => { this.classes.add(c) }, remove: (c: string) => { this.classes.delete(c) }, toggle: (c: string, on?: boolean) => { const v = on ?? !this.classes.has(c); if (v) this.classes.add(c); else this.classes.delete(c); return v }, contains: (c: string) => this.classes.has(c) }
  style: Record<string, string> = {}
  attrs: Record<string, string> = {}
  dataset: Record<string, string> = {}
  kids: El[] = []
  textContent = ''
  title = ''
  scrollTop = 0
  writes = 0
  focused = 0
  #html = ''
  get innerHTML(): string { return this.#html }
  set innerHTML(x: string) { this.#html = x; this.writes++; this.scrollTop = 0 }
  on: Record<string, ((e: unknown) => void)[]> = {}
  appendChild(k: El): El { this.kids.push(k); return k }
  append(...k: El[]): void { this.kids.push(...k) }
  setAttribute(k: string, v: string): void { this.attrs[k] = v }
  addEventListener(n: string, f: (e: unknown) => void): void { (this.on[n] ??= []).push(f) }
  focus(): void { this.focused++ }
  fire(n: string, e: unknown = {}): void { for (const f of this.on[n] ?? []) f(e) }
  find(c: string): El | null {
    if (this.className.split(' ').includes(c)) return this
    for (const k of this.kids) { const f = k.find(c); if (f) return f }
    return null
  }
}
const tick = () => new Promise((r) => setTimeout(r, 0))
const snap = (goal: string) => ({ tree: { projects: [], agents: {} }, at: 1, error: null, tokensToday: { total: 5, since: null }, accounts: { list: [], forecast: null, error: null }, cost: { workspaces: [], tasks: [], price: null, money: {}, note: null, error: null }, logs: {}, extras: { bots: [], projects: {}, tokens: {} }, today: null, direction: { plans: [{ file: 'a.md', title: 'Acme', goal, items: [], updatedAt: 1 }], error: null } }) as unknown as CanvasSnapshot

async function withDock(answer: () => Promise<unknown>, run: (x: { dock: ReturnType<typeof createDock>; btn: Record<PaneId, El>; aside: El; body: El; asks: string[]; went: string[] }) => Promise<void>) {
  const g = globalThis as { document?: unknown }
  const before = g.document
  g.document = { createElement: () => new El(), activeElement: null }
  try {
    const root = new El(), asks: string[] = [], went: string[] = []
    const btn = { direction: new El(), accounts: new El(), groups: new El(), cleanup: new El(), tokens: new El() }
    const dock = createDock(root as never, btn as never, { request: async (n) => { asks.push(n); return answer() }, topOf: () => 90, goTo: (id) => went.push(id) })
    await run({ dock, btn, aside: root.find('dock')!, body: root.find('dock-b')!, asks, went })
  } finally {
    g.document = before
  }
}

test('each button opens its own pane, switches it, and closes it; none but Cleanup asks the worker', async () => {
  await withDock(async () => ({ rows: [], at: 1, error: null }), async ({ dock, btn, aside, body, asks }) => {
    dock.update(snap('Ship acme'), [{ id: 'bots', name: 'Bots', agents: 1, working: 0, waits: 0, needs: [], icon: null }])
    assert.equal(aside.classList.contains('show'), false)
    assert.equal(btn.direction.attrs['aria-pressed'], 'false')
    for (const [id, want] of [['direction', /Ship acme/], ['accounts', /No accounts/], ['groups', /Bots/], ['tokens', /Today/]] as const) {
      btn[id].fire('click')
      assert.equal(aside.classList.contains('show'), true)
      assert.equal(aside.style.top, '90px')
      assert.equal(aside.find('dock-h')!.kids[0].textContent, PANE_TITLE[id])
      assert.match(body.innerHTML, want)
      assert.deepEqual(Object.entries(btn).filter(([, b]) => b.attrs['aria-pressed'] === 'true').map(([k]) => k), [id])
      assert.ok(btn[id].classList.contains('on'))
    }
    btn.tokens.fire('click')
    assert.equal(dock.isOpen(), false)
    assert.equal(btn.tokens.attrs['aria-pressed'], 'false')
    btn.direction.fire('click')
    aside.find('dock-x')!.fire('click')
    assert.equal(dock.isOpen(), false)
    assert.equal(btn.direction.focused, 1)
    assert.deepEqual(asks, [])
  })
})

test('a refresh redraws only what changed and keeps the scroll', async () => {
  await withDock(async () => null, async ({ dock, btn, body }) => {
    dock.update(snap('One'), [])
    btn.direction.fire('click')
    const n = body.writes
    body.scrollTop = 40
    dock.update(snap('One'), [])
    assert.equal(body.writes, n)
    dock.update(snap('Two'), [])
    assert.equal(body.writes, n + 1)
    assert.match(body.innerHTML, /Two/)
    assert.equal(body.scrollTop, 40)
  })
})

test('Cleanup asks once per opening, never on a refresh, and an answer for a closed pane is not drawn', async () => {
  let give: (v: unknown) => void = () => {}
  await withDock(() => new Promise((r) => { give = r }), async ({ dock, btn, body, asks }) => {
    dock.update(snap('Ship acme'), [])
    btn.cleanup.fire('click')
    assert.match(body.innerHTML, /Scanning/)
    dock.update(snap('Ship acme'), [])
    dock.update(snap('Ship acme'), [])
    assert.deepEqual(asks, ['graph.cleanup.scan'])
    btn.direction.fire('click')
    give({ rows: [], at: 1, error: 'acme scan' })
    await tick()
    assert.match(body.innerHTML, /Ship acme/)
    btn.cleanup.fire('click')
    assert.match(body.innerHTML, /acme scan/, 'the kept answer shows while it asks again')
    assert.equal(asks.length, 2)
  })
})

test('a failed scan says so, masked', async () => {
  await withDock(async () => { throw new Error('no answer for ops@acme.example') }, async ({ btn, body }) => {
    btn.cleanup.fire('click')
    await tick()
    assert.match(body.innerHTML, /no answer for/)
    assert.ok(!body.innerHTML.includes('ops@acme.example'))
  })
})

test('a click on a Groups row only moves the Canvas: no worker call', async () => {
  await withDock(async () => null, async ({ dock, btn, body, asks, went }) => {
    dock.update(snap('x'), [{ id: 'project-acme', name: 'acme', agents: 0, working: 0, waits: 0, needs: [], icon: null }])
    btn.groups.fire('click')
    const row = new El()
    row.dataset.goto = 'project-acme'
    body.fire('click', { target: { closest: (s: string) => (s === '[data-goto]' ? row : null) } })
    body.fire('click', { target: { closest: () => null } })
    assert.deepEqual(went, ['project-acme'])
    assert.deepEqual(asks, [])
  })
})

test('a Groups row keeps the focus when the list is drawn again, also when two rows go to one frame', async () => {
  await withDock(async () => null, async ({ dock, btn, body }) => {
    const rows = (agents: number) => [
      { id: 'project-acme', name: 'acme', agents, working: 0, waits: 0, needs: [], icon: null },
      { id: 'project-acme-kid', name: 'acme-kid', agents: 1, working: 0, waits: 0, needs: [], icon: null, drawnIn: [{ id: 'project-acme', name: 'acme' }] },
    ]
    dock.update(snap('x'), rows(1))
    btn.groups.fire('click')
    const drawn = [...body.innerHTML.matchAll(/data-row="([^"]*)" data-goto="([^"]*)"/g)].map(([, row, goto]) => Object.assign(new El(), { dataset: { row, goto } }))
    assert.equal(drawn.length, 2)
    Object.assign(body, { querySelectorAll: () => drawn })
    for (const [i, want] of [[0, [1, 0]], [1, [1, 1]]] as const) {
      Object.assign((globalThis as unknown as { document: object }).document, { activeElement: drawn[i] })
      dock.update(snap('x'), rows(i + 2))
      assert.deepEqual(drawn.map((e) => e.focused), want)
    }
  })
})
