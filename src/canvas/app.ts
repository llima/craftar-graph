// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The approved Canvas mockup (2026-12-18) ported to real data.

import type { OrcaFrameApi } from 'orca/frame'
import type { CanvasSnapshot } from '../canvas-types'
import { layoutCanvas, headerOf, cardOf, type Edge, type Region } from './model'
import { sideOf } from './autonomy-view'
import { esc, regionHtml, cardHtml, subCardHtml, kpisHtml } from './render'
import { curve } from './routes'
import { keepPhase } from './marks'
import { canvasErrorText } from './app-text'
import { createDrawer, type Drawer } from './drawer'
import { createDock, type Dock } from './dock'
import { frameView, groupRows, movedBy } from './dock-views'
import { LEGEND_HTML, BAR } from './icons'
import { chipsOf, stripHtml } from './strip'
import { taskRows, tasksHtml, feedCards, feedHtml, waitingCount } from './views'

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
      <button class="ibtn" id="navAccounts" title="Accounts by computer">${BAR['Accounts by computer']}</button>
      <button class="ibtn" id="navGroups" title="Groups">${BAR['Groups']}</button>
      <button class="ibtn" id="navTokens" title="Tokens per workspace, pull request and task">${BAR['Tokens per workspace, pull request and task']}</button>
      <button class="ibtn" id="fit" title="Fit everything on screen">${BAR['Fit everything on screen']}</button>
      <button class="ibtn" id="refresh" title="Read again">${BAR['Read again']}</button>
    </nav>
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
      <button id="legendBtn" title="Legend" aria-expanded="false">${BAR['Legend']}</button>
      <span class="zsep"></span>
      <button id="zout" title="Zoom out">${BAR['Zoom out']}</button>
      <span class="pct" id="pct">100%</span>
      <button id="zin" title="Zoom in">${BAR['Zoom in']}</button>
    </div>
  </main>
