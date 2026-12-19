import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startApp } from './app'
import type { CanvasSnapshot } from '../canvas-types'
import { buildTree } from '../model'
import { agent, worktree } from '../../test-support/fixtures/acme'
import { withFrame } from '../../test-support/frame-dom'

const tick = () => new Promise((r) => setTimeout(r, 0))
/** A tree of projects with so many live agents each. */
const treeOf = (of: Record<string, number>) => buildTree({ terminals: [], dispatches: [], runs: [], worktrees: Object.entries(of).map(([repo, n]) => worktree({ worktreeId: repo, repo, agents: Array.from({ length: n }, (_, i) => agent({ paneKey: `${repo}${i}:l`, address: `term_${repo}${i}` })) })) })
const shot = (of: Record<string, number>, at: number | null = 1, bots: object[] = []): CanvasSnapshot => ({
  tree: treeOf(of),
  at, error: null, tokensToday: { total: 0, since: null }, accounts: { list: [], forecast: null, error: null },
  cost: { workspaces: [], tasks: [], total: 0, price: null }, direction: { error: null, plans: [] }, logs: {},
  extras: { bots, projects: {}, tokens: {} }, today: null,
}) as unknown as CanvasSnapshot
const snapshot = shot({ 'acme-shop': 1 })

// A tab that starts hidden gives the page no size: (0 - 80) / width is a negative scale, a mirrored Canvas.
test('a Canvas drawn while its tab has no size is fitted once it has one, never mirrored', async () => {
  await withFrame(async () => snapshot, async ({ byId, timers }) => {
    startApp(orca)
    await tick()
    const stage = byId('stage'), pct = byId('pct'), world = byId('world')
    assert.doesNotMatch(String(pct.textContent), /-/, 'no size: not fitted')
    assert.doesNotMatch(world.style.transform ?? '', /scale\(-/)
    Object.assign(stage, { clientWidth: 1200, clientHeight: 800 })
    timers[0].run()
    await tick()
    assert.match(world.style.transform, /scale\((0\.\d+|1)\)/, 'fitted at the next read')
    const fitted = world.style.transform
    Object.assign(stage, { clientWidth: 900, clientHeight: 600 })
    timers[0].run()
    await tick()
    assert.equal(world.style.transform, fitted, 'fitted once: a later read never moves the view')
  })
})

/** Where the page shows a project's frame, in pixels of the stage. */
const placeOf = (world: { style: Record<string, string>; kids: { className: string; innerHTML: string }[] }, project: string) => {
  const html = world.kids.map((k) => k.innerHTML).find((h) => h.includes(`data-frame="project-${project}"`))
  if (!html) return null
  const [, left, top] = /left:([-\d.]+)px;top:([-\d.]+)px/.exec(html)!.map(Number)
  const [, tx, ty, z] = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+)\)/.exec(world.style.transform)!.map(Number)
  return { x: Math.round(left * z + tx), y: Math.round(top * z + ty), z }
}

test('a frame that comes or goes between two reads moves nothing the person looks at, nor their zoom', async () => {
  let now = shot({ 'acme-api': 0, 'acme-shop': 1, 'acme-web': 0 })
  await withFrame(async () => now, async ({ byId, timers }) => {
    const stage = byId.bind(null, 'stage'), read = async (next: CanvasSnapshot) => { now = next; timers[0].run(); await tick() }
    startApp(orca)
    Object.assign(stage(), { clientWidth: 1200, clientHeight: 800 })
    await tick()
    const world = byId('world') as never, before = placeOf(world, 'acme-shop')
    assert.ok(before)
    // One that stands before it, one after it, and both gone again
    await read(shot({ 'acme-api': 2, 'acme-shop': 1, 'acme-web': 1 }))
    assert.deepEqual(placeOf(world, 'acme-shop'), before, 'still where it was')
    assert.ok(placeOf(world, 'acme-api') && placeOf(world, 'acme-web'))
    await read(shot({ 'acme-api': 0, 'acme-shop': 1, 'acme-web': 0 }))
    assert.deepEqual(placeOf(world, 'acme-shop'), before)
    assert.equal(placeOf(world, 'acme-api'), null)
  })
})

