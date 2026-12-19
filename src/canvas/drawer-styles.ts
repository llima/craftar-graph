// What the drawer adds to the mockup's styles (styles.ts holds the mockup's .chat rules, unchanged): a message keeps
// its line breaks, the error and read time lines, the strip Orca's floating button covers, and no slide for a person who asks for reduced motion.

// Orca draws its floating workspace button over the page, 36 px wide and high, by default 24 px from the window's right
// edge and 72 px from its bottom; how high that is in the drawer depends on Orca's own bars. So the row below the reply
// box and the error line leave a strip free at their right, and the box itself spans the drawer and ends above the button.
const KEPT_FREE = 76
const SIDE = 16
const BOTTOM = 14
/** From the box to the drawer's end: the button's 72 + 36 px and 8 px of air. The 8 px gap of .compose is part of it. */
const BELOW_BOX = 116

export const DRAWER_CSS: string = `
.chat .msg { white-space: pre-wrap; overflow-wrap: anywhere; }
.chat .compose { padding: 12px ${SIDE}px ${BOTTOM}px; }
.chat .crow { align-items: flex-start; box-sizing: border-box; min-height: ${BELOW_BOX - BOTTOM - 8}px; padding-right: ${KEPT_FREE - SIDE}px; }
.chat .send:hover { background: var(--sg-fg); }
.chat .err { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 ${KEPT_FREE}px 12px 16px; color: var(--sg-attn); font-size: 12px; }
.chat .err .again { flex: none; }
.chat .readat { padding: 0 16px 6px; font-size: 11px; color: var(--sg-muted-fg); }
@media (prefers-reduced-motion: reduce) { .chat { transition: none; } .chat details.tools summary::before { transition: none; } }
`
