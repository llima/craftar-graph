import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startApp } from './app'
import type { CanvasSnapshot } from '../canvas-types'
import { withFrame } from '../../test-support/frame-dom'

const tick = () => new Promise((r) => setTimeout(r, 0))
const snapshot = {
  tree: { projects: [{ name: 'acme-shop', waiting: [], worktrees: [{ id: 'w1', label: 'main', branch: 'main', path: '/home/acme/w1', isMain: true, worktreeSelector: null, roots: [], bot: null, idle: true }] }], agents: {} },
  at: 1, error: null, tokensToday: { total: 0, since: null }, accounts: { list: [], forecast: null, error: null },
  cost: { workspaces: [], tasks: [], total: 0, price: null }, direction: { error: null, plans: [] }, logs: {},
  extras: { bots: [], projects: {}, tokens: {} }, today: null,
} as unknown as CanvasSnapshot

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