test('with nothing live the Canvas says so in one line that points to Groups, and fits again what comes back', async () => {
  let now = shot({ 'acme-api': 0, 'acme-shop': 0 })
  await withFrame(async () => now, async ({ byId, timers }) => {
    startApp(orca)
    const stage = byId('stage'), world = byId('world') as never, read = async (next: CanvasSnapshot) => { now = next; timers[0].run(); await tick() }
    Object.assign(stage, { clientWidth: 1200, clientHeight: 800 })
    await tick()
    const said = () => stage.find((e) => /No agent is live/.test(e.textContent))?.textContent ?? null
    assert.match(String(said()), /^No agent is live[^\n]*Groups[^\n]*$/)
    const line = stage.find((e) => e.textContent === said())!, tab = (view: string) => byId('vtabs').on.click({ target: { closest: () => ({ dataset: { view } }) } })
    for (const [view, display] of [['feed', 'none'], ['tasks', 'none'], ['canvas', '']]) { tab(view); assert.equal(line.style.display, display, view) }
    await read(shot({ 'acme-api': 0, 'acme-shop': 1 }))
    assert.equal(said(), null)
    assert.ok(placeOf(world, 'acme-shop')!.x > 0, 'fitted')
    await read(shot({ 'acme-api': 0, 'acme-shop': 0 }))
    assert.ok(said())
    await read(shot({}, null))
    assert.equal(said(), null, 'nothing read yet is not nothing live')
    Object.assign(stage, { clientWidth: 2400 })
    await read(shot({ 'acme-shop': 1 }))
    const { x } = placeOf(world, 'acme-shop')!
    assert.ok(x > 900 && x < 1200, `in the middle of the stage as it is now: ${x}`)
  })
})

// Two projects with agents and one between them, the person looking at the last one with the Canvas zoomed out and moved
const LOW = 'acme-1', MID = 'acme-2', LAST = 'acme-3'
const DESK = [{ id: 'b1', name: 'Acme Desk', agent: 'claude', paused: false, chats: 0, avatar: null }]
async function lookingAtLast(run: (x: { stage: { clientWidth: number; clientHeight: number }; read: (next: CanvasSnapshot) => Promise<void>; drag: (name: string, x: number, y: number) => void; place: (project: string) => { x: number; y: number; z: number }; before: { x: number; y: number; z: number } }) => Promise<void>) {
  let now = shot({ [LOW]: 6, [MID]: 0, [LAST]: 6 })
  await withFrame(async () => now, async ({ byId, timers }) => {
    startApp(orca)
    const stage = byId('stage'), world = byId('world') as never
    Object.assign(stage, { clientWidth: 1200, clientHeight: 800 })
    await tick()
    const drag = (name: string, x: number, y: number) => stage.on[name]({ button: 0, pointerId: 1, clientX: x, clientY: y, target: { closest: () => null } })
    const place = (project: string) => { const p = placeOf(world, project); assert.ok(p, `${project} is drawn`); return p }
    drag('pointerdown', 0, 0)
    drag('pointermove', 560 - place(LAST).x, 90)
    drag('pointerup', 560 - place(LAST).x, 90)
    const before = place(LAST)
    assert.ok(before.z < 0.8 && Math.abs(before.x - 560) < 2 && place(LOW).x < 560, 'the case')
    await run({ stage, drag, place, before, read: async (next) => { now = next; timers[0].run(); await tick() } })
  })
}
const near = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, what: string) => assert.ok(Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1 && a.z === b.z, `${what}: ${JSON.stringify([a, b])}`)

