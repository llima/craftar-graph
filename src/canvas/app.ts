// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The approved Canvas mockup (2026-12-18) ported to real data.

import type { OrcaFrameApi } from 'orca/frame'
import type { CanvasSnapshot } from '../worker'
import { layoutCanvas, headerNumbers, cardOf, type Edge } from './model'
import { esc, regionHtml, cardHtml, headerHtml } from './render'
import { createDrawer, type Drawer } from './drawer'

const LEGEND_HTML = `
<h4>States</h4>
<span><i class="mark m-work"></i>working</span>
<span><i class="mark m-attn"></i>needs you</span>
<span><i class="mark"></i>online, waits, finished</span>
<h4>Lines</h4>
<span><svg viewBox="0 0 24 8"><path d="M0 4h24"/></svg>recorded link (Orca): agent to its workers (Codex, Kiro, Antigravity, Copilot)</span>
<h4>Frames</h4>
<span class="note">Project: the icon and name Orca shows in its sidebar. Inside it, one tile per worktree, each its own team: coordinator, agents, workers, subagents.</span>
<span class="note">Tiles are ordered by attention: who needs you first (orange bell), then the most recent activity. Worktrees with no activity fold into one dashed row.</span>
<span class="note">The tile header is Orca's worktree row: bell, branch, host, and the agents with their state (wave working, check done, dotted waiting, bubble needs you), +N past four.</span>
<h4 class="add">Craftar Graph adds</h4>
<span><svg viewBox="0 0 24 8"><path class="run" d="M0 4h24"/></svg>craftar run: coordinator to its agents</span>
<span class="note">A worker card is smaller, sits under its parent, has a stripe in its engine colour and says whose worker it is. Claude subagents (Task, Explore) show as a dashed strip inside the parent card.</span>
<span class="note">Card titles come from each agent's own conversationName (COORDENADOR, AGENT 1 ...). A card with no name falls back to workspace \u00b7 branch.</span>
<span class="note">Drag to pan, wheel to zoom, click a card to select.</span>
<span class="note">Read only: no answer, rename or switch buttons. Answers happen in the agent's own terminal.</span>
`

const BAR_ICONS = {
  direction: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
  accounts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20h16M7 16V9M12 16V5M17 16v-4"/></svg>',
  cleanup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 4l6 6M4 20l9-9 2 2-6 7H4v0z"/></svg>',
  tokens: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/></svg>',
  fit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/></svg>',
  legendIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/></svg>',
  zoomIn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14M12 5v14"/></svg>',
  zoomOut: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14"/></svg>',
}

