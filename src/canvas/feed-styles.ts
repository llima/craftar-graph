// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The styles the Canvas and the side panel share: the tabs, the engine marks, and the Feed's headings, cards and entries.
// The Canvas's sheet (styles.ts) takes each piece in its old place; the panel adds its own (panel-styles.ts).

/** The colours made from the others, for a `:root`. */
export const TONES_CSS = `  --sg-region: color-mix(in oklab, var(--sg-fg) 4.5%, var(--sg-bg));
  --sg-attn: color-mix(in oklab, #f08a24 86%, var(--sg-fg));
  --sg-bad: color-mix(in oklab, #e5484d 86%, var(--sg-fg));
  --sg-ok: color-mix(in oklab, #35b46a 86%, var(--sg-fg));
  --sg-line: color-mix(in oklab, var(--sg-muted-fg) 45%, transparent);`

/** The tabs. */
export const TABS_CSS = `.vtabs { display: flex; gap: 2px; padding: 3px; border-radius: 10px; border: 1px solid var(--sg-border); background: color-mix(in oklab, var(--sg-fg) 2%, var(--sg-bg)); }
.vtab { border: 0; background: transparent; color: var(--sg-muted-fg); font-size: 13px; font-weight: 500; padding: 4px 12px; border-radius: 7px; cursor: pointer; white-space: nowrap; display: inline-flex; gap: 6px; align-items: center; }
.vtab:hover { color: var(--sg-fg); }
.vtab.on { color: var(--sg-fg); background: var(--sg-accent); font-weight: 600; }
.vtab i { font-style: normal; font-size: 11px; color: var(--sg-attn); font-weight: 700; }`

/** An engine's mark. */
export const ICON_CSS = `.sicon { width: 24px; height: 24px; flex: none; display: block; }
img.sicon.kiro { border-radius: 4px; }`

/** The Feed. */
export const FEED_CSS = `.sec { font-size: 13px; font-weight: 650; letter-spacing: .06em; text-transform: uppercase; color: var(--sg-muted-fg); margin: 16px 0 0; display: flex; gap: 8px; align-items: baseline; }
.sec .n { color: var(--sg-attn); }
.card { background: var(--sg-card); border: 1px solid var(--sg-border); border-radius: 12px; padding: 12px 16px; display: flex; flex-direction: column; gap: 8px; }
.card.needs { border-color: var(--sg-attn); box-shadow: 0 0 0 1px var(--sg-attn); }
.c-top { display: flex; gap: 10px; align-items: center; font-size: 12.5px; color: var(--sg-muted-fg); white-space: nowrap; min-width: 0; }
.c-type { font-weight: 600; color: var(--sg-fg); }
.c-type.attn { color: var(--sg-attn); }
.c-from { display: inline-flex; gap: 6px; align-items: center; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.c-from .sicon { width: 16px; height: 16px; }
.c-from b { color: var(--sg-fg); font-weight: 600; }
.c-at { margin-left: auto; font-variant-numeric: tabular-nums; }
.c-title { margin: 0; font-size: 15px; font-weight: 650; }
.c-q { margin: 0; font-size: 15px; line-height: 1.45; }
.c-opts { display: flex; flex-wrap: wrap; gap: 6px; }
.c-opt { font-size: 13px; padding: 4px 10px; border-radius: 8px; border: 1px solid var(--sg-border); }
.c-opt .rec { margin-left: 6px; color: var(--sg-muted-fg); font-size: 12px; }
.c-k { color: var(--sg-muted-fg); margin-right: 6px; }
.c-note { margin: 0; font-size: 14px; line-height: 1.45; }
.c-ro { font-size: 12.5px; color: var(--sg-muted-fg); }
.c-score { display: flex; gap: 24px; }
.c-score div { display: flex; flex-direction: column; }
.c-score b { font-size: 20px; font-weight: 650; }
.c-score span { font-size: 12px; color: var(--sg-muted-fg); }
.c-score .ok b { color: var(--sg-ok); }
.c-score .bad b { color: var(--sg-bad); }
.dg { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 24px; }
.dg h5 { margin: 0 0 4px; font-size: 12.5px; color: var(--sg-muted-fg); font-weight: 600; }
.dg ul { margin: 0; padding: 0; list-style: none; font-size: 13.5px; display: flex; flex-direction: column; gap: 3px; }
.dg li .w { color: var(--sg-muted-fg); margin-left: 6px; }
.dg li .w.attn { color: var(--sg-attn); }
.entry { display: grid; grid-template-columns: 52px 22px minmax(0, 1fr); gap: 8px; align-items: baseline; padding: 8px 0; border-bottom: 1px solid color-mix(in oklab, var(--sg-line) 50%, transparent); font-size: 14px; }
.entry time { color: var(--sg-muted-fg); font-variant-numeric: tabular-nums; font-size: 13px; }
.entry .sicon { width: 16px; height: 16px; align-self: center; }
.entry .who { font-weight: 600; margin-right: 6px; }
.entry .muted { color: var(--sg-muted-fg); }`
