// Dragging the Canvas pans it: the board, its groups and cards select no text, while the drawer, the Feed and Tasks keep theirs.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CSS } from './styles'
import { DRAWER_CSS } from './drawer-styles'
import { DOCK_CSS } from './dock-styles'
import { CARD_CSS, PILL_CSS } from './autonomy-view'
import { MARK_CSS } from './marks'

// The stylesheet the Canvas frame loads, in main.ts's order
const SHEET = CSS + DRAWER_CSS + DOCK_CSS + PILL_CSS + CARD_CSS + MARK_CSS

/** Each rule as its selector list and its body. */
const rules = (css: string): { sel: string; body: string }[] =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }))

const none = (body: string): boolean => /(?:^|;|\s)user-select:\s*none/.test(body) && /-webkit-user-select:\s*none/.test(body)

test('the board a drag pans over selects no text', () => {
  const world = rules(SHEET).filter((r) => r.sel.split(',').some((s) => s.trim() === '.world'))
  assert.ok(world.some((r) => none(r.body)), '.world sets user-select: none and -webkit-user-select: none')
})

test('the drawer, the Feed and Tasks keep their text selectable', () => {
  // Only the board turns selection off: a wider rule (.stage, body, *) would reach the Feed and Tasks, which sit in .stage
  const off = rules(SHEET).filter((r) => /user-select:\s*none/.test(r.body)).map((r) => r.sel)
  assert.deepEqual(off, ['.world'])
})
