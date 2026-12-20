// What the drawer adds to the mockup's styles (styles.ts holds the mockup's .chat rules, unchanged): a message keeps
// its line breaks, the question form, the error and read time lines, the strip Orca's floating button covers, and no slide for a person who asks for reduced motion.

// Orca draws its floating workspace button over the page, 36 px wide and high, by default 24 px from the window's right
// edge and 72 px from its bottom; how high that is in the drawer depends on Orca's own bars. So the row below the reply
// box and the error line leave a strip free at their right, and the box itself spans the drawer and ends above the button.
const KEPT_FREE = 76
const SIDE = 16
const BOTTOM = 14
/** From the box to the drawer's end: the button's 72 + 36 px and 8 px of air. The 8 px gap of .compose is part of it. */
const BELOW_BOX = 116

export const DRAWER_CSS: string = `
.chat { max-width: 100%; }
.chat .msg { white-space: pre-wrap; overflow-wrap: anywhere; }
/* A message of the conversation, as Markdown: its blocks, its code in the Canvas's mono font, and a wide table or code
   block that scrolls sideways inside itself, never the drawer. */
.chat .msg.md { white-space: normal; min-width: 0; }
/* An agent's message takes the column's whole width, so its code, tables and rules reach the edge its text does. */
.chat .msg.md.a { align-self: stretch; max-width: 100%; }
.chat .md > * { margin: 0 0 8px; }
.chat .md > :last-child, .chat .md li > :last-child { margin-bottom: 0; }
.chat .md h1, .chat .md h2, .chat .md h3 { font-size: 14.5px; font-weight: 650; line-height: 1.35; }
.chat .md h4, .chat .md h5, .chat .md h6 { font-size: 13.5px; font-weight: 600; }
.chat .md ul, .chat .md ol { padding-left: 20px; }
.chat .md li + li { margin-top: 3px; }
.chat .md li > ul, .chat .md li > ol { margin: 3px 0 0; }
.chat .md li > p, .chat .md li > pre, .chat .md li > .mdt, .chat .md li > blockquote { margin: 4px 0; }
.chat .md code { font-family: var(--sg-mono); font-size: 12.5px; padding: 1px 4px; border-radius: 4px; background: color-mix(in oklab, var(--sg-fg) 9%, transparent); }
.chat .md pre { max-width: 100%; overflow-x: auto; padding: 8px 10px; border: 1px solid var(--sg-border); border-radius: 8px; background: var(--sg-card); }
.chat .md pre code { display: block; width: max-content; padding: 0; background: none; font-size: 12px; line-height: 1.5; white-space: pre; overflow-wrap: normal; }
.chat .md blockquote { padding-left: 10px; border-left: 2px solid var(--sg-border); color: var(--sg-muted-fg); }
.chat .md hr { height: 0; border: 0; border-top: 1px solid var(--sg-border); }
.chat .md .mdt { max-width: 100%; overflow-x: auto; border: 1px solid var(--sg-border); border-radius: 8px; background: var(--sg-card); }
.chat .md table { min-width: 100%; border-collapse: collapse; font-size: 12.5px; overflow-wrap: normal; }
.chat .md th, .chat .md td { padding: 5px 9px; text-align: left; vertical-align: top; border-bottom: 1px solid var(--sg-border); }
.chat .md th + th, .chat .md td + td { border-left: 1px solid var(--sg-border); }
.chat .md th { font-weight: 600; white-space: nowrap; background: color-mix(in oklab, var(--sg-fg) 4%, transparent); }
.chat .md tbody tr:last-child td { border-bottom: 0; }
.chat .md .mdu { color: var(--sg-muted-fg); overflow-wrap: anywhere; }
.chat .md .mdi { font-style: italic; }
.chat .compose { padding: 12px ${SIDE}px ${BOTTOM}px; }
.chat .crow { align-items: flex-start; box-sizing: border-box; min-height: ${BELOW_BOX - BOTTOM - 8}px; padding-right: ${KEPT_FREE - SIDE}px; }
.chat .send:hover { background: var(--sg-fg); }
.chat .closeask { margin: 10px 14px 0; padding: 10px 12px; border: 1px solid #b5484a; border-radius: 8px; background: rgba(181, 72, 74, .12); font-size: 13px; line-height: 1.45; }
.chat .closeask b { display: block; margin-bottom: 4px; }
.chat .closeask p { margin: 0 0 8px; color: var(--sg-muted-fg); }
.chat .closeask .row { display: flex; gap: 8px; justify-content: flex-end; }
.chat .closeask .danger, .chat .closeask .danger:hover { background: #b5484a; border-color: #b5484a; color: #fff; }
.chat .closeask .tbtn:disabled { opacity: .5; cursor: default; }
.chat .err { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 ${KEPT_FREE}px 12px 16px; color: var(--sg-attn); font-size: 12px; }
/* The question form: as wide as the drawer, its own scroll, with room for an option in a low window too; its button stands in a row like the reply box's (.crow). */
.chat .ask { flex: 0 1 auto; min-height: 176px; max-height: 70%; display: flex; flex-direction: column; gap: 8px; border-top: 1px solid var(--sg-attn); padding: 12px ${SIDE}px ${BOTTOM}px; }
.chat .ask .crow { flex: none; }
/* With the question's text only, the reply box below needs the room; a line or two of the question stay in sight. */
.chat .ask:not(:has(.askq)) { min-height: 110px; }
.chat .ask:not(:has(.askq)) .crow { min-height: 0; }
.chat .ask .askb { overflow-y: auto; min-height: 0; display: flex; flex-direction: column; gap: 14px; }
.chat .sendq, .chat .sendq:hover { background: var(--sg-fg); color: var(--sg-bg); border-color: var(--sg-fg); font-weight: 600; }
.chat .sendq:disabled { opacity: .45; cursor: default; }
.chat .askq { border: 0; margin: 0; padding: 0; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.chat .askq legend { padding: 0 0 6px; font-size: 13.5px; font-weight: 600; overflow-wrap: anywhere; }
.chat .asko { display: flex; gap: 9px; align-items: flex-start; padding: 7px 10px; border: 1px solid var(--sg-border); border-radius: 9px; background: var(--sg-card); font-size: 13px; cursor: pointer; }
.chat .asko:hover { background: var(--sg-accent); }
.chat .asko:has(input:checked), .chat .asko:focus-within { border-color: var(--sg-ring); }
.chat .asko input { margin: 2px 0 0; flex: none; accent-color: var(--sg-ring); }
.chat .asko span { min-width: 0; overflow-wrap: anywhere; }
.chat .asko b { display: block; font-weight: 600; }
.chat .ask small { display: block; font-size: 12px; color: var(--sg-muted-fg); }
.chat .ask textarea { min-height: 40px; }
.chat .ask .askt { font-size: 13.5px; white-space: pre-wrap; overflow-wrap: anywhere; }
.chat .err .again { flex: none; }
.chat .readat { padding: 0 16px 6px; font-size: 11px; color: var(--sg-muted-fg); }
@media (prefers-reduced-motion: reduce) { .chat { transition: none; } .chat details.tools summary::before { transition: none; } }
`
