// The few DOM calls the Canvas's page makes, and Orca's global `orca`, for tests that run in Node.
export class El {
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

export type Frame = {
  head: El
  body: El
  /** The element of an id, as the page finds it. */
  byId: (id: string) => El
  timers: { run: () => void; ms: number }[]
}

/** Puts a frame's globals in place for `run`, as Orca does before it imports an editor's entry. */
export async function withFrame(request: (name: string, input: unknown) => Promise<unknown>, run: (frame: Frame) => Promise<void>): Promise<void> {
  const g = globalThis as Record<string, unknown>
  const before = { orca: g.orca, document: g.document, window: g.window }
  const head = new El(), body = new El()
  const found = new Map<string, El>()
  const timers: Frame['timers'] = []
  // Only an id the page was really built with is found, as in a browser.
  const getElementById = (id: string): El | null => {
    if (!body.innerHTML.includes(`id="${id}"`)) return null
    if (!found.has(id)) found.set(id, new El())
    return found.get(id)!
  }
  g.document = { head, body, createElement: () => new El(), createTextNode: () => new El(), querySelector: () => null, getElementById }
  g.window = { setInterval: (f: () => void, ms: number) => timers.push({ run: f, ms }), addEventListener: () => {} }
  g.orca = { plugin: { request } }
  try {
    await run({ head, body, byId: (id) => getElementById(id)!, timers })
  } finally {
    Object.assign(g, before)
  }
}
