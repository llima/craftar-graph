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
const shot = (of: Record<string, number>, at: number | null = 1): CanvasSnapshot => ({
  tree: treeOf(of),
  at, error: null, tokensToday: { total: 0, since: null }, accounts: { list: [], forecast: null, error: null },
  cost: { workspaces: [], tasks: [], total: 0, price: null }, direction: { error: null, plans: [] }, logs: {},
  extras: { bots: [], projects: {}, tokens: {} }, today: null,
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