export function startApp(orca: OrcaFrameApi): void {
  const root = document.body

  // Build the app structure
  root.innerHTML = `
<div class="app">
  <header class="bar">
    <div class="brand">CRAFTAR GRAPH</div>
    <div class="vtabs" id="vtabs">
      <button class="vtab on" data-view="canvas" title="The canvas of your agents">Canvas</button>
      <button class="vtab" data-view="feed" title="What waits for you and what is new now, newest on top">Feed</button>
      <button class="vtab" data-view="tasks" title="Every task and how far it is">Tasks</button>
    </div>
    <div id="kpis"></div>
    <nav class="navs">
      <button class="ibtn" id="navDirection" title="Direction">${BAR_ICONS.direction}</button>
      <button class="ibtn" id="navAccounts" title="Accounts by computer">${BAR_ICONS.accounts}</button>
      <button class="ibtn" id="navCleanup" title="Workspace cleanup, read only">${BAR_ICONS.cleanup}</button>
      <button class="ibtn" id="navTokens" title="Tokens per workspace, pull request and task">${BAR_ICONS.tokens}</button>
    </nav>
    <div class="acts">
      <button class="ibtn" id="fit" title="Fit everything on screen">${BAR_ICONS.fit}</button>
      <button class="ibtn" id="refresh" title="Read again">${BAR_ICONS.refresh}</button>
    </div>
  </header>
  <div id="mstrip"></div>
  <main class="stage" id="stage">
    <div class="world" id="world">
      <svg class="edges" id="edges" width="1" height="1"></svg>
    </div>
    <section class="page" id="feed"></section>
    <section class="page" id="tasks"></section>
    <div class="legend" id="legend">${LEGEND_HTML}</div>
    <div class="zoom">
      <button id="legendBtn" title="Legend" aria-expanded="false">${BAR_ICONS.legendIcon}</button>
      <span class="zsep"></span>
      <button id="zout" title="Zoom out">${BAR_ICONS.zoomOut}</button>
      <span class="pct" id="pct">100%</span>
      <button id="zin" title="Zoom in">${BAR_ICONS.zoomIn}</button>
    </div>
  </main>
</div>
<aside class="drawer-root" id="drawerRoot"></aside>
`

  const $ = (id: string): HTMLElement => document.getElementById(id)!

  const world = $('world') as HTMLDivElement
  const edges = document.getElementById('edges') as unknown as SVGSVGElement
  const stage = $('stage')
  const kpisEl = $('kpis') as HTMLDivElement
  const mstripEl = $('mstrip') as HTMLDivElement
  const pctEl = $('pct') as HTMLSpanElement
  const legend = $('legend') as HTMLDivElement
  const legendBtn = $('legendBtn') as HTMLButtonElement
  const drawerRoot = $('drawerRoot')

  const drawer: Drawer = createDrawer(drawerRoot)

  // State
  let z = 1
  let tx = 0
  let ty = 0
  let worldW = 0
  let worldH = 0
  let snapshot: CanvasSnapshot | null = null
  let view = 'canvas'
  let firstRender = true
  let selectedId: string | null = null

  // Positions for edge drawing and card selection
  const pos: Record<string, { x: number; y: number; w: number; h: number }> = {}

  function apply(): void {
    world.style.transform = `translate(${tx}px, ${ty}px) scale(${z})`
    pctEl.textContent = Math.round(z * 100) + '%'
  }

  function zoomAt(f: number, cx: number, cy: number): void {
    const nz = Math.min(2, Math.max(0.15, z * f))
    tx = cx - (cx - tx) * (nz / z)
    ty = cy - (cy - ty) * (nz / z)
    z = nz
    apply()
  }

  function fit(): void {
    if (worldW === 0 || worldH === 0) return
    const sw = stage.clientWidth
    const sh = stage.clientHeight
    z = Math.min((sw - 80) / worldW, (sh - 120) / worldH, 1)
    tx = (sw - worldW * z) / 2
    ty = 32
    apply()
  }

  function renderSnapshot(s: CanvasSnapshot): void {
    snapshot = s
    const layout = layoutCanvas(s.tree, s.logs)
    worldW = layout.width
    worldH = layout.height

    // Clear and render regions and nodes
    // Keep edges SVG, clear the rest
    while (world.firstChild && world.firstChild !== edges) {
      world.removeChild(world.firstChild)
    }
    while (edges.nextSibling) {
      world.removeChild(edges.nextSibling)
    }

    // Render regions first (project frames, worktree tiles, idle rows)
    for (const region of layout.regions) {
      const html = regionHtml(region)
      if (html) {
        const wrapper = document.createElement('div')
        wrapper.innerHTML = html
        const el = wrapper.firstElementChild as HTMLElement
        if (el) world.appendChild(el)
      }
    }

    // Render nodes (cards)
    for (const node of layout.nodes) {
      const html = cardHtml(node)
      const wrapper = document.createElement('div')
      wrapper.innerHTML = html
      const el = wrapper.firstElementChild as HTMLElement
      if (el) {
        world.appendChild(el)
        pos[node.card.id] = { x: node.x, y: node.y, w: node.w, h: node.h }
      }
    }

    // Render edges
    edges.setAttribute('width', String(worldW))
    edges.setAttribute('height', String(worldH))
    edges.innerHTML = layout.edges.map((e: Edge) => {
      const a = pos[e.from]
      const b = pos[e.to]
      if (!a || !b) return ''
      const x1 = a.x + a.w / 2
      const y1 = a.y + a.h
      const x2 = b.x + b.w / 2
      const y2 = b.y
      const ym = (y1 + y2) / 2
      const cls = e.kind === 'run' ? 'run' : ''
      return `<path class="${cls}" d="M${x1},${y1} C${x1},${ym + 10} ${x2},${ym - 10} ${x2},${y2}"></path><circle class="${cls}" cx="${x2}" cy="${y2}" r="3.5"></circle>`
    }).join('')

    // Header numbers
    const h = headerNumbers({
      tree: s.tree,
      tokensToday: s.tokensToday,
      accounts: s.accounts,
      cost: { workspaces: [], tasks: [], price: null, money: {}, note: null, error: null },
    })
    const headerStr = headerHtml(h)
    // Split kpis and mstrip
    const kpisMatch = headerStr.match(/<div class="kpis">[\s\S]*?<\/div>/)
    const mstripMatch = headerStr.match(/<div class="mstrip">[\s\S]*?<\/div>/)
    if (kpisMatch) kpisEl.innerHTML = kpisMatch[0]
    if (mstripMatch) mstripEl.innerHTML = mstripMatch[0]

    // Update drawer
    drawer.update(s)

    // Fit on first render
    if (firstRender) {
      firstRender = false
      fit()
    }

    // Restore selection
    if (selectedId) {
      const sel = world.querySelector(`[data-id="${selectedId}"]`)
      if (sel) sel.classList.add('sel')
    }
  }

  async function refresh(fresh: boolean): Promise<void> {
    try {
      const s = await orca.plugin.request('graph.canvas', { fresh }) as CanvasSnapshot
      renderSnapshot(s)
    } catch (e) {
      // Ignore errors
    }
  }

  // Initial load
  void refresh(true)

  // Poll every 5 seconds
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(setInterval as any)(() => {
    if (view === 'canvas') void refresh(false)
  }, 5000)

  // Listen for graph.changed from worker
  // Note: Custom editors receive worker posts as 'plugin.<event>' via orca.on
  // But orca.plugin.on is not available; we rely on polling

  // Event handlers
  ;($('fit') as HTMLButtonElement).onclick = fit
  ;($('refresh') as HTMLButtonElement).onclick = () => void refresh(true)
  ;($('zin') as HTMLButtonElement).onclick = () => zoomAt(1.15, stage.clientWidth / 2, stage.clientHeight / 2)
  ;($('zout') as HTMLButtonElement).onclick = () => zoomAt(1 / 1.15, stage.clientWidth / 2, stage.clientHeight / 2)

  legendBtn.onclick = () => {
    const on = legend.classList.toggle('show')
    legendBtn.setAttribute('aria-expanded', String(on))
  }

  // Nav buttons open the panel
  const openPanel = (): void => {
    void orca.plugin.request('graph.panel', {})
  }
  ;($('navDirection') as HTMLButtonElement).onclick = openPanel
  ;($('navAccounts') as HTMLButtonElement).onclick = openPanel
  ;($('navCleanup') as HTMLButtonElement).onclick = openPanel
  ;($('navTokens') as HTMLButtonElement).onclick = openPanel

  // View tabs
  const vtabs = $('vtabs') as HTMLDivElement
  const canvasOnly = [world, legend, document.querySelector('.zoom')]
  vtabs.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('.vtab') as HTMLButtonElement | null
    if (!btn) return
    view = btn.dataset.view ?? 'canvas'
    vtabs.querySelectorAll('.vtab').forEach((x) => x.classList.toggle('on', x === btn))
    canvasOnly.forEach((el) => { if (el) (el as HTMLElement).style.display = view === 'canvas' ? '' : 'none' })
    if (view === 'canvas' && legendBtn.getAttribute('aria-expanded') !== 'true') legend.style.display = ''
    stage.style.cursor = view === 'canvas' ? '' : 'default'
    $('feed').classList.toggle('show', view === 'feed')
    $('tasks').classList.toggle('show', view === 'tasks')
  })

  // Zoom with wheel
  stage.addEventListener('wheel', (e) => {
    if (view !== 'canvas' || (e.target as HTMLElement).closest('.legend')) return
    e.preventDefault()
    const rect = stage.getBoundingClientRect()
    zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top)
  }, { passive: false })

  // Pan and select
  let drag: { x: number; y: number; tx: number; ty: number; moved: boolean; node: HTMLElement | null } | null = null

  stage.addEventListener('pointerdown', (e) => {
    if (view !== 'canvas' || e.button !== 0) return
    if ((e.target as HTMLElement).closest('.zoom, .legend')) return
    drag = {
      x: e.clientX,
      y: e.clientY,
      tx,
      ty,
      moved: false,
      node: (e.target as HTMLElement).closest('.node'),
    }
    stage.classList.add('drag')
    stage.setPointerCapture(e.pointerId)
  })

  stage.addEventListener('pointermove', (e) => {
    if (!drag) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true
    tx = drag.tx + dx
    ty = drag.ty + dy
    apply()
  })

  stage.addEventListener('pointerup', (e) => {
    if (!drag) return
    stage.releasePointerCapture(e.pointerId)
    stage.classList.remove('drag')

    // Click on a card (not a drag)
    if (!drag.moved && drag.node) {
      const id = drag.node.dataset.id
      if (id && snapshot) {
        // Deselect previous
        world.querySelectorAll('.node.sel').forEach((n) => n.classList.remove('sel'))
        drag.node.classList.add('sel')
        selectedId = id

        // Open drawer
        const agent = snapshot.tree.agents[id]
        if (agent) {
          drawer.open(cardOf(snapshot.tree, agent))
        }
      }
    }

    drag = null
  })
}
