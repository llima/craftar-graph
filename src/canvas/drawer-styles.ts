// What the drawer adds to the mockup's styles (styles.ts holds the mockup's .chat rules, unchanged): a message keeps
// its line breaks, the error and read time lines, and no slide for a person who asks for reduced motion.

export const DRAWER_CSS: string = `
.chat .msg { white-space: pre-wrap; overflow-wrap: anywhere; }
.chat .send:hover { background: var(--sg-fg); }
.chat .err { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 16px 12px; color: var(--sg-attn); font-size: 12px; }
.chat .err .again { flex: none; }
.chat .readat { padding: 0 16px 6px; font-size: 11px; color: var(--sg-muted-fg); }
@media (prefers-reduced-motion: reduce) { .chat { transition: none; } .chat details.tools summary::before { transition: none; } }
`
