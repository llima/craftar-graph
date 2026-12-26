// Craftar Graph's side panel: its own styles, over the ones it shares with the Canvas (canvas/feed-styles.ts). Drawn for
// 320 px first. The colours are Orca's theme variables, which it changes live; the header follows craftar for Orca's.
// This file is ours (not ported from Swarm Graph).

import { FEED_CSS, ICON_CSS, TABS_CSS, TONES_CSS } from './canvas/feed-styles'
import { PILL_CSS } from './canvas/autonomy-view'
import { MARK_CSS } from './canvas/marks'

export const PANEL_CSS = `
:root {
  --sg-bg: var(--orca-background);
  --sg-fg: var(--orca-foreground);
  --sg-card: var(--orca-card);
  --sg-muted-fg: var(--orca-muted-foreground);
  --sg-border: var(--orca-border, rgba(127, 127, 127, .35));
  --sg-accent: var(--orca-accent);
  --sg-ring: var(--orca-ring, #6b8afd);
${TONES_CSS}
  --mono: "JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
}
html.dark { color-scheme: dark; }
/* On a light page the orange is darker, so that small text in it reads. */
html.light { color-scheme: light; --sg-attn: color-mix(in oklab, #c45f00 88%, var(--sg-fg)); }
* { box-sizing: border-box; }
/* The page paints nothing, so the side bar Orca draws behind it shows through, as in its own tabs. */
html, body { background: transparent; height: 100%; margin: 0; }
body { color: var(--sg-fg); font: 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased; overflow: hidden; }
button { font: inherit; color: inherit; cursor: pointer; }
button:focus-visible { outline: 2px solid var(--sg-ring); outline-offset: 1px; }
button:disabled { opacity: .5; cursor: default; }
${TABS_CSS}
${ICON_CSS}
${FEED_CSS}
${MARK_CSS}
${PILL_CSS}
/* On a light page the pill's words are darker too. */
html.light { --auto-ink: color-mix(in oklab, #0b7285 88%, var(--sg-fg)); }
.shell { height: 100vh; display: flex; flex-direction: column; min-width: 0; }
.shell > * { flex: none; }
.shell > header { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 10px 12px; border-bottom: 1px solid var(--sg-border); }
.logo { width: 20px; height: 20px; flex: none; }
h1 { margin: 0; flex: 1 1 0; min-width: 0; font: 800 14px/1.45 var(--mono); letter-spacing: -.04em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.icon-btn { width: 26px; height: 26px; flex: none; display: grid; place-items: center; padding: 0; border-radius: 6px; border: 1px solid var(--sg-border); background: var(--orca-secondary); color: var(--sg-fg); }
.icon-btn:hover:not(:disabled) { background: var(--sg-accent); }
.icon-btn svg { width: 14px; height: 14px; }
.say { max-height: 25vh; overflow-y: auto; padding: 8px 12px; font-size: 13px; border-bottom: 1px solid var(--sg-border); overflow-wrap: anywhere; }
.say.bad { color: var(--sg-attn); }
.tabs { padding: 10px 12px 0; }
.vtabs { width: fit-content; }
.vtab { font-size: 13px; }
@media (max-width: 260px) { .vtab { padding: 4px 9px; } }
.shell > .list { flex: 1 1 0; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 0 2px 24px 12px; display: flex; flex-direction: column; gap: 10px; scrollbar-gutter: stable; scrollbar-width: thin; }
.list > * { flex: none; min-width: 0; }
.none { margin: 32px 0; text-align: center; color: var(--sg-muted-fg); }
.entry.wt > :last-child { display: block; }
.entry.wt .who, .entry.wt .why { white-space: normal; overflow-wrap: anywhere; }
.entry.wt .path { font-family: var(--sg-mono, ui-monospace, monospace); font-size: 11.5px; }
.entry .wdot { width: 8px; height: 8px; border-radius: 50%; margin-top: 6px; justify-self: center; }
.wdot.risk { background: var(--sg-attn); } .wdot.ready { background: var(--sg-ok); } .wdot.active { background: var(--sg-ring); } .wdot.idle { background: var(--sg-muted-fg); }
.tag { display: inline-block; margin-left: 6px; padding: 0 6px; border: 1px solid var(--sg-border); border-radius: 999px; font-size: 11px; font-weight: 500; color: var(--sg-muted-fg); }
.wnote { margin: 0 2px; font-size: 12px; color: var(--sg-muted-fg); }
.sec .wsize { font-weight: 500; color: var(--sg-muted-fg); white-space: nowrap; }
.card { padding: 10px 12px; min-width: 0; }
/* A question wraps, and a word with no break in it never widens the page. */
.c-title, .c-note, .dg li { overflow-wrap: anywhere; }
.dg li:not(.muted) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.muted { color: var(--sg-muted-fg); }
.c-top { flex-wrap: wrap; row-gap: 4px; }
.c-type, .c-at { flex: none; }
.c-where { order: 2; flex: 1 1 100%; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.c-from { order: 3; max-width: 100%; }
.c-from b { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.c-from > span { flex: none; }
/* An entry: its name, then its state on the same line when both fit, else below it. */
.entry { grid-template-columns: 44px 16px minmax(0, 1fr); align-items: start; }
.entry:last-child { border-bottom: 0; }
.entry time { white-space: nowrap; font-size: 12px; line-height: 20px; }
.entry .sicon { align-self: start; margin-top: 2px; }
.entry > :last-child { min-width: 0; display: flex; flex-wrap: wrap; column-gap: 6px; }
.entry .who, .entry .muted { display: block; max-width: 100%; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.entry .muted { font-size: 13px; line-height: 20px; }
.entry .muted.held { color: var(--sg-attn); }
button.entry { width: calc(100% + 12px); margin: 0 -6px; padding: 8px 6px; text-align: left; border-width: 0 0 1px; background: transparent; border-radius: 0; }
button.entry:hover { background: color-mix(in oklab, var(--sg-fg) 5%, transparent); }
button.entry[aria-pressed="true"] { background: var(--sg-accent); border-radius: 8px; border-color: transparent; }
button.entry.autonomous, button.entry.autonomous[aria-pressed="true"] { background: color-mix(in oklab, var(--cg-auto) 17%, var(--sg-card)); border-radius: 8px; }
.entry .auto { margin: 0; height: 20px; font-size: 11.5px; padding: 0 7px 0 5px; }
/* As on a Canvas seen from far: the drawing alone, its words in its title. */
@media (max-width: 259px) { .entry .auto { font-size: 0; gap: 0; padding: 0 5px; } }
button.sec { border: 0; background: transparent; padding: 2px 0; width: 100%; text-align: left; align-items: center; }
button.sec::after { content: ''; width: 6px; height: 6px; margin: 0 4px 0 auto; flex: none; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(-45deg); }
button.sec[aria-expanded="true"]::after { transform: translateY(-2px) rotate(45deg); }
.list > .card:has(> button.entry) { gap: 0; padding-block: 4px; }
.list > .card:has(> .entry) { gap: 0; padding-block: 4px; }
.more { padding: 8px 0 12px; border-bottom: 1px solid color-mix(in oklab, var(--sg-line) 50%, transparent); }
.more:last-child { border-bottom: 0; }
.more dl { margin: 0; display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 10px; font-size: 13px; }
.more dt { color: var(--sg-muted-fg); }
.more dd { margin: 0; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; }
.more .open { margin-top: 10px; padding: 4px 12px; font-size: 13px; border-radius: 6px; border: 1px solid var(--sg-border); background: var(--orca-secondary); }
.more .open:hover { background: var(--sg-accent); }
@media (max-width: 379px) { .dg { grid-template-columns: minmax(0, 1fr); } .c-from > span { display: none; } }
@media (max-width: 259px) { .sec { font-size: 12px; letter-spacing: .03em; gap: 6px; } button.sec { white-space: nowrap; } .more dl { grid-template-columns: minmax(0, 1fr); gap: 0; } .more dd { margin-bottom: 6px; } }
/* With room, the Canvas's own measures: one line for a card's top and for an entry. */
@media (min-width: 520px) {
  .shell > .list { padding-inline: 24px 13px; gap: 12px; }
  .shell > header, .say { padding-inline: 24px; }
  .tabs { padding: 12px 24px 0; }
  .card { padding: 12px 16px; }
  .c-top { flex-wrap: nowrap; }
  .c-where { order: 0; flex: 0 1000 auto; min-width: 64px; }
  .c-from { order: 0; }
  .c-at { order: 4; }
  .entry { grid-template-columns: 52px 16px minmax(0, 1fr); gap: 12px; }
  .entry time { font-size: 13px; }
  .entry > :last-child { flex-wrap: nowrap; }
  .entry .who { flex: 0 1 auto; max-width: 60%; }
  .entry .muted { flex: 1 1 0; min-width: 0; font-size: 14px; }
}
/* A Waiting for you card that opens its agent's terminal, and the line of one that cannot */
.card.go { cursor: pointer; transition: border-color .12s, background .12s; }
.card.go:hover { border-color: color-mix(in oklab, var(--sg-attn) 55%, var(--sg-border)); background: color-mix(in oklab, var(--sg-attn) 6%, transparent); }
.card.go:focus-visible { outline: 2px solid var(--sg-ring); outline-offset: 2px; }
.card .c-go { margin: 6px 0 0; font-size: 12px; color: var(--sg-muted-fg); }
.card.go:hover .c-go, .card.go:focus-visible .c-go { color: var(--sg-attn); }
@media (prefers-reduced-motion: reduce) { .card.go { transition: none; } }
`
