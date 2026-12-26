// The few DOM calls the Canvas's page makes, and Orca's global `orca`, for tests that run in Node.
export class El {
  id = ''
  className = ''
  /** Its values by name; `setProperty` keeps one the same way, and is not listed among them. */
  style: Record<string, string> & { setProperty(name: string, value: string): void } = Object.defineProperty({}, 'setProperty', { value(this: Record<string, string>, name: string, value: string) { this[name] = value } }) as never
  dataset: Record<string, string> = {}
  kids: El[] = []
  textContent = ''
  innerHTML = ''
  clientWidth = 0
  clientHeight = 0
  scrollTop = 0
  hidden = false
  disabled = false
  onclick: (() => void) | null = null
  classList = { add: () => {}, remove: () => {}, toggle: () => false, contains: () => false }
  on: Record<string, (e: unknown) => void> = {}
  get firstChild(): El | null { return this.kids[0] ?? null }
  /** The element a piece of markup starts with: its class, its data attributes and the markup itself. */
  get firstElementChild(): El | null {
    const tag = this.kids[0] ? null : /^\s*<\w+([^>]*)>/.exec(this.innerHTML)
    if (!tag) return this.kids[0] ?? null
    const el = new El()
    el.innerHTML = this.innerHTML
    el.className = /class="([^"]*)"/.exec(tag[1])?.[1] ?? ''
    for (const [, name, value] of tag[1].matchAll(/data-(\w+)="([^"]*)"/g)) el.dataset[name] = value
    return el
  }
  get content(): El { const c = new El(); c.innerHTML = this.innerHTML; return c }
  /** The first element below this one that `test` takes. */
  find(test: (e: El) => boolean): El | null {
    for (const k of this.kids) { const hit = test(k) ? k : k.find(test); if (hit) return hit }
    return null
  }
  get nextSibling(): El | null { return null }
  appendChild(k: El): El { this.kids.push(k); return k }
  append(...k: El[]): void { this.kids.push(...k) }
  replaceChildren(...k: El[]): void { this.kids = k }
  removeChild(k: El): El { this.kids = this.kids.filter((x) => x !== k); return k }
  setAttribute(): void {}
  getAttribute(): string | null { return null }
  contains(): boolean { return false }
  addEventListener(name: string, f: (e: unknown) => void): void { this.on[name] = f }
  focus(): void {}
  setPointerCapture(): void {}
  releasePointerCapture(): void {}
  cloneNode(): El { return new El() }
  querySelector(): El | null { return null }
  querySelectorAll(): El[] { return [] }
  getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 } }
}

export type Frame = {
  head: El
  body: El
  /** The element of an id, as the page finds it. */
  byId: (id: string) => El
  timers: { run: () => void; ms: number }[]
  /** The animations the page finds running. */
  animations: { animationName: string; startTime: number | null }[]
  /** An event of the window: a key, or a new size. */
  fire: (event: string, e?: unknown) => void
  /** An event the worker posts. */
  post: (event: string) => void
}

/** Puts a frame's globals in place for `run`, as Orca does before it imports an editor's entry. */
export async function withFrame(request: (name: string, input: unknown) => Promise<unknown>, run: (frame: Frame) => Promise<void>): Promise<void> {
  const g = globalThis as Record<string, unknown>
  const before = { orca: g.orca, document: g.document, window: g.window, CSS: g.CSS }
  const head = new El(), body = new El()
  const found = new Map<string, El>()
  const timers: Frame['timers'] = []
  const animations: Frame['animations'] = []
  const on: [string, () => void][] = []
  const onWindow: [string, (e: unknown) => void][] = []
  // Only an id the page was really built with is found, as in a browser.
  const getElementById = (id: string): El | null => {
    if (!body.innerHTML.includes(`id="${id}"`)) return null
    if (!found.has(id)) found.set(id, new El())
    return found.get(id)!
  }
  // Only `[data-name]`, and the same elements each time.
  const marked = new Map<string, El[]>()
  const querySelectorAll = (selector: string): El[] => {
    const name = /^\[data-(\w+)\]$/.exec(selector)?.[1]
    if (!name) return []
    if (!marked.has(name)) marked.set(name, [...body.innerHTML.matchAll(new RegExp(`data-${name}="([^"]*)"`, 'g'))].map((m) => Object.assign(new El(), { dataset: { [name]: m[1] } })))
    return marked.get(name)!
  }
  g.document = { head, body, activeElement: null, querySelectorAll, createElement: () => new El(), createTextNode: () => new El(), querySelector: () => null, getElementById, getAnimations: () => animations }
  g.CSS = { escape: (x: string) => x }
  g.window = { setInterval: (f: () => void, ms: number) => timers.push({ run: f, ms }), addEventListener: (event: string, f: (e: unknown) => void) => { onWindow.push([event, f]) } }
  g.orca = { plugin: { request, on: (event: string, f: () => void) => { on.push([event, f]); return () => {} } } }
  try {
    await run({ head, body, byId: (id) => getElementById(id)!, timers, animations, fire: (event, e = {}) => onWindow.filter(([name]) => name === event).forEach(([, f]) => f(e)), post: (event) => on.filter(([e]) => e === event).forEach(([, f]) => f()) })
  } finally {
    Object.assign(g, before)
  }
}
