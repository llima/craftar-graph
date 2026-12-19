// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/styles.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The left dock's styles: its frame, title and body follow Swarm Graph's, in the mockup's colours and type (styles.ts holds the mockup's own rules, unchanged).

export const DOCK_CSS: string = `
/* In a narrow window the header's numbers give way, last one first and whole, so the five buttons stay on screen. */
#kpis { flex: 0 1 auto; min-width: 0; }
.kpis { flex-wrap: wrap; gap: 12px 32px; height: 27px; overflow: hidden; }
.navs, .acts, .vtabs { flex: none; }
@media (max-width: 760px) { .bar { gap: 16px; } }
/* A project frame's header: the mockup's one line, above its tiles; counts that do not fit beside the name go below it, in a taller header (model.ts). */
.region.project .rhead { top: 0; height: 62px; flex-wrap: wrap; align-content: center; row-gap: 0; }
.region.project.two .rhead { height: 78px; }
.region.project .rname { max-width: calc(100% - 42px); line-height: 1.25; overflow: hidden; text-overflow: ellipsis; }
.region.project .rmeta { max-width: 100%; line-height: 1.4; overflow: hidden; text-overflow: ellipsis; }
/* A worktree's header: the run's name gives way first, then the host, then the branch, whose title says the run too. */
.wthead .wtb { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.wthead .runtag { flex: 0 1000000000 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.wthead .hostchip { flex: 0 100000 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
/* A card's console, from the bottom up: a line that does not fit whole wraps into a column out of sight, never cut. The empty first item lets
   the newest line wrap too; with less than two rows of room a message takes one. */
.nlog { container-type: size; }
.nlines::before { content: ''; width: 100%; height: 0; margin-top: -2px; flex: none; }
@container (height < 2lh) { .nlines .ln.say span, .nlines .ln.ask span { -webkit-line-clamp: 1; } }
.nlines { flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column-reverse; flex-wrap: wrap; align-content: flex-start; row-gap: 2px; }
.nlines .ln { width: 100%; margin-top: 0 !important; }
.nlines .ln.run:last-child b { color: var(--sg-muted-fg); animation: none; }
.nlines .ln.run:first-child b { color: var(--sg-fg); animation: breathe 1.6s ease-in-out infinite; }
/* A subagent: the mockup's worker card, smaller, with its task in place of a console. */
.node.worker.z-sub { width: 200px; height: 88px; padding: 6px 10px; gap: 3px; border-top-width: 2px; border-radius: 10px; }
.z-sub .ntop { gap: 7px; }
.ntop .mk { flex: none; }
.node.z-sub .ntop .mk { width: 20px; height: 20px; }
.node.z-sub .ntitle { font-size: 13px; }
.stask { flex: 1; min-height: 0; font-size: 11.5px; line-height: 14px; color: var(--sg-muted-fg); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
.node.z-sub .nmeta { font-size: 11px; }
.sage { margin-left: auto; }
/* A feed card's project and branch give way first, then who asks, never its time. */
.c-top .c-type, .c-top .c-at { flex: none; }
.c-top .c-where { flex-shrink: 1000; min-width: 64px; overflow: hidden; text-overflow: ellipsis; }
/* The No activity row: a name too long for it ends in an ellipsis inside its chip, and +N says what did not fit. */
.idlec { min-width: 0; }
.idlec b { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.idlel, .idlec i, .idlem { flex: none; }
.idlem { font-size: 13px; font-weight: 650; color: var(--sg-muted-fg); }
.ibtn.on { background: var(--sg-accent); color: var(--sg-fg); }
.dock { position: fixed; left: 0; bottom: 0; width: min(380px, 100vw); z-index: 25; display: none; flex-direction: column; background: var(--sg-card); border-right: 1px solid var(--sg-border); box-shadow: 18px 0 40px rgba(0,0,0,.35); }
.dock.show { display: flex; }
body:has(.chat.show) .dock { width: max(240px, min(380px, calc(100vw - 440px))); }
.dock-h { display: flex; align-items: center; gap: 8px; padding: 14px 12px 8px 24px; }
.dock-h h2 { margin: 0; flex: 1; min-width: 0; font-size: 15px; font-weight: 650; }
.dock-b { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 24px 32px; overflow-wrap: anywhere; }
.dock h3, .dock h4 { margin: 0; font-size: 14px; font-weight: 650; }
.dock .dk-h, .dock h4 { margin: 18px 0 4px; font-size: 13px; color: var(--sg-muted-fg); }
.dock .dk-s { padding: 10px 0; border-bottom: 1px solid var(--sg-border); }
.dock p { margin: 4px 0 0; font-size: 13.5px; }
.dock .dk-none { margin: 8px 0; font-size: 13px; color: var(--sg-muted-fg); }
.dock ul { margin: 6px 0 0; padding-left: 18px; font-size: 13.5px; }
.dock small { display: block; margin-top: 3px; font-size: 12px; color: var(--sg-muted-fg); }
.dock small.attn { color: var(--sg-attn); }
.dock .dk-a { display: flex; align-items: center; gap: 8px; }
.dock .dk-a .sicon { width: 18px; height: 18px; }
.dock .dk-w { display: grid; grid-template-columns: 1fr 120px 44px; align-items: center; column-gap: 8px; margin-top: 8px; font-size: 13px; }
.dock .dk-w .bar2 { margin: 0; }
.dock .dk-w b { text-align: right; font-variant-numeric: tabular-nums; }
.dock .dk-w small { grid-column: 1 / -1; }
.dock .dk-r { display: grid; grid-template-columns: 1fr auto; column-gap: 12px; padding: 7px 0; border-bottom: 1px solid var(--sg-border); font-size: 13.5px; }
.dock .dk-r span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dock .dk-r b { font-variant-numeric: tabular-nums; }
.dock .dk-r small { grid-column: 1 / -1; }
.dock .dk-k { margin-top: 18px; }
.dock .dk-k summary { cursor: pointer; font-size: 13px; color: var(--sg-muted-fg); }
.dock .dk-g { display: grid; grid-template-columns: 30px 1fr auto; align-items: center; column-gap: 10px; width: 100%; margin: 0 0 6px; padding: 9px 12px; text-align: left; border: 1px solid var(--sg-border); border-radius: 9px; background: transparent; cursor: pointer; }
.dock .dk-g:disabled { cursor: default; opacity: .55; }
.dock .dk-g:enabled:hover { background: var(--sg-accent); }
.dock .dk-g b { grid-column: 2; font-weight: 600; }
.dock .dk-g small { grid-column: 2 / -1; }
.ibtn:focus-visible, .dock button:focus-visible, .dock summary:focus-visible { outline: 2px solid var(--sg-ring); outline-offset: 2px; }
`
