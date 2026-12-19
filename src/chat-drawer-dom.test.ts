import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDrawer, type DrawerCard } from './canvas/drawer'
import { DRAWER_CSS } from './canvas/drawer-styles'

// The drawer's own wiring, on the few DOM calls it makes; its look is checked in a browser.
class El {
  className = ''
  style: Record<string, string> = {}
  value = ''
  disabled = false
  placeholder = ''
  scrollHeight = 0
  scrollTop = 0
  clientHeight = 0
  kids: El[] = []
  text = ''
  on: Record<string, (e: unknown) => void> = {}
  classList = { add: () => {}, remove: () => {} }
  get textContent(): string { return this.text + this.kids.map((k) => k.textContent).join('') }
  set textContent(x: string) { this.text = x; this.kids = [] }
  appendChild(k: El): El { this.kids.push(k); return k }
  replaceChildren(...k: El[]): void { this.text = ''; this.kids = k }
  addEventListener(name: string, f: (e: unknown) => void): void { this.on[name] = f }
  setAttribute(): void {}
  querySelectorAll(): El[] { return [] }
  get content(): El { return new El() }
  cloneNode(): El { const c = new El(); c.className = this.className; return c }
  find(name: string): El | null {
    if (this.className.split(' ').includes(name)) return this
    for (const k of this.kids) { const f = k.find(name); if (f) return f }
    return null
  }
}
const tick = () => new Promise((r) => setTimeout(r, 0))
const card: DrawerCard = { id: 'tA:l', name: 'AGENT 3', engine: 'codex', state: 'waiting', project: 'acme-portal', branch: 'main', kind: 'terminal', handle: 'term_a', session: 's1' }

test('G14, G18: the drawer draws the card\'s own mark, and its Send again button sends', async () => {
  const g = globalThis as { document?: unknown }
  const before = g.document
  g.document = { createElement: () => new El(), createTextNode: (x: string) => { const t = new El(); t.text = x; return t } }
  try {
    const root = new El()
    const sends: unknown[] = []
    const drawer = createDrawer(root as never, async (name, input) => {
      if (name !== 'graph.chat.send') return { ok: true, at: 1, messages: [] }
      sends.push(input)
      return sends.length === 1 ? { ok: false, unconfirmed: true, message: 'Not confirmed.' } : { ok: true }
    })
    const mark = new El()
    mark.className = 'sicon codex-mark'
    drawer.open(card, mark as never)
    await tick()
    const shown = root.find('codex-mark')
    assert.ok(shown && shown !== mark, 'a copy of the card\'s mark')
    const box = root.find('compose')!.kids[0], send = root.find('send')!, again = root.find('again')!
    assert.equal(again.style.display, 'none')
    box.value = 'Run the acme deploy'
    box.on.input({})
    send.on.click({})
    await tick()
    assert.equal(send.disabled, true)
    assert.equal(again.style.display, '')
    again.on.click({})
    await tick()
    assert.equal(sends.length, 2)
    assert.deepEqual(sends[1], sends[0])
    assert.equal(again.style.display, 'none')
  } finally {
    g.document = before
  }
})

test('G14: the Send label stays readable under the mouse', () => {
  assert.match(DRAWER_CSS, /\.chat \.send:hover \{ background: var\(--sg-fg\); \}/)
})

test('the reply box spans the drawer with the conversation\'s margins; only the row below it and the error line leave free the strip of Orca\'s floating button', () => {
  const rule = (start: string): string => DRAWER_CSS.split('\n').find((l) => l.startsWith(start)) ?? ''
  const px = (text: string, value: RegExp): number => Number(text.match(value)?.[1] ?? NaN)
  const [, top, side, bottom] = (rule('.chat .compose {').match(/padding: (\d+)px (\d+)px (\d+)px;/) ?? []).map(Number)
  assert.equal(top, 12)
  assert.equal(side, 16, 'left and right are one value, the conversation\'s')
  assert.doesNotMatch(rule('.chat .compose {'), /padding-right/)
  // The button: 36 px wide and high, 24 px from the window's right edge and 72 px from its bottom by default.
  assert.ok(side + px(rule('.chat .crow {'), /padding-right: (\d+)px/) >= 24 + 36 + 8, 'the row of Send')
  assert.ok(px(rule('.chat .err {'), /padding: 0 (\d+)px 12px 16px/) >= 24 + 36 + 8, 'the line of Send again')
  assert.ok(bottom + px(rule('.chat .crow {'), /min-height: (\d+)px/) + 8 >= 72 + 36 + 8, 'the box ends above the button')
})
