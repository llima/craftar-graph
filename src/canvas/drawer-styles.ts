// CSS styles for the chat drawer. Not injected anywhere yet (the Canvas branch will).

export const DRAWER_CSS: string = `
.chat { position: fixed; right: 0; bottom: 0; width: 440px; z-index: 30; background: var(--sg-bg); border-left: 1px solid var(--sg-border); box-shadow: -18px 0 40px rgba(0,0,0,.35); display: flex; flex-direction: column; transform: translateX(105%); transition: transform .18s ease; }
.chat.show { transform: none; }
.chat .ch { display: flex; align-items: center; gap: 10px; padding: 14px 14px 12px 16px; border-bottom: 1px solid var(--sg-border); }
.chat .ch .sicon { width: 26px; height: 26px; }
.chat .ch .who { flex: 1; min-width: 0; }
.chat .ch .who b { display: block; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.chat .ch .who small { display: flex; gap: 8px; align-items: center; font-size: 12px; color: var(--sg-muted-fg); white-space: nowrap; overflow: hidden; }
.chat .ch .who .wtl { display: block; margin-top: 3px; font-family: var(--sg-mono); font-size: 11.5px; color: var(--sg-muted-fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.chat .ch .stb { display: inline-flex; align-items: center; gap: 5px; color: var(--sg-fg); }
.chat .ch .stb i { width: 7px; height: 7px; border-radius: 50%; background: var(--sg-muted-fg); }
.chat .ch .stb.working i { background: var(--sg-ok); } .chat .ch .stb.waiting { color: var(--sg-attn); } .chat .ch .stb.waiting i { background: var(--sg-attn); }
.chat .tbtn { height: 28px; padding: 0 10px; border-radius: 7px; border: 1px solid var(--sg-border); background: var(--sg-card); color: var(--sg-fg); font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; }
.chat .tbtn:hover { background: var(--sg-accent); }
.chat .xbtn { width: 28px; padding: 0; justify-content: center; }
.chat .conv { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.chat .msg { max-width: 88%; font-size: 13.5px; line-height: 1.45; white-space: pre-wrap; }
.chat .msg.u { align-self: flex-end; background: color-mix(in oklab, var(--sg-ring) 22%, var(--sg-card)); border: 1px solid color-mix(in oklab, var(--sg-ring) 35%, var(--sg-border)); padding: 8px 12px; border-radius: 12px 12px 4px 12px; }
.chat .msg.a { align-self: flex-start; }
.chat .msg time { display: block; font-size: 11px; color: var(--sg-muted-fg); margin-top: 3px; }
.chat details.tools { align-self: stretch; border: 1px solid var(--sg-border); border-radius: 9px; background: var(--sg-card); font-size: 12px; }
.chat details.tools summary { cursor: pointer; padding: 6px 10px; color: var(--sg-muted-fg); list-style: none; display: flex; gap: 6px; align-items: center; }
.chat details.tools summary::before { content: ">"; display: inline-block; transition: transform .12s; }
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
.chat .err { color: var(--sg-attn); font-size: 12px; }
.chat .readat { font-size: 11px; color: var(--sg-muted-fg); }
@media (prefers-reduced-motion: reduce) { .chat { transition: none; } .chat details.tools summary::before { transition: none; } }
`
