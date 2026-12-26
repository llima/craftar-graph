// How a coordinator that works alone on its owner's word is shown (spec 64, section 6.5): the pill, the box that says
// what it may do, and the colour of its card. Drawing only: nothing here decides or sends anything.
// This file is ours (not ported from Swarm Graph).

import type { Autonomy } from '../types'
import type { Look } from '../views'
import { formatTime } from '../views'
import { t } from '../i18n'
import { esc } from './render' // render.ts imports this file too: esc is only called inside functions

const drawing = (width: number, body: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
const GO = drawing(2.6, '<path d="M5 6l6 6-6 6M13 6l6 6-6 6"/>')
const CLOCK = drawing(2.4, '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')

/** Whether the card takes the colour: the record holds, and nothing waits for the person. */
export const tinted = (a: Autonomy | undefined, look: Look): boolean => a !== undefined && !a.ended && look !== 'needs'

export function pillHtml(a: Autonomy): string {
  const words = esc(t(a.ended ? 'cg.auto.ended' : 'cg.auto.on'))
  return `<span class="auto${a.ended ? ' end' : ''}" title="${words}">${a.ended ? CLOCK : GO}${words}</span>`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** When it was given, local time: `24 Dec, 10:38`. */
export function sinceText(ms: number): string {
  const d = new Date(ms)
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${formatTime(ms)}`
}

/** The box beside a card with the pointer on it. */
export function hoverHtml(a: Autonomy): string {
  const rows = ([['may', a.may], ['asks', a.asks], ['until', a.until], ['since', sinceText(a.since)]] as const)
    .map(([key, value]) => (value === null ? '' : `<dt>${esc(t(`cg.auto.${key}`))}</dt><dd>${esc(value)}</dd>`)).join('')
  return `<div class="hov${a.ended ? ' end' : ''}"><b>${a.ended ? CLOCK : GO}${esc(t(a.ended ? 'cg.auto.headEnded' : 'cg.auto.head'))}</b><dl>${rows}</dl></div>`
}

export type Rect = { top: number; bottom: number; left: number; right: number }
/** Where a card's box goes, in screen pixels: below it and from its left edge, unless that is cut and the other way has more room. */
export function sideOf(card: Rect, box: { w: number; h: number }, free: Rect): { up: boolean; left: boolean } {
  return {
    up: card.bottom + box.h > free.bottom && card.top - free.top > free.bottom - card.bottom,
    left: card.left + box.w > free.right && card.right - free.left > free.right - card.left,
  }
}

/** The pill, on the Canvas and in the panel. */
export const PILL_CSS: string = `
:root { --cg-auto: #22b8cf; --auto-ink: color-mix(in oklab, var(--cg-auto) 78%, var(--sg-fg)); }
.auto { margin-left: auto; flex: none; display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px 0 6px; border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--auto-ink); border: 1px solid color-mix(in oklab, var(--cg-auto) 55%, transparent); background: color-mix(in oklab, var(--cg-auto) 16%, transparent); }
.auto svg { width: 13px; height: 13px; }
.auto.end { color: var(--sg-muted-fg); border: 1px dashed var(--sg-border); background: none; }
`

/** The Canvas's card. It stands before the state marks' styles, so that a working and a chosen card keep their border. */
export const CARD_CSS: string = `
.node.autonomous { background: color-mix(in oklab, var(--cg-auto) 17%, var(--sg-card)); }
.node.autonomous:not(.s-working, :hover) { border-color: color-mix(in oklab, var(--cg-auto) 60%, var(--sg-border)); }
.node.worker.autonomous:where(:not(:hover)) { border-top-color: var(--eng, color-mix(in oklab, var(--cg-auto) 60%, var(--sg-border))); }
.world.far .auto { font-size: 0; gap: 0; padding: 0 5px; height: 34px; margin-block: -10px -6px; }
.world.far .auto svg { width: 24px; height: 24px; }
/* Hidden, never without a size: app.ts measures it to choose its side. --cg-inv undoes the zoom when the view is far. */
.hov { position: absolute; left: -1px; top: calc(100% + 8px); width: 320px; padding: 10px 12px; border-radius: 10px; background: var(--sg-card); border: 1px solid var(--sg-border); box-shadow: 0 10px 26px rgba(0,0,0,.45); font-size: 12.5px; visibility: hidden; pointer-events: none; transform: scale(var(--cg-inv, 1)); transform-origin: 0 0; }
.hov.left { left: auto; right: -1px; transform-origin: 100% 0; }
/* Above, it clears the chosen card's Close terminal, which stands 13px over the edge. */
.hov.up { top: auto; bottom: calc(100% + 18px); transform-origin: 0 100%; }
.hov.up.left { transform-origin: 100% 100%; }
.node:hover > .hov { visibility: visible; }
.stage.drag .hov { visibility: hidden; }
.node:has(> .hov):hover { z-index: 6; }
.hov b { display: flex; gap: 6px; align-items: center; font-size: 13px; color: var(--auto-ink); margin-bottom: 6px; }
.hov.end b { color: var(--sg-muted-fg); }
.hov b svg { width: 14px; height: 14px; }
.hov dl { margin: 0; display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 3px 8px; }
.hov dt { color: var(--sg-muted-fg); }
.hov dd { margin: 0; overflow-wrap: anywhere; }
`
