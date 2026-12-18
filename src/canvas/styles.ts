// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The approved Canvas mockup (2026-12-18) ported to real data.
// Generated from the mockup's <style>, unchanged.

export const CSS = `
:root {
  --sg-bg: #18181a;
  --sg-fg: #ededed;
  --sg-card: #1f1f22;
  --sg-muted-fg: #9b9ba1;
  --sg-border: #2c2c30;
  --sg-accent: #2a2a2e;
  --sg-ring: #6b8afd;
  --sg-font: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --sg-mono: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  --sg-region: color-mix(in oklab, var(--sg-fg) 4.5%, var(--sg-bg));
  --sg-attn: color-mix(in oklab, #f08a24 86%, var(--sg-fg));
  --sg-bad: color-mix(in oklab, #e5484d 86%, var(--sg-fg));
  --sg-ok: color-mix(in oklab, #35b46a 86%, var(--sg-fg));
  --sg-line: color-mix(in oklab, var(--sg-muted-fg) 45%, transparent);
  --cg-run: color-mix(in oklab, #5b8def 80%, var(--sg-fg));
}
* { box-sizing: border-box; }
html { color-scheme: dark; }
html, body { margin: 0; height: 100%; overflow: hidden; background: var(--sg-bg); color: var(--sg-fg); font-family: var(--sg-font); font-size: 14px; line-height: 1.4; -webkit-font-smoothing: antialiased; }
button { font: inherit; color: inherit; }
.app { display: grid; grid-template-rows: auto auto 1fr; height: 100vh; }

/* top bar */
.bar { display: flex; align-items: center; gap: 32px; padding: 12px 16px 12px 24px; border-bottom: 1px solid var(--sg-border); min-width: 0; position: relative; z-index: 20; background: var(--sg-bg); }
.brand { font-size: 13px; font-weight: 650; letter-spacing: .08em; color: var(--sg-muted-fg); white-space: nowrap; }
.vtabs { display: flex; gap: 2px; padding: 3px; border-radius: 10px; border: 1px solid var(--sg-border); background: color-mix(in oklab, var(--sg-fg) 2%, var(--sg-bg)); }
.vtab { border: 0; background: transparent; color: var(--sg-muted-fg); font-size: 13px; font-weight: 500; padding: 4px 12px; border-radius: 7px; cursor: pointer; white-space: nowrap; display: inline-flex; gap: 6px; align-items: center; }
.vtab:hover { color: var(--sg-fg); }
.vtab.on { color: var(--sg-fg); background: var(--sg-accent); font-weight: 600; }
.vtab i { font-style: normal; font-size: 11px; color: var(--sg-attn); font-weight: 700; }
.kpis { display: flex; align-items: baseline; gap: 32px; flex: none; }
.kpi { display: flex; align-items: baseline; gap: 8px; white-space: nowrap; }
.kpi b { font-size: 24px; line-height: 1.1; font-weight: 650; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.kpi span { font-size: 13px; color: var(--sg-muted-fg); }
.kpi.attn b, .kpi.attn span { color: var(--sg-attn); }
.navs { display: flex; gap: 4px; margin-left: auto; }
.acts { display: flex; gap: 2px; padding-left: 12px; }
.ibtn { width: 32px; height: 32px; display: grid; place-items: center; border: 0; background: transparent; border-radius: 8px; cursor: pointer; color: var(--sg-muted-fg); }
.ibtn:hover { background: var(--sg-accent); color: var(--sg-fg); }
.ibtn svg { width: 16px; height: 16px; }

/* stage */
.mstrip { display: flex; align-items: center; gap: 6px; padding: 6px 16px 6px 24px; border-bottom: 1px solid var(--sg-border); background: var(--sg-bg); overflow-x: auto; position: relative; z-index: 19; scrollbar-width: none; }
.met { display: flex; align-items: center; gap: 7px; padding: 4px 12px 4px 5px; border: 1px solid var(--sg-border); border-radius: 9px; white-space: nowrap; flex: none; }
.met .mic { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 6px; background: rgba(255,255,255,.06); color: var(--sg-muted-fg); }
.met .mic svg { width: 14px; height: 14px; }
.met b { font-size: 13px; font-weight: 650; font-variant-numeric: tabular-nums; }
.met span:last-child { font-size: 12px; color: var(--sg-muted-fg); }
.met.na { border-style: dashed; }
.mstrip .since { margin-left: auto; padding-left: 12px; font-size: 12px; color: var(--sg-muted-fg); white-space: nowrap; }
.chat { position: fixed; right: 0; bottom: 0; width: 440px; z-index: 30; background: var(--sg-bg); border-left: 1px solid var(--sg-border); box-shadow: -18px 0 40px rgba(0,0,0,.35); display: flex; flex-direction: column; transform: translateX(105%); transition: transform .18s ease; }
.chat.show { transform: none; }
.chat .ch { display: flex; align-items: center; gap: 10px; padding: 14px 14px 12px 16px; border-bottom: 1px solid var(--sg-border); }
.chat .ch .sicon { width: 26px; height: 26px; }
.chat .ch .who { flex: 1; min-width: 0; }
.chat .ch .who b { display: block; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.chat .ch .who small { display: flex; gap: 8px; align-items: center; font-size: 12px; color: var(--sg-muted-fg); white-space: nowrap; overflow: hidden; }
.chat .ch .who .wtl { display: block; margin-top: 3px; font-family: var(--sg-mono); font-size: 11.5px; color: var(--sg-muted-fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.chat .ch .who .wtl::before { content: "⎇ "; color: var(--sg-muted-fg); }
.chat .ch .stb { display: inline-flex; align-items: center; gap: 5px; color: var(--sg-fg); }
.chat .ch .stb i { width: 7px; height: 7px; border-radius: 50%; background: var(--sg-muted-fg); }
.chat .ch .stb.working i { background: var(--sg-ok); } .chat .ch .stb.needs { color: var(--sg-attn); } .chat .ch .stb.needs i { background: var(--sg-attn); }
.chat .tbtn { height: 28px; padding: 0 10px; border-radius: 7px; border: 1px solid var(--sg-border); background: var(--sg-card); color: var(--sg-fg); font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; }
.chat .tbtn:hover { background: var(--sg-accent); }
.chat .tbtn svg { width: 13px; height: 13px; }
.chat .xbtn { width: 28px; padding: 0; justify-content: center; }
.chat .conv { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.chat .msg { max-width: 88%; font-size: 13.5px; line-height: 1.45; }
.chat .msg.u { align-self: flex-end; background: color-mix(in oklab, var(--sg-ring) 22%, var(--sg-card)); border: 1px solid color-mix(in oklab, var(--sg-ring) 35%, var(--sg-border)); padding: 8px 12px; border-radius: 12px 12px 4px 12px; }
.chat .msg.a { align-self: flex-start; }
.chat .msg.a.ask { border-left: 2px solid var(--sg-attn); padding-left: 10px; }
.chat .msg time { display: block; font-size: 11px; color: var(--sg-muted-fg); margin-top: 3px; }
.chat .msg.sent time::after { content: " · sent to the terminal"; }
.chat.is-chat .ch .who .wtl::before { content: none; }
.chat.is-chat .msg.sent time::after { content: " · sent to the chat"; }
.chat details.tools { align-self: stretch; border: 1px solid var(--sg-border); border-radius: 9px; background: var(--sg-card); font-size: 12px; }
.chat details.tools summary { cursor: pointer; padding: 6px 10px; color: var(--sg-muted-fg); list-style: none; display: flex; gap: 6px; align-items: center; }
.chat details.tools summary::before { content: "›"; display: inline-block; transition: transform .12s; }
.chat details.tools[open] summary::before { transform: rotate(90deg); }
.chat details.tools ul { list-style: none; margin: 0; padding: 0 10px 8px 22px; font-family: var(--sg-mono); font-size: 11.5px; color: var(--sg-muted-fg); }
.chat details.tools li { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 1px 0; }
.chat .compose { border-top: 1px solid var(--sg-border); padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 8px; }
.chat textarea { width: 100%; box-sizing: border-box; min-height: 64px; resize: vertical; border-radius: 9px; border: 1px solid var(--sg-border); background: var(--sg-card); color: var(--sg-fg); font: inherit; font-size: 13.5px; padding: 9px 11px; }
.chat textarea:focus { outline: none; border-color: var(--sg-ring); }
.chat .crow { display: flex; align-items: center; gap: 8px; }
.chat .crow .hint { flex: 1; font-size: 11.5px; color: var(--sg-muted-fg); }
.chat .send { background: var(--sg-fg); color: var(--sg-bg); border-color: var(--sg-fg); font-weight: 600; }
.chat .send:disabled { opacity: .45; cursor: default; }
.stage { position: relative; overflow: hidden; cursor: grab; }
.stage.drag { cursor: grabbing; }
.world { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.edges { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; z-index: 1; }
.edges path { fill: none; stroke: var(--sg-line); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
.edges path.run { stroke: var(--cg-run); stroke-width: 1.8; }
.edges path.hit { stroke: transparent; }
.edges circle { fill: var(--sg-muted-fg); }
.edges circle.run { fill: var(--cg-run); }
.region { position: absolute; border-radius: 16px; background: var(--sg-region); }
.rhead { position: absolute; left: 24px; top: 16px; right: 24px; display: flex; align-items: baseline; gap: 12px; white-space: nowrap; }
.rname { font-size: 24px; line-height: 1.1; font-weight: 700; letter-spacing: -.01em; }
.rmeta { font-size: 15px; color: var(--sg-muted-fg); }
.rmeta .attn { color: var(--sg-attn); font-weight: 600; }
.rmeta .run { color: var(--cg-run); }
.loose { position: absolute; font-size: 14px; color: var(--sg-muted-fg); white-space: nowrap; }

.node { position: absolute; z-index: 2; width: 400px; height: 316px; padding: 12px 14px 10px; border-radius: 12px; background: var(--sg-card); border: 1px solid var(--sg-border); cursor: pointer; display: flex; flex-direction: column; gap: 6px; }
.node:hover { border-color: var(--sg-muted-fg); }
.node.sel { border-color: var(--sg-fg); }
.node.needs { border-color: var(--sg-attn); box-shadow: 0 0 0 1px var(--sg-attn); }
.ntop { display: flex; align-items: flex-start; gap: 10px; min-width: 0; flex: none; }
.sicon { width: 24px; height: 24px; flex: none; display: block; }
img.sicon.kiro { border-radius: 4px; }
.ntitle { font-size: 17px; font-weight: 650; line-height: 1.3; letter-spacing: -.01em; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-width: 0; }
.nsub { display: flex; align-items: center; gap: 7px; font-size: 13.5px; min-width: 0; white-space: nowrap; flex: none; }
.state { font-weight: 600; flex: none; }
.what { color: var(--sg-muted-fg); overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.what::before { content: '· '; }
.mark { width: 10px; height: 10px; border-radius: 50%; flex: none; display: inline-block; background: transparent; box-shadow: inset 0 0 0 2px var(--sg-muted-fg); }
.s-working .mark { background: var(--sg-fg); box-shadow: none; animation: breathe 2.6s ease-in-out infinite; }
.s-watching .mark { background: var(--sg-muted-fg); box-shadow: none; }
.s-online .state, .s-waits .state { font-weight: 500; }
.s-done .state { color: var(--sg-muted-fg); font-weight: 500; }
.node.s-done { opacity: .62; }
.node.s-done:hover { opacity: 1; }
/* worker cards: smaller, engine colour stripe, link to the parent */
.node.worker { width: 360px; height: 290px; padding: 9px 13px 9px; gap: 5px; background: color-mix(in oklab, var(--sg-fg) 1.5%, var(--sg-card)); border-top: 3px solid var(--eng, var(--sg-border)); }
.node.worker.needs { border-top-color: var(--sg-attn); }
.e-codex { --eng: #10A37F; } .e-kiro { --eng: #8B5CF6; } .e-antigravity { --eng: #3186FF; } .e-copilot { --eng: color-mix(in oklab, var(--sg-fg) 70%, transparent); }
.wof { display: flex; justify-content: space-between; align-items: baseline; font-size: 11.5px; color: var(--sg-muted-fg); letter-spacing: .02em; flex: none; }
.wof .weng { color: var(--eng); font-weight: 600; }
.node.worker .ntop { gap: 8px; align-items: center; }
.node.worker .sicon { width: 20px; height: 20px; }
.node.worker .ntitle { font-size: 15.5px; }
.node.worker .nsub { font-size: 12.5px; }
.node.worker .nlog { font-size: 12.5px; line-height: 17px; padding: 6px 9px; }
.node.worker.s-done .nlog { color: var(--sg-fg); }
.node.worker .nlog { justify-content: flex-start; }
.node.worker .nlog .ln:first-child { margin-top: 0; }
/* Claude subagents (Task, Explore): a compact strip inside the parent card */
.subs { flex: none; display: flex; flex-direction: column; gap: 3px; padding: 5px 8px; border-radius: 8px; border: 1px dashed var(--sg-border); font-size: 12.5px; }
.sub { display: grid; grid-template-columns: 10px auto minmax(0, 1fr) auto; gap: 7px; align-items: center; white-space: nowrap; }
.sub .mark { width: 8px; height: 8px; }
.sub.s-working .mark { background: var(--sg-fg); box-shadow: none; animation: breathe 2.6s ease-in-out infinite; }
.sub b { font-weight: 600; }
.sub .sw { color: var(--sg-muted-fg); overflow: hidden; text-overflow: ellipsis; }
.sub i { font-style: normal; color: var(--sg-muted-fg); font-size: 11.5px; }
.sub.s-done b { color: var(--sg-muted-fg); }
.needs .mark { background: var(--sg-attn); box-shadow: none; animation: none; }
.needs .state { color: var(--sg-attn); }
@keyframes breathe { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }

.nlog { flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; gap: 2px; padding: 7px 10px; border-radius: 8px; background: color-mix(in oklab, var(--sg-fg) 4%, var(--sg-bg)); font-family: var(--sg-mono); font-size: 13.5px; line-height: 18px; }
.nlog .ln:first-child { margin-top: auto; }
.ln { display: grid; grid-template-columns: 11px minmax(0, 1fr) auto; column-gap: 6px; flex: none; }
.ln b { font-weight: 600; color: var(--sg-muted-fg); }
.ln span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ln em { font-style: normal; color: var(--sg-muted-fg); }
.ln i { font-style: normal; color: var(--sg-muted-fg); }
.ln.say { color: var(--sg-fg); }
.ln.say span, .ln.ask span { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
.ln.tool { color: color-mix(in oklab, var(--sg-fg) 72%, var(--sg-bg)); }
.ln.ask { color: var(--sg-muted-fg); }
.ln.run:last-child b { color: var(--sg-fg); animation: breathe 1.6s ease-in-out infinite; }

.nmeta { display: flex; gap: 8px; align-items: baseline; font-size: 12.5px; color: var(--sg-muted-fg); min-width: 0; white-space: nowrap; flex: none; }
.nmeta .ws { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.nmeta .host { margin-left: auto; flex: none; }
.nmeta .tok { color: var(--sg-fg); font-weight: 600; font-variant-numeric: tabular-nums; }

/* overlays */
.zoom { position: absolute; right: 16px; bottom: 16px; z-index: 15; display: flex; align-items: center; gap: 2px; padding: 3px; border-radius: 10px; background: var(--sg-card); border: 1px solid var(--sg-border); }
.zoom button { width: 30px; height: 28px; display: grid; place-items: center; border: 0; background: transparent; border-radius: 7px; cursor: pointer; color: var(--sg-fg); }
.zoom button:hover, .zoom button[aria-expanded="true"] { background: var(--sg-accent); }
.zoom svg { width: 14px; height: 14px; }
.zoom .zsep { width: 1px; height: 18px; background: var(--sg-border); margin: 0 2px; }
.zoom .pct { font-size: 13px; color: var(--sg-muted-fg); width: 46px; text-align: center; font-variant-numeric: tabular-nums; }
.limtoast { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); z-index: 15; display: flex; gap: 14px; align-items: baseline; padding: 8px 16px; border-radius: 10px; background: var(--sg-card); border: 1px solid var(--sg-border); font-size: 14px; white-space: nowrap; }
.limtoast .plain { color: var(--sg-muted-fg); }
.legend { position: absolute; z-index: 16; right: 16px; bottom: 60px; width: 290px; padding: 12px 16px; border-radius: 12px; background: var(--sg-card); border: 1px solid var(--sg-border); display: none; flex-direction: column; gap: 8px; font-size: 13px; color: var(--sg-muted-fg); }
.legend.show { display: flex; }
.legend h4 { margin: 4px 0 0; font-size: 12px; font-weight: 650; letter-spacing: .06em; text-transform: uppercase; color: var(--sg-fg); }
.legend h4.add { color: var(--cg-run); }
.legend span { display: inline-flex; align-items: center; gap: 8px; }
.legend .m-work { background: var(--sg-fg); box-shadow: none; }
.legend .m-attn { background: var(--sg-attn); box-shadow: none; }
.legend svg { width: 24px; height: 8px; flex: none; }
.legend svg path { stroke: var(--sg-muted-fg); stroke-width: 1.5; fill: none; }
.legend svg path.run { stroke: var(--cg-run); stroke-width: 2; }
.legend .note { font-size: 12px; line-height: 1.4; }
.region.project .rhead { align-items: center; }
.picon { width: 30px; height: 30px; flex: none; display: inline-grid; place-items: center; border-radius: 7px; overflow: hidden; align-self: center; }
.picon svg { width: 26px; height: 26px; }
.picon img { width: 100%; height: 100%; border-radius: 6px; }
.picon.letters { color: #fff; font-weight: 700; font-size: 13px; letter-spacing: .02em; border-radius: 22%; }
.picon.emoji { font-size: 24px; }
.wtframe { position: absolute; border-radius: 12px; border: 1px solid color-mix(in oklab, var(--sg-fg) 9%, transparent); background: color-mix(in oklab, var(--sg-fg) 2.5%, var(--sg-region)); }
.wtframe.child { border-style: dashed; background: color-mix(in oklab, var(--sg-fg) 4%, var(--sg-region)); }
.wthead { position: absolute; left: 14px; top: 10px; right: 14px; display: flex; align-items: center; gap: 8px; font-size: 14px; white-space: nowrap; overflow: hidden; }
.wthead b { font-weight: 650; }
.wticon { width: 15px; height: 15px; color: var(--sg-muted-fg); flex: none; }
.wtbr { color: var(--sg-muted-fg); font-family: var(--sg-mono); font-size: 12.5px; }
.wttag { font-size: 11.5px; color: var(--sg-muted-fg); border: 1px solid var(--sg-border); border-radius: 6px; padding: 0 6px; }
.wtpar { margin-left: auto; font-size: 12px; color: var(--sg-muted-fg); }
.tip { position: absolute; left: 16px; bottom: 16px; z-index: 15; font-size: 12px; color: var(--sg-muted-fg); }


.wtframe.need { border-color: color-mix(in oklab, var(--sg-attn) 45%, transparent); }
.wthead { gap: 10px; }
.wtb { font-family: var(--sg-mono); font-size: 14px; font-weight: 700; }
.bell { width: 14px; height: 14px; color: var(--sg-muted-fg); flex: none; opacity: .7; }
.bell.on { color: var(--sg-attn); opacity: 1; }
.hostchip { font-size: 11.5px; color: var(--sg-muted-fg); border: 1px solid var(--sg-border); border-radius: 5px; padding: 1px 6px; flex: none; }
.runtag { font-size: 12px; color: var(--cg-run); flex: none; }
.strip { margin-left: auto; display: inline-flex; align-items: center; gap: 8px; padding: 3px 8px; border: 1px solid var(--sg-border); border-radius: 7px; flex: none; }
.sa { display: inline-flex; align-items: center; gap: 3px; }
.sa .sicon { width: 15px; height: 15px; }
.sg { width: 13px; height: 13px; flex: none; }
.strip .more { font-size: 12px; color: var(--sg-muted-fg); }
.idlerow { position: absolute; display: flex; align-items: center; gap: 10px; padding: 0 14px; border-radius: 12px; border: 1px dashed var(--sg-border); overflow: hidden; white-space: nowrap; }
.idlel { font-size: 13px; font-weight: 650; color: var(--sg-muted-fg); margin-right: 4px; }
.idlec { display: inline-flex; align-items: center; gap: 8px; padding: 5px 10px; border-radius: 8px; background: color-mix(in oklab, var(--sg-fg) 3%, var(--sg-region)); font-size: 13px; color: var(--sg-muted-fg); }
.idlec b { font-family: var(--sg-mono); font-weight: 600; color: color-mix(in oklab, var(--sg-fg) 75%, transparent); font-size: 12.5px; }
.idlec .strip { margin-left: 0; padding: 1px 6px; }
.idlec i { font-style: normal; font-size: 12px; }
/* compact agent card inside a worktree */
.node.z-agent { width: 320px; height: 210px; padding: 10px 12px 8px; gap: 5px; }
.node.z-agent .sicon { width: 20px; height: 20px; }
.node.z-agent .ntitle { font-size: 15px; }
.node.z-agent .nsub { font-size: 12.5px; }
.node.z-agent .nlog { font-size: 12px; line-height: 16px; padding: 5px 8px; }
.node.z-agent .subs { font-size: 11.5px; padding: 3px 7px; }
.node.z-agent .nmeta { font-size: 11.5px; }
.node.worker.z-worker { width: 280px; height: 180px; padding: 7px 11px 7px; gap: 4px; }
.node.z-worker .sicon { width: 18px; height: 18px; }
.node.z-worker .ntitle { font-size: 14px; }
.node.z-worker .nsub { font-size: 12px; }
.node.z-worker .nlog { font-size: 11.5px; line-height: 15px; padding: 4px 7px; }
.node.z-worker .nmeta { font-size: 11px; }
.node.worker.z-worker .nlog { justify-content: flex-end; }
.node.worker.z-worker .nlog .ln:first-child { margin-top: auto; }

.node .bota, .sicon.bota { width: 30px; height: 30px; border-radius: 8px; flex: none; object-fit: cover; }
/* feed and tasks */
.page { position: absolute; inset: 0; overflow-y: auto; padding: 24px 24px 80px; display: none; }
.page.show { display: block; }
.col { max-width: 760px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; }
.sec { font-size: 13px; font-weight: 650; letter-spacing: .06em; text-transform: uppercase; color: var(--sg-muted-fg); margin: 16px 0 0; display: flex; gap: 8px; align-items: baseline; }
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
.entry .muted { color: var(--sg-muted-fg); }
table.tasks { width: 100%; max-width: 1100px; margin: 0 auto; border-collapse: collapse; font-size: 13.5px; }
.tasks th { text-align: left; font-weight: 600; font-size: 12.5px; color: var(--sg-muted-fg); padding: 8px 10px; border-bottom: 1px solid var(--sg-line); white-space: nowrap; }
.tasks td { padding: 10px; border-bottom: 1px solid color-mix(in oklab, var(--sg-line) 50%, transparent); vertical-align: middle; }
.tasks td.ag { white-space: nowrap; }
.tasks td.ag .sicon { width: 16px; height: 16px; display: inline-block; vertical-align: -3px; margin-right: 6px; }
.tasks .st { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.tasks tr.s-working .mark { background: var(--sg-fg); box-shadow: none; }
.tasks tr.needs .mark { background: var(--sg-attn); box-shadow: none; }
.tasks tr.needs .st { color: var(--sg-attn); font-weight: 600; }
.tasks tr.s-done { opacity: .6; }
.bar2 { width: 120px; height: 4px; border-radius: 4px; background: color-mix(in oklab, var(--sg-fg) 12%, var(--sg-bg)); overflow: hidden; display: inline-block; vertical-align: middle; margin-right: 8px; }
.bar2 i { display: block; height: 100%; background: var(--sg-fg); opacity: .6; }
.muted { color: var(--sg-muted-fg); }
`