</div>
<div id="dockRoot"></div>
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

  const drawer: Drawer = createDrawer(drawerRoot, undefined, () => $('stage').getBoundingClientRect().top)
  const dock: Dock = createDock(
    $('dockRoot'),
    { accounts: $('navAccounts'), groups: $('navGroups'), tokens: $('navTokens') },
    { topOf: () => stage.getBoundingClientRect().top, goTo }
  )

  // State
  let z = 1
  let tx = 0
  let ty = 0
  let worldW = 0
  let worldH = 0
  let snapshot: CanvasSnapshot | null = null
  let lastLayout: ReturnType<typeof layoutCanvas> | null = null
  let view = 'canvas'
  let firstRender = true
  let shown = { w: 0, h: 0 } // the stage's last size on screen
  let selectedId: string | null = null

  // Positions for edge drawing and card selection
  const pos: Record<string, { x: number; y: number; w: number; h: number }> = {}

  function apply(): void {
    world.style.transform = `translate(${tx}px, ${ty}px) scale(${z})`
    world.classList.toggle('far', z < 0.45)
    pctEl.textContent = Math.round(z * 100) + '%'
    world.style.setProperty('--cg-inv', String(Math.max(1, 1 / z)))
    placeBoxes()
  }

  /** The width the dock or the drawer covers while it is open. */
  const widthOf = (sel: string): number => document.querySelector<HTMLElement>(sel)?.offsetWidth ?? 0

  /** Each coordinator's box on the side of its card where it shows whole, before the pointer asks for it. */
  function placeBoxes(): void {
    const boxes = world.querySelectorAll<HTMLElement>('.hov')
    if (boxes.length === 0) return
    const { top, bottom, left, right } = stage.getBoundingClientRect()
    const free = { top, bottom, left: left + widthOf('.dock.show'), right: right - widthOf('.chat.show') }
    for (const box of boxes) {
      const size = box.getBoundingClientRect()
      const side = sideOf(box.parentElement!.getBoundingClientRect(), { w: size.width, h: size.height + 8 * z }, free)
      box.classList.toggle('up', side.up)
      box.classList.toggle('left', side.left)
    }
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
    // A hidden tab has no size: fitting to it would give a negative scale.
    if (sw <= 80 || sh <= 120) return
    firstRender = false
    shown = { w: sw, h: sh }
    const was = { tx, ty }
    z = Math.min((sw - 80) / worldW, (sh - 120) / worldH, 1)
    tx = (sw - worldW * z) / 2
    ty = 32
    // A drag under way goes on from here
    if (drag) { drag.tx += tx - was.tx; drag.ty += ty - was.ty }
    apply()
  }

  /** Groups: shows one frame whole, between the dock and the drawer. Moves the view only. */
  function goTo(regionId: string): void {
    const region = lastLayout?.regions.find((r) => r.id === regionId)
    if (!region) return
    if (view !== 'canvas') setView('canvas')
    ;({ z, tx, ty } = frameView(region, { w: stage.clientWidth, h: stage.clientHeight }, widthOf('.dock.show'), widthOf('.chat.show')))
    apply()
  }

  /**
   * A frame came or went, or the Bots region took another height: what the person looks at, in the middle of the stage,
   * stays where it was on screen. With none of it left, the new drawing is fitted.
   */
  function keepPlace(before: readonly Region[], after: readonly Region[]): void {
    const frames = (list: readonly Region[]): string => list.filter((r) => r.kind === 'project' || r.kind === 'bots').map((r) => (r.kind === 'bots' ? `bots ${r.h}` : r.id)).join('\n')
    if (firstRender || frames(before) === frames(after)) return
    const by = movedBy(before, after, { x: (shown.w / 2 - tx) / z, y: (shown.h / 2 - ty) / z })
    if (!by) { firstRender = true; return }
    const dx = by.x * z, dy = by.y * z
    tx -= dx
    ty -= dy
    if (drag) { drag.tx -= dx; drag.ty -= dy }
    apply()
  }

  function renderSnapshot(s: CanvasSnapshot): void {
    snapshot = s
    const layout = layoutCanvas(s.tree, s.logs, s.extras)
    // A hidden tab has no size: the middle is the one it had
    if (stage.clientWidth > 0) shown = { w: stage.clientWidth, h: stage.clientHeight }
    if (lastLayout) keepPlace(lastLayout.regions, layout.regions)
    lastLayout = layout
    worldW = layout.width
    worldH = layout.height
    // Nothing live: say so, unless nothing was read yet. What comes back is fitted anew.
    const empty = layout.regions.length === 0
    if (empty) firstRender = true
    emptyLine.textContent = empty && s.at !== null ? `No agent is live right now.${layout.others.length > 0 ? ' Groups, in the bar above, lists your projects.' : ''}` : ''

    // Clear pos at the start of each render
    for (const key of Object.keys(pos)) delete pos[key]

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

    // Then the subagents' cards, each below the agent that started it
    for (const sub of layout.subs) {
      const wrapper = document.createElement('div')
      wrapper.innerHTML = subCardHtml(sub)
      const el = wrapper.firstElementChild as HTMLElement
      if (el) world.appendChild(el)
    }

    // Render edges with hit paths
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
      const cls = e.kind === 'run' ? 'run' : ''
      const pathD = e.path ?? `M${x1},${y1} ${curve(x1, y1, x2, y2)}`
      const title = e.kind === 'run' ? 'craftar run: coordinator to its agent' : 'recorded link (Orca): agent to its worker'
      return `<path class="${cls} hit" d="${pathD}" stroke-width="12" stroke="transparent"><title>${esc(title)}</title></path><path class="${cls}" d="${pathD}"></path><circle class="${cls}" cx="${x2}" cy="${y2}" r="3.5"></circle>`
    }).join('') + layout.subs.map((s) => `<path class="sub hit" d="${s.link}" stroke-width="12" stroke="transparent"><title>recorded link (Orca): agent to its subagent</title></path><path class="sub" d="${s.link}"></path><circle class="sub" cx="${s.x + s.w / 2}" cy="${s.y}" r="3.5"></circle>`).join('')

    // Header: use headerOf to get header numbers directly from snapshot
    const h = headerOf(s)
    kpisEl.innerHTML = kpisHtml(h)
    mstripEl.innerHTML = stripHtml(chipsOf(s))

    // Update drawer
    drawer.update(s)
    dock.update(s, groupRows(layout))

    // Render Tasks view
    const tasksEl = $('tasks')
    tasksEl.innerHTML = tasksHtml(taskRows(s.tree), Date.now())

    // Render Feed view
    const feedEl = $('feed')
    const feedDigest = s.today?.digest ?? null
    const feedEntries = s.today?.entries ?? []
    const feedCardsData = feedCards(s.tree)
    feedEl.innerHTML = `<div class="col" id="feedCol">${feedHtml(feedCardsData, feedDigest, feedEntries, s.tree)}</div>`

    // Update Feed tab count: N is the number of Feed cards of type "waits for an answer"
    const waitCount = waitingCount(feedCardsData)
    const feedTab = vtabs.querySelector('[data-view="feed"]') as HTMLButtonElement | null
    if (feedTab) {
      feedTab.textContent = waitCount > 0 ? 'Feed ' : 'Feed'
      if (waitCount > 0) {
        const countEl = document.createElement('i')
        countEl.textContent = String(waitCount)
        feedTab.appendChild(countEl)
      }
    }

    // Fit on first render, or on the first one with room to fit in
    if (firstRender) fit()

    // Restore selection
    if (selectedId) {
      const sel = world.querySelector(`[data-id="${CSS.escape(selectedId)}"]`)
      if (sel) sel.classList.add('sel')
    }
    placeBoxes()
    keepPhase()
  }

  // So is a Canvas with nothing to draw, in its middle
  const emptyLine = document.createElement('div')
  emptyLine.setAttribute('role', 'status')
  Object.assign(emptyLine.style, { position: 'absolute', top: '45%', left: '24px', right: '24px', textAlign: 'center', color: 'var(--sg-muted-fg)', fontSize: '15px', pointerEvents: 'none' })
  stage.appendChild(emptyLine)

  // A failed read is said in one line at the top of the stage; the last good drawing stays.
  const errLine = document.createElement('div')
  errLine.setAttribute('role', 'status')
  Object.assign(errLine.style, { position: 'absolute', top: '8px', left: '50%', transform: 'translateX(-50%)', zIndex: '5', padding: '4px 10px', borderRadius: '6px', background: 'rgba(240,138,36,.15)', color: '#f08a24', fontSize: '12px', display: 'none', pointerEvents: 'none' })
  stage.appendChild(errLine)
  function sayError(message: string | null): void {
    errLine.textContent = message ?? ''
    errLine.style.display = message ? '' : 'none'
  }

  let reading = 0
  let changed = false // the worker read Orca again while an answer was on its way
  async function refresh(fresh: boolean): Promise<void> {
    reading++
    try {
      const s = await orca.plugin.request('graph.canvas', { fresh }) as CanvasSnapshot
      sayError(canvasErrorText(s.error))
      renderSnapshot(s)
    } catch (e) {
      sayError(canvasErrorText(e))
    } finally {
      reading--
      if (reading === 0 && changed) drawChange()
    }
  }

  // Initial load
  void refresh(true)

  // Poll every 5 seconds
  window.setInterval(() => {
    if (view === 'canvas' || view === 'tasks' || view === 'feed') void refresh(false)
  }, 5000)

  // The worker says when it has read Orca again: draw that at once. Only over a good tree, whose answer makes the worker
  // read nothing, so that the two never set each other off.
  function drawChange(): void {
    changed = reading > 0
    if (!changed && snapshot?.at && !snapshot.error) void refresh(false)
  }
  orca.plugin.on?.('graph.changed', drawChange)

  // The second bar grows as its chips wrap: the dock and the drawer keep starting below it
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => {
      const top = `${Math.max(0, stage.getBoundingClientRect().top)}px`
      for (const aside of document.querySelectorAll<HTMLElement>('.dock, .chat')) aside.style.top = top
    }).observe(mstripEl)
  }

  // A mark drawn between two reads (the dock, the legend) turns in step with the others
  root.addEventListener('animationstart', keepPhase)

  // Event handlers
  ;($('fit') as HTMLButtonElement).onclick = fit
  ;($('refresh') as HTMLButtonElement).onclick = () => void refresh(true)
  ;($('zin') as HTMLButtonElement).onclick = () => zoomAt(1.15, stage.clientWidth / 2, stage.clientHeight / 2)
  ;($('zout') as HTMLButtonElement).onclick = () => zoomAt(1 / 1.15, stage.clientWidth / 2, stage.clientHeight / 2)

  legendBtn.onclick = () => {
    const on = legend.classList.toggle('show')
    legendBtn.setAttribute('aria-expanded', String(on))
  }

  // A click may have opened or closed the dock or the drawer
  root.addEventListener('click', placeBoxes)
  window.addEventListener('resize', placeBoxes)

  // View tabs
  const vtabs = $('vtabs') as HTMLDivElement
  const canvasOnly = [world, legend, emptyLine, document.querySelector('.zoom')]
  function setView(name: string): void {
    view = name
    vtabs.querySelectorAll<HTMLElement>('.vtab').forEach((x) => x.classList.toggle('on', x.dataset.view === name))
    canvasOnly.forEach((el) => { if (el) (el as HTMLElement).style.display = view === 'canvas' ? '' : 'none' })
    if (view === 'canvas' && legendBtn.getAttribute('aria-expanded') !== 'true') legend.style.display = ''
    stage.style.cursor = view === 'canvas' ? '' : 'default'
    $('feed').classList.toggle('show', view === 'feed')
    $('tasks').classList.toggle('show', view === 'tasks')
  }
  vtabs.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('.vtab') as HTMLButtonElement | null
    if (btn) setView(btn.dataset.view ?? 'canvas')
  })

  // Esc closes the dock, unless it was pressed in the chat drawer
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && dock.isOpen() && !(e.target as HTMLElement | null)?.closest?.('.chat')) { dock.close(); placeBoxes() }
  })

  // Zoom with wheel
  stage.addEventListener('wheel', (e) => {
    if (view !== 'canvas' || (e.target as HTMLElement).closest('.legend')) return
    e.preventDefault()
    const rect = stage.getBoundingClientRect()
    zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top)
  }, { passive: false })

  // Pan and select
  let drag: { x: number; y: number; tx: number; ty: number; moved: boolean; node: HTMLElement | null; ask?: boolean } | null = null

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
      // A chosen card's Close terminal chip: the drawer opens at the question
      ask: (e.target as HTMLElement).closest('.cclose') !== null,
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
      // A subagent has no conversation of its own: its card stands for the agent that started it
      const id = drag.node.dataset.id ?? drag.node.dataset.parent
      const card = id ? world.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`) : null
      if (id && card && snapshot) {
        // Deselect previous
        world.querySelectorAll('.node.sel').forEach((n) => n.classList.remove('sel'))
        card.classList.add('sel')
        selectedId = id

        // Open the drawer for an agent's card; a listed bot with no session (a bot: id) has none to talk to
        if (!id.startsWith('bot:')) {
          const agent = snapshot.tree.agents[id]
          if (agent) {
            // A bot's card (its worktree's first agent) opens the same drawer, with no Open in Orca
            drawer.open({ ...cardOf(snapshot.tree, agent), handle: agent.handle ?? null, session: agent.orcaSessionId ?? null, ...(card.classList.contains('z-bot') ? { bot: true } : {}) }, card.querySelector('.sicon'))
            if (drag.ask) drawer.askClose()
          }
        }
      }
    }

    drag = null
  })
}
