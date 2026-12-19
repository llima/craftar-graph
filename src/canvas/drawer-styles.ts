// What the drawer adds to the mockup's styles (styles.ts holds the mockup's .chat rules, unchanged): a message keeps
// its line breaks, the error and read time lines, the strip Orca's floating button covers, and no slide for a person who asks for reduced motion.

// Orca draws its floating workspace button over the page, 36 px wide and 24 px from the window's right edge by default, at
// a height that depends on Orca's own bars: so nothing to click or type in stands there in the drawer's lower part.
const KEPT_FREE = 76

export const DRAWER_CSS: string = `
.chat .msg { white-space: pre-wrap; overflow-wrap: anywhere; }
.chat .compose { padding-right: ${KEPT_FREE}px; }
.chat .send:hover { background: var(--sg-fg); }
.chat .err { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 ${KEPT_FREE}px 12px 16px; color: var(--sg-attn); font-size: 12px; }
.chat .err .again { flex: none; }
.chat .readat { padding: 0 16px 6px; font-size: 11px; color: var(--sg-muted-fg); }
@media (prefers-reduced-motion: reduce) { .chat { transition: none; } .chat details.tools summary::before { transition: none; } }
`
