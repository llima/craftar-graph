// The mark of an agent's state, the one place it is drawn: cards, worktree headers, Feed, Tasks, Groups, the drawer and
// the legend all take it from here. As Orca's sidebar marks them: a yellow ring that turns, a green check, an orange
// bubble; a still dashed ring waits for its workers. Each has its own shape, so none is told by colour alone.

import type { Look } from './model'

/** `idle`: nothing runs and nothing finished (a paused bot, a subagent that waits). */
export type Mark = Look | 'idle'

const YELLOW = '#e5b93c', GREEN = '#35b46a', ORANGE = '#f08a24'
const svg = (name: Mark, paint: string, shape: string): string => `<svg class="mk mk-${name}" viewBox="0 0 24 24" aria-hidden="true" ${paint} stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`

const MARKS: Record<Mark, string> = {
  working: svg('working', `fill="none" stroke="${YELLOW}"`, '<path d="M12 3a9 9 0 1 1-9 9"/>'),
  done: svg('done', `fill="none" stroke="${GREEN}"`, '<circle cx="12" cy="12" r="9.5" stroke-width="2"/><path d="M7.5 12.5l3 3 6-6.5"/>'),
  needs: svg('needs', `fill="${ORANGE}" stroke="${ORANGE}"`, '<path d="M4 4.5h16v12H10l-5 4z"/><path d="M12 7.5v3.5M12 14v.01" stroke="#1c1917" stroke-width="2.4"/>'),
  waits: svg('waits', `fill="none" stroke="${YELLOW}"`, '<circle cx="12" cy="12" r="9" stroke-width="2.6" stroke-linecap="butt" stroke-dasharray="4.4 5.02"/>'),
  idle: svg('idle', 'fill="none" stroke="currentColor"', '<circle cx="12" cy="12" r="6" stroke-width="2"/>'),
}

export const mark = (state: Mark): string => MARKS[state]

/** The same mark as an element, for the drawer, which writes no markup of its own. The markup is one of the five above. */
export function markNode(state: Mark): Node {
  const box = document.createElement('template')
  box.innerHTML = MARKS[state]
  return box.content
}

/** The endless animations a redraw would start over. */
const ENDLESS = new Set(['cg-spin', 'breathe'])

/** Puts every endless animation on the page's own clock, so that a mark drawn again goes on where the old one was. */
export function keepPhase(): void {
  for (const a of document.getAnimations?.() ?? []) {
    if (ENDLESS.has((a as CSSAnimation).animationName) && a.startTime !== 0) a.startTime = 0
  }
}

export const MARK_CSS: string = `
@keyframes cg-spin { to { transform: rotate(360deg); } }
.mk { width: 15px; height: 15px; flex: none; display: inline-block; vertical-align: -3px; overflow: visible; }
.legend .mk { width: 17px; height: 17px; }
.mk-working { animation: cg-spin 1.4s linear infinite; }
.mk-idle { color: var(--sg-muted-fg); }
/* On a card it stands before the name, large enough to read at a first zoom of a quarter. */
.ntop .mk { width: 26px; height: 26px; }
.z-agent .ntop .mk { width: 24px; height: 24px; }
.z-worker .ntop .mk { width: 22px; height: 22px; }
.ntop { align-items: center; }
/* Seen from far, marks and state borders grow; the row keeps its height, so nothing moves. */
.world.far .ntop .mk { width: 40px; height: 40px; margin: -10px 0 -4px; }
.world.far .z-agent .ntop .mk { margin-top: -12px; }
.world.far .z-worker .ntop .mk { margin-top: -14px; }
.world.far .node.z-sub .ntop .mk { width: 34px; height: 34px; margin: -9px 0 -5px; }
.world.far .strip .mk { width: 24px; height: 24px; margin: -5px 0; }
.world.far .node.s-working { box-shadow: 0 0 0 2px color-mix(in oklab, ${YELLOW} 50%, var(--sg-border)); }
.world.far .node.needs { box-shadow: 0 0 0 5px var(--sg-attn); }
/* Working: the mark's yellow on the border, quieter than needs you. */
.node.s-working { border-color: color-mix(in oklab, ${YELLOW} 50%, var(--sg-border)); }
.node.worker.s-working { border-top-color: var(--eng, color-mix(in oklab, ${YELLOW} 50%, var(--sg-border))); }
.node.s-working:hover { border-color: var(--sg-muted-fg); }
.node.sel:not(.needs) { border-color: var(--sg-fg); }
.c-type .mk, .dock .dk-g .mk { margin-right: 5px; }
.dock small.run { color: var(--sg-muted-fg); }
.chat .ch .stb i { width: auto; height: auto; border-radius: 0; background: none; display: inline-flex; }
.chat .ch .stb.working i, .chat .ch .stb.needs i { background: none; }
@media (prefers-reduced-motion: reduce) { .mk-working, .ln.run b, .nlines .ln.run:first-child b { animation: none; } }
`