test('zoomed out and moved, the frame in the middle stays and the others make room, also when Bots comes above', async () => {
  await lookingAtLast(async ({ read, place, before }) => {
    const low = place(LOW)
    await read(shot({ [LOW]: 6, [MID]: 1, [LAST]: 6 }))
    near(place(LAST), before, 'a frame came before it')
    assert.ok(place(LOW).x < low.x - 50, 'the other one moved')
    await read(shot({ [LOW]: 6, [MID]: 1, [LAST]: 6 }, 1, DESK))
    near(place(LAST), before, 'Bots came above it')
    await read(shot({ [LOW]: 6, [MID]: 0, [LAST]: 6 }))
    near(place(LAST), before, 'both gone')
  })
})

test('a frame that comes while the Canvas\'s tab is hidden moves nothing either', async () => {
  await lookingAtLast(async ({ stage, read, place, before }) => {
    Object.assign(stage, { clientWidth: 0, clientHeight: 0 })
    await read(shot({ [LOW]: 6, [MID]: 1, [LAST]: 6 }))
    Object.assign(stage, { clientWidth: 1200, clientHeight: 800 })
    await read(shot({ [LOW]: 6, [MID]: 1, [LAST]: 6 }))
    near(place(LAST), before, 'shown again')
  })
})

test('a frame that comes while the person drags leaves the drag where the pointer is', async () => {
  await lookingAtLast(async ({ read, drag, place, before }) => {
    drag('pointerdown', 100, 100)
    drag('pointermove', 110, 100)
    await read(shot({ [LOW]: 6, [MID]: 1, [LAST]: 6 }))
    drag('pointermove', 120, 105)
    near(place(LAST), { ...before, x: before.x + 20, y: before.y + 5 }, 'moved with the pointer only')
  })
})

test('when none of the frames on screen is left, the new ones are fitted', async () => {
  await lookingAtLast(async ({ stage, read, place }) => {
    await read(shot({ [LOW]: 0, [MID]: 1, [LAST]: 0 }))
    const p = place(MID)
    assert.ok(p.x > 0 && p.x < stage.clientWidth / 2 && p.y === 32, JSON.stringify(p))
  })
})

test('a new fit in the middle of a drag is where the drag goes on from', async () => {
  for (const between of [[], [shot({ [LOW]: 0, [MID]: 0, [LAST]: 0 })]]) {
    await lookingAtLast(async ({ read, drag, place }) => {
      drag('pointerdown', 1000, 100)
      drag('pointermove', 100, 100)
      for (const s of between) await read(s)
      await read(shot({ [LOW]: 0, [MID]: 1, [LAST]: 0 }))
      const fitted = place(MID)
      assert.ok(fitted.x > 0, 'the case')
      drag('pointermove', 101, 102)
      near(place(MID), { ...fitted, x: fitted.x + 1, y: fitted.y + 2 }, `${between.length} empty reads between`)
    })
  }
})

test('the Fit button counts as the size on screen, when the tab is hidden before the next read', async () => {
  let now = shot({ [LOW]: 6, [MID]: 0, [LAST]: 6 })
  await withFrame(async () => now, async ({ byId, timers }) => {
    startApp(orca)
    await tick()
    const stage = byId('stage'), world = byId('world') as never
    Object.assign(stage, { clientWidth: 1200, clientHeight: 800 })
    ;(byId('fit') as unknown as { onclick: () => void }).onclick()
    const drag = (name: string, x: number) => stage.on[name]({ button: 0, pointerId: 1, clientX: x, clientY: 0, target: { closest: () => null } })
    const by = 560 - placeOf(world, LAST)!.x
    drag('pointerdown', 0)
    drag('pointermove', by)
    drag('pointerup', by)
    const before = placeOf(world, LAST)!
    Object.assign(stage, { clientWidth: 0, clientHeight: 0 })
    now = shot({ [LOW]: 6, [MID]: 1, [LAST]: 6 })
    timers[0].run()
    await tick()
    near(placeOf(world, LAST)!, before, 'a frame came while hidden')
  })
})
