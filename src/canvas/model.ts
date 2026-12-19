// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The approved Canvas mockup (2026-12-18) ported to real data.

import type { Tree, TreeAgent, TreeWorktree, NodeState } from '../types'
import type { LogLine } from '../canvas-console'
import type { Account } from '../accounts'
import { formatMoney, type Price } from '../price'
import type { CanvasSnapshot, CanvasExtras } from '../canvas-types'

export type { CanvasExtras } from '../canvas-types'

export type CanvasCard = {
  id: string
  name: string
  engine: string
  state: NodeState
  project: string
  branch: string
  kind: 'chat' | 'terminal'
  look?: Look
}

export type Look = 'working' | 'needs' | 'waits' | 'done'

export type CanvasNode = {
  card: CanvasCard
  frame?: string // the id of the Bots or project region it is drawn in
  size: 'agent' | 'worker' | 'bot'
  look: Look
  what: string | null
  log: LogLine[]
  workerOf: string | null
  since: number | null
  avatar?: string | null
  foot?: { left: string | null; ws: string | null; host: string; tok: number | null; age: number | null }
  paused?: boolean
  x: number
  y: number
  w: number
  h: number
}

/** A subagent's card: below the agent that started it, with no console and no drawer of its own. */
export type SubCard = {
  id: string
  parent: string // the card it belongs to, whose drawer a click opens
  frame: string
  engine: string
  type: string
  task: string | null
  look: 'working' | 'done' | 'idle'
  since: number | null
  link: string // the line from its parent, as an SVG path
  x: number
  y: number
  w: number
  h: number
}

export type Region = {
  id: string
  kind: 'project' | 'wt' | 'idle' | 'bots'
  project?: string
  x: number
  y: number
  w: number
  h: number
  name?: string
  meta?: string
  branch?: string
  run?: string | null
  need?: boolean
  agents?: [string, Look][]
  items?: { id: string; branch: string }[]
  icon?: { color: string | null; src: string | null } | null
  head?: number // the height kept for a project's name and counts
}

export type Edge = {
  from: string
  to: string
  kind: 'link' | 'run'
  path?: string // the way round what stands between the two; without it, the straight curve
}

export function cardOf(tree: Tree, agent: TreeAgent): CanvasCard {
  const project = tree.projects.find((p) => p.worktrees.some((w) => w.id === agent.worktreeId))
  const worktree = project?.worktrees.find((w) => w.id === agent.worktreeId)
  return {
    id: agent.id,
    name: agent.title,
    engine: agent.agentType.toLowerCase(),
    state: agent.state,
    project: project?.name ?? '',
    branch: worktree?.branch ?? worktree?.label ?? '',
    kind: agent.handle?.startsWith('term_') ? 'terminal' : 'chat',
    look: lookOf(agent),
  }
}

export function lookOf(agent: TreeAgent): Look {
  if (agent.state === 'waiting') return 'needs'
  if (agent.state === 'working' && agent.monitoring) return 'waits'
  if (agent.state === 'working') return 'working'
  return 'done'
}

const count = (n: number, one: string): string => `${n} ${n === 1 ? one : one + 's'}`

// Layout constants from the mockup
const SZ = { agent: [320, 210], worker: [280, 180], bot: [400, 316], sub: [200, 88] } as const
const PAD = 20
const HEAD = 52
const GX = 24
const VY = 56
const WG = 16
const TILE_GAP = 24
const P_PAD = 24
const P_HEAD = 64
const P_HEAD_TWO = 80 // when the counts go below the name
const P_INNER = 1700
const IDLE_GAP = 40 // between the frames of projects with no live agent
const IDLE_W = 368 + 2 * P_PAD
const IDLE_H = P_HEAD + 52 + TILE_GAP

/**
 * How many frames of projects with no live agent go in a column: the split that gives the largest first zoom, with the
 * fewest columns on a tie. The zoom is fit()'s (app.ts) in a 1600x900 window, whose stage is 796 high under the header;
 * one fixed size, so that the frames stay where they are when the window changes.
 */
function idlePerColumn(n: number, left: number, top: number, width: number, height: number, idleH: number): number {
  let best = { rows: n, zoom: 0 }
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols)
    const used = Math.ceil(n / rows)
    const w = Math.max(width, left + used * IDLE_W + (used - 1) * IDLE_GAP)
    const h = Math.max(height, top + rows * idleH + (rows - 1) * IDLE_GAP)
    const zoom = Math.min((1600 - 80) / w, (796 - 120) / h, 1)
    if (zoom > best.zoom + 1e-9) best = { rows, zoom }
  }
  return best.rows
}

/**
 * Whether a project's counts go below its name (the header wraps by itself, dock-styles.ts). Widths are estimated on the
 * wide side from the header's styles: 24px bold for the name, 15px for the counts.
 */
function headOf(name: string, meta: string, w: number, icon: boolean): number {
  const room = w - 2 * P_PAD - (icon ? 42 : 0)
  return 14 * name.length + 12 + 8 * meta.length > room ? P_HEAD_TWO : P_HEAD
}

/** What stands in a row below an agent: an agent it started, with its own row below it, or the block of its subagents. */
type Branch = { agent: TreeAgent; below: Block[]; w: number; h: number }
type Subs = { of: TreeAgent; cols: number; w: number; h: number }
type Block = Branch | Subs

const rowOf = (row: Block[]): number => row.reduce((s, b) => s + b.w + WG, 0) - WG
const agentsOf = (row: Block[]): TreeAgent[] => row.flatMap((b) => ('agent' in b ? [b.agent, ...agentsOf(b.below)] : []))
/** The height a row takes below a card, with the gap above it. */
const rowHeight = (row: Block[]): number => (row.length > 0 ? VY + Math.max(...row.map((b) => b.h)) : 0)
/** An agent's subagents as one block: rows of one to three small cards, each with a gutter at its left for its line. */
function subsOf(agent: TreeAgent): Subs[] {
  const n = agent.subagents.length
  if (n === 0) return []
  const cols = n <= 2 ? n : n <= 4 ? 2 : 3
  const rows = Math.ceil(n / cols)
  return [{ of: agent, cols, w: cols * (SZ.sub[0] + WG), h: rows * SZ.sub[1] + (rows - 1) * WG }]
}

/**
 * The agents each agent started, and the agents that are nobody's worker card: the bots' own, every one that is not a
 * child, and a child whose parent is not in the tree. In a cycle of parents the first one found again is taken as one.
 * So following `below` from those reaches every agent of the tree once.
 */
function family(tree: Tree, botOwn: Set<string>): { isTop: (a: TreeAgent) => boolean; below: (a: TreeAgent) => Block[]; branch: (a: TreeAgent) => Branch } {
  const top = new Set(botOwn)
  const settled = new Set<string>()
  const agents = Object.values(tree.agents)
  for (const a of agents) if (a.role !== 'child' || !a.parentId || !tree.agents[a.parentId]) top.add(a.id)
  for (const a of agents) {
    const path = new Set<string>()
    let id = a.id
    while (!top.has(id) && !settled.has(id)) {
      if (path.has(id)) { top.add(id); break }
      path.add(id)
      id = tree.agents[id].parentId!
    }
    for (const x of path) settled.add(x)
  }
  const started = new Map<string, TreeAgent[]>()
  for (const a of agents) if (!top.has(a.id)) started.set(a.parentId!, [...(started.get(a.parentId!) ?? []), a])
  const branch = (agent: TreeAgent): Branch => {
    const row = below(agent)
    return { agent, below: row, w: Math.max(SZ.worker[0], rowOf(row)), h: SZ.worker[1] + rowHeight(row) }
  }
  const below = (agent: TreeAgent): Block[] => [...(started.get(agent.id) ?? []).map(branch), ...subsOf(agent)]
  return { isTop: (a) => top.has(a.id), below, branch }
}

type TileInfo = {
  id: string
  branch: string
  run: string | null
  agents: TreeAgent[] // every agent drawn in the tile, in the order of their cards
  coord: TreeAgent | null
  coordWorkers: Block[] // what the coordinator started itself
  columns: { agent: TreeAgent; workers: Block[] }[]
  need: boolean // one of them waits for the person
  mostRecentUpdatedAt: number
}

function tileOf(tile: TileInfo): { w: number; h: number; cols: number[] } {
  const cols = tile.columns.map((col) => Math.max(SZ.agent[0], rowOf(col.workers)))
  const cw = cols.reduce((s, c) => s + c, 0) + GX * Math.max(0, cols.length - 1)
  const top = tile.coord ? SZ.agent[1] + rowHeight(tile.coordWorkers) : 0
  const columns = tile.columns.length > 0 ? SZ.agent[1] + Math.max(...tile.columns.map((col) => rowHeight(col.workers))) : 0
  const ht = HEAD + top + (top && columns ? VY : 0) + columns + PAD
  return { w: Math.max(cw, SZ.agent[0], rowOf(tile.coordWorkers)) + 2 * PAD, h: ht, cols }
}

/** Collect all agents whose worktreeId matches the given worktree id */
function collectWorktreeAgents(wtId: string, tree: Tree): TreeAgent[] {
  return Object.values(tree.agents).filter((a) => a.worktreeId === wtId)
}

export function layoutCanvas(tree: Tree, logs: Record<string, LogLine[]>, extras?: CanvasExtras): { regions: Region[]; nodes: CanvasNode[]; subs: SubCard[]; edges: Edge[]; width: number; height: number } {
  const regions: Region[] = []
  const nodes: CanvasNode[] = []
  const subs: SubCard[] = []
  const around = new Map<string, string>() // an agent's line from its coordinator, past what the coordinator started
  const edges: Edge[] = []
  const ext = extras ?? { bots: [], projects: {}, tokens: {} }

  // Build a set of worktrees that have a bot set
  const botWorktreeIds = new Set<string>()
  for (const p of tree.projects) {
    for (const wt of p.worktrees) {
      if (wt.bot) botWorktreeIds.add(wt.id)
    }
  }

  // Build bot cards: one per worktree whose bot is set (its first agent's card),
  // then one per listed bot with no such worktree
  type BotCardInfo = {
    botName: string
    botInfo: CanvasExtras['bots'][0] | null
    agent: TreeAgent | null
    wt: TreeWorktree | null
    log: LogLine[]
    otherAgents: TreeAgent[] // other agents of this worktree (not the bot's own agent)
  }
  const botCards: BotCardInfo[] = []
  const usedBotNames = new Set<string>()

  for (const p of tree.projects) {
    for (const wt of p.worktrees) {
      if (!wt.bot) continue
      // Find all agents in this worktree
      const wtAgents = collectWorktreeAgents(wt.id, tree)
      const firstAgent = wtAgents[0] ?? null
      const botInfo = ext.bots.find((b) => b.name === wt.bot) ?? null
      // Other agents of this worktree (every agent but the first one, which is the bot card's own)
      const otherAgents = wtAgents.slice(1)
      botCards.push({ botName: wt.bot, botInfo, agent: firstAgent, wt, log: firstAgent ? (logs[firstAgent.id] ?? []) : [], otherAgents })
      usedBotNames.add(wt.bot)
    }
  }

  // Add listed bots with no worktree
  for (const b of ext.bots) {
    if (!usedBotNames.has(b.name)) {
      botCards.push({ botName: b.name, botInfo: b, agent: null, wt: null, log: [], otherAgents: [] })
    }
  }

  const { isTop, below, branch } = family(tree, new Set(botCards.flatMap((b) => (b.agent ? [b.agent.id] : []))))

  // An agent's subagents. Each line goes down the gutter at its card's left, so that it crosses no other card.
  const placeSubs = (b: Subs, x: number, cx: number, y: number, frame: string): void => {
    b.of.subagents.forEach((s, i) => {
      const sx = x + WG + (i % b.cols) * (SZ.sub[0] + WG)
      const sy = y + Math.floor(i / b.cols) * (SZ.sub[1] + WG)
      subs.push({
        id: s.id, parent: b.of.id, frame, engine: b.of.agentType.toLowerCase(), type: s.agentType, task: s.description,
        look: s.state === 'waiting' ? 'idle' : s.state, since: s.startedAt,
        link: `M${cx},${y - VY} V${y - VY / 2} H${sx - WG / 2} V${sy + SZ.sub[1] / 2} H${sx}`,
        x: sx, y: sy, w: SZ.sub[0], h: SZ.sub[1],
      })
    })
  }

  // A row of worker cards and subagents centred on cx, the middle of the card it belongs to, each with its own row below
  const placeRow = (row: Block[], cx: number, y: number, parent: string, frame: string, ws: string): void => {
    let x = cx - rowOf(row) / 2
    for (const b of row) {
      if ('of' in b) {
        placeSubs(b, x, cx, y, frame)
        x += b.w + WG
        continue
      }
      nodes.push({
        frame,
        card: cardOf(tree, b.agent),
        size: 'worker',
        look: lookOf(b.agent),
        what: b.agent.description,
        log: logs[b.agent.id] ?? [],
        workerOf: parent,
        since: b.agent.stateSince,
        avatar: null,
        foot: { left: null, ws, host: 'this computer', tok: ext.tokens[b.agent.id] ?? null, age: b.agent.stateSince },
        paused: false,
        x: x + (b.w - SZ.worker[0]) / 2,
        y,
        w: SZ.worker[0],
        h: SZ.worker[1],
      })
      placeRow(b.below, x + b.w / 2, y + SZ.worker[1] + VY, b.agent.title, frame, ws)
      x += b.w + WG
    }
  }

  // Layout bots region if there are any
  let projectsStartY = 0
  let botsRegionWidth = 0
  let botsRegionHeight = 0
  if (botCards.length > 0) {
    // Position bot cards in one row from x 30, y 70, gap 24
    let bx = 30
    const botCardTop = 70
    let maxRowHeight = SZ.bot[1] as number // at least the bot card height

    let rowLeft = bx // where the next row of worker cards may start
    let right = 0 // the right edge of the cards so far

    for (const bc of botCards) {
      const id = bc.agent ? bc.agent.id : `bot:${bc.botInfo?.id ?? bc.botName}`
      const engine = (bc.botInfo?.agent || bc.agent?.agentType || '').toLowerCase()
      const state = bc.agent ? bc.agent.state : 'done' as NodeState
      const look = bc.agent ? lookOf(bc.agent) : 'done' as Look
      const paused = bc.botInfo?.paused ?? false
      const chats = bc.botInfo?.chats ?? 0
      const avatar = bc.botInfo?.avatar ?? null
      const foot = { left: count(chats, 'chat'), ws: null, host: 'this computer', tok: bc.agent ? (ext.tokens[bc.agent.id] ?? null) : null, age: bc.agent?.stateSince ?? null }

      // What goes in a row under its card: its worktree's other agents and those the bot's own agent started
      const own = bc.agent
      const started = own ? below(own) : []
      const under = bc.otherAgents.flatMap((a): Block[] => (isTop(a) ? [branch(a)] : started.filter((b) => 'agent' in b && b.agent === a)))
      under.push(...started.filter((b) => !under.includes(b)))
      // A row wider than its card moves the two of them right, only as far as the region's edge or the last row asks
      if (under.length > 0) bx = Math.max(bx, rowLeft + (rowOf(under) - SZ.bot[0]) / 2)

      nodes.push({
        frame: 'bots',
        card: { id, name: bc.botName, engine, state, project: '', branch: bc.wt?.branch ?? '', kind: bc.agent?.handle?.startsWith('term_') ? 'terminal' : 'chat' },
        size: 'bot',
        look,
        what: bc.agent?.description ?? null,
        log: bc.log,
        workerOf: null,
        since: bc.agent?.stateSince ?? null,
        avatar,
        foot,
        paused,
        x: bx,
        y: botCardTop,
        w: SZ.bot[0],
        h: SZ.bot[1],
      })

      // Under it, each with its own below
      if (under.length > 0) {
        placeRow(under, bx + SZ.bot[0] / 2, botCardTop + SZ.bot[1] + VY, bc.botName, 'bots', bc.wt?.branch ?? '')
        maxRowHeight = Math.max(maxRowHeight, SZ.bot[1] + rowHeight(under))
        const rowRight = bx + (SZ.bot[0] + rowOf(under)) / 2
        rowLeft = rowRight + WG
        right = Math.max(right, rowRight)
      }

      right = Math.max(right, bx + SZ.bot[0])
      bx += SZ.bot[0] + 24
    }

    // Bots region width: the right edge of its cards + 30
    botsRegionWidth = right + 30

    // Bots region height: 70 on top + card height + possible worker rows + 30 below
    botsRegionHeight = botCardTop + maxRowHeight + 30

    const botsRegion: Region = {
      id: 'bots',
      kind: 'bots',
      x: 0,
      y: 0,
      w: botsRegionWidth,
      h: botsRegionHeight,
      name: 'Bots',
      meta: "the owner's front desk",
    }
    regions.push(botsRegion)

    // Projects start at the region's bottom + 80
    projectsStartY = botsRegionHeight + 80
  }

  let px = 0

  // Filter out projects that have no worktrees after removing bot worktrees
  const framed = tree.projects.filter((p) => {
    const nonBotWorktrees = p.worktrees.filter((wt) => !wt.bot)
    return nonBotWorktrees.length > 0
  })

  // Projects with a live agent first, side by side (the first is the wide one); those with none stack at their
  // right, in as many columns as keep the first zoom largest, so they neither take the wide layout nor shrink the rest.
  const agentWorktrees = new Set(Object.values(tree.agents).map((a) => a.worktreeId))
  const hasLive = (p: (typeof framed)[number]): boolean => p.worktrees.some((wt) => !wt.bot && agentWorktrees.has(wt.id))
  const live = framed.filter(hasLive)
  const projectsToRender = [...live, ...framed.filter((p) => !hasLive(p))]

  let py = projectsStartY
  let idleX = 0
  let perColumn = 1
  let projectIndex = 0
  const metaOf = (worktrees: TreeWorktree[], agents: TreeAgent[]): string => {
    const needs = agents.filter((a) => lookOf(a) === 'needs').length
    return [
      count(worktrees.filter((w) => !w.bot).length, 'worktree'),
      count(agents.length, 'agent'),
      ...(needs > 0 ? [`${needs} ${needs === 1 ? 'needs' : 'need'} you`] : []),
    ].join(' \u00b7 ')
  }
  const hasIcon = (name: string): boolean => Boolean(ext.projects[name]?.icon || ext.projects[name]?.color)
  // One height for every frame with no live agent, so that their columns stay even
  const idleHead = Math.max(P_HEAD, ...projectsToRender.slice(live.length).map((p) => headOf(p.name, metaOf(p.worktrees, []), IDLE_W, hasIcon(p.name))))
  const idleH = IDLE_H + idleHead - P_HEAD
  for (const project of projectsToRender) {
    const idleIndex = projectIndex - live.length
    if (idleIndex === 0) {
      idleX = px
      const bottom = regions.reduce((max, r) => Math.max(max, r.y + r.h), 0)
      const right = regions.reduce((max, r) => Math.max(max, r.x + r.w), 0)
      perColumn = idlePerColumn(projectsToRender.length - live.length, idleX, projectsStartY, right, bottom, idleH)
    }
    if (idleIndex >= 0) {
      px = idleX + Math.floor(idleIndex / perColumn) * (IDLE_W + IDLE_GAP)
      py = projectsStartY + (idleIndex % perColumn) * (idleH + IDLE_GAP)
    }
    // Build tiles for each worktree that has agents (excluding bot worktrees)
    const tiles: TileInfo[] = []
    const idleItems: { id: string; branch: string }[] = []

    for (const wt of project.worktrees) {
      // Skip worktrees that have bot set
      if (wt.bot) continue

      const wtAgents = collectWorktreeAgents(wt.id, tree)
      if (wtAgents.length === 0) {
        // No agents: fold into idle
        idleItems.push({ id: wt.id, branch: wt.branch ?? wt.label })
        continue
      }

      // The first coordinator goes on top, with what it started itself right below it
      const tops = wtAgents.filter(isTop)
      const coord = tops.find((a) => a.role === 'coordinator') ?? null
      const coordWorkers = coord ? below(coord) : []

      // Columns: the other agents that are nobody's worker card (a second coordinator is also a column)
      const columns = tops.filter((a) => a !== coord).map((agent) => ({ agent, workers: below(agent) }))

      const drawn = [...(coord ? [coord] : []), ...agentsOf(coordWorkers), ...columns.flatMap((c) => [c.agent, ...agentsOf(c.workers)])]

      // Most recent updatedAt among all agents
      const mostRecentUpdatedAt = Math.max(...wtAgents.map((a) => a.updatedAt ?? 0))

      // Find run from coordinator or any agent with source craftar-run
      let run: string | null = null
      if (coord && coord.run) run = coord.run
      if (!run) {
        for (const a of wtAgents) {
          if (a.run) { run = a.run; break }
        }
      }

      tiles.push({
        id: wt.id,
        branch: wt.branch ?? wt.label,
        run,
        agents: drawn,
        coord,
        coordWorkers,
        columns,
        need: drawn.some((a) => lookOf(a) === 'needs'),
        mostRecentUpdatedAt,
      })
    }

    // Sort tiles: who needs you first (rank 0), then most recent activity first
    tiles.sort((a, b) => {
      const ra = a.need ? 0 : 1
      const rb = b.need ? 0 : 1
      if (ra !== rb) return ra - rb
      return b.mostRecentUpdatedAt - a.mostRecentUpdatedAt
    })

    // Layout tiles left to right, wrapping.
    // The first project wraps at P_INNER (1700); every other project wraps at its widest tile.
    const widestTile = tiles.length > 0 ? Math.max(...tiles.map((t) => tileOf(t).w)) : 368
    const inner = projectIndex === 0 ? P_INNER : widestTile
    let cx = 0, cy = 0, rowH = 0, maxW = 0
    for (const t of tiles.map(tileOf)) {
      if (cx > 0 && cx + t.w > inner) cx = 0
      cx += t.w + TILE_GAP
      maxW = Math.max(maxW, cx - TILE_GAP)
    }
    cx = 0
    // A frame's width is maxW + 2 * P_PAD where maxW is the right edge of its widest row of tiles;
    // when it has no live tile, maxW is 368.
    const frameMaxW = tiles.length > 0 ? maxW : 368
    const meta = metaOf(project.worktrees, tiles.flatMap((t) => t.agents))
    const head = tiles.length > 0 ? headOf(project.name, meta, frameMaxW + 2 * P_PAD, hasIcon(project.name)) : idleHead

    // Get project icon from extras
    const projInfo = ext.projects[project.name]
    let projIcon: Region['icon'] = null
    if (projInfo) {
      // Validate color and src
      const colorOk = projInfo.color !== null && /^#[0-9a-fA-F]{3,8}$/.test(projInfo.color)
      const srcOk = projInfo.icon !== null && /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/.test(projInfo.icon)
      projIcon = { color: colorOk ? projInfo.color : null, src: srcOk ? projInfo.icon : null }
    }

    const projectRegion: Region = {
      id: `project-${project.name}`,
      kind: 'project',
      name: project.name,
      x: px,
      y: py,
      w: 0,
      h: 0,
      icon: projIcon,
      head,
      meta,
    }
    regions.push(projectRegion)

    for (const tile of tiles) {
      const t = tileOf(tile)
      if (cx > 0 && cx + t.w > inner) { cx = 0; cy += rowH + TILE_GAP; rowH = 0 }

      const ax = px + P_PAD + cx
      const ay = py + head + cy

      // Worktree region
      const wtAgentChips = tile.agents.map((a): [string, Look] => [a.agentType.toLowerCase(), lookOf(a)])

      regions.push({
        id: tile.id,
        kind: 'wt',
        project: project.name,
        x: ax,
        y: ay,
        w: t.w,
        h: t.h,
        branch: tile.branch,
        run: tile.run,
        need: tile.need,
        agents: wtAgentChips,
      })

      // Position nodes inside the tile
      const cwSum = t.cols.reduce((s, c) => s + c, 0) + GX * Math.max(0, t.cols.length - 1)
      let ox = PAD + (t.w - 2 * PAD - cwSum) / 2
      let rowY = HEAD

      // Coordinator on top
      if (tile.coord) {
        const card = cardOf(tree, tile.coord)
        const foot = { left: null, ws: tile.branch, host: 'this computer', tok: ext.tokens[tile.coord.id] ?? null, age: tile.coord.stateSince }
        nodes.push({
          frame: projectRegion.id,
          card,
          size: 'agent',
          look: lookOf(tile.coord),
          what: tile.coord.description,
          log: logs[tile.coord.id] ?? [],
          workerOf: null,
          since: tile.coord.stateSince,
          avatar: null,
          foot,
          paused: false,
          x: ax + (t.w - SZ.agent[0]) / 2,
          y: ay + rowY,
          w: SZ.agent[0],
          h: SZ.agent[1],
        })
        rowY += SZ.agent[1] + VY

        // What the coordinator started itself, above its agents' columns
        placeRow(tile.coordWorkers, ax + t.w / 2, ay + rowY, tile.coord.title, projectRegion.id, tile.branch)
        rowY += rowHeight(tile.coordWorkers)
      }

      // Columns of agents with their workers below
      for (let i = 0; i < tile.columns.length; i++) {
        const col = tile.columns[i]
        const colW = t.cols[i]

        const card = cardOf(tree, col.agent)
        const agentX = ax + ox + (colW - SZ.agent[0]) / 2
        const afoot = { left: null, ws: tile.branch, host: 'this computer', tok: ext.tokens[col.agent.id] ?? null, age: col.agent.stateSince }
        nodes.push({
          frame: projectRegion.id,
          card,
          size: 'agent',
          look: lookOf(col.agent),
          what: col.agent.description,
          log: logs[col.agent.id] ?? [],
          workerOf: null,
          since: col.agent.stateSince,
          avatar: null,
          foot: afoot,
          paused: false,
          x: agentX,
          y: ay + rowY,
          w: SZ.agent[0],
          h: SZ.agent[1],
        })
        if (tile.coord && tile.coordWorkers.length > 0 && col.agent.parentId === tile.coord.id) {
          const mid = ax + t.w / 2, y = ay + rowY
          around.set(col.agent.id, `M${mid},${ay + HEAD + SZ.agent[1]} V${ay + HEAD + SZ.agent[1] + 12} H${mid - rowOf(tile.coordWorkers) / 2 - 10} V${y - VY / 2} H${agentX + SZ.agent[0] / 2} V${y}`)
        }

        placeRow(col.workers, ax + ox + colW / 2, ay + rowY + SZ.agent[1] + VY, col.agent.title, projectRegion.id, tile.branch)

        ox += colW + GX
      }

      cx += t.w + TILE_GAP
      rowH = Math.max(rowH, t.h)
    }

    if (tiles.length > 0) cy += rowH + TILE_GAP

    // Idle row
    if (idleItems.length > 0) {
      regions.push({
        id: `${project.name}-idle`,
        kind: 'idle',
        project: project.name,
        x: px + P_PAD,
        y: py + head + cy,
        w: frameMaxW,
        h: 52,
        items: idleItems,
      })
      cy += 52 + TILE_GAP
    }

    // Update project region size
    projectRegion.w = frameMaxW + 2 * P_PAD
    projectRegion.h = head + cy

    px += projectRegion.w + 80
    projectIndex++
  }

  // Compute final width and height covering both Bots region and project frames
  const projectsWidth = regions.filter((r) => r.kind === 'project').reduce((max, r) => Math.max(max, r.x + r.w), 0)
  const projectsHeight = regions.filter((r) => r.kind === 'project').reduce((max, r) => Math.max(max, r.y + r.h), 0)

  const width = Math.max(botsRegionWidth, projectsWidth)
  const height = Math.max(botsRegionHeight, projectsHeight)

  // Create edges: one edge per drawn agent whose parentId is drawn
  const drawnIds = new Set(nodes.map((n) => n.card.id))
  for (const node of nodes) {
    const agent = tree.agents[node.card.id]
    const path = agent && around.get(agent.id)
    if (agent && agent.parentId && drawnIds.has(agent.parentId)) {
      edges.push({
        from: agent.parentId,
        to: agent.id,
        kind: agent.source === 'craftar-run' ? 'run' : 'link',
        ...(path ? { path } : {}),
      })
    }
  }

  return { regions, nodes, subs, edges, width, height }
}

export type HeaderNumbers = {
  working: number
  waiting: number
  tokensToday: number | null
  busiest: { label: string; pct: number; runsOut: string | null; resets: string | null } | null
  totalTokens: number
  cost: string | null
}

/** When the window runs out at this pace, from the forecast rows: "in ~18 h", or null when it lasts past its reset. */
export function runsOutOf(forecast: unknown, accountKey: string, windowLabel: string): string | null {
  const rows = (forecast as { rows?: { key: string; windows: { label: string; exhaustAt: number | null; beforeReset: boolean }[] }[] } | null)?.rows
  const w = rows?.find((r) => r.key === accountKey)?.windows.find((x) => x.label === windowLabel)
  if (!w || !w.beforeReset || typeof w.exhaustAt !== 'number') return null
  const ms = w.exhaustAt - Date.now()
  if (ms <= 0) return 'now'
  const h = Math.round(ms / 3_600_000)
  return h >= 48 ? `in ~${Math.round(h / 24)} d` : h >= 1 ? `in ~${h} h` : `in ~${Math.max(1, Math.round(ms / 60_000))} min`
}

export function headerNumbers(s: {
  tree: Tree
  tokensToday: { total: number | null; since: number | null }
  accounts: { list: Account[]; forecast: unknown; error: string | null }
  cost: { workspaces: { tokens: number; [key: string]: unknown }[]; tasks: unknown[]; price: Price | null; money: Record<string, unknown>; note: string | null; error: string | null }
}): HeaderNumbers {
  // Count working and waiting agents
  let working = 0
  let waiting = 0
  for (const agent of Object.values(s.tree.agents)) {
    if (agent.state === 'working') working++
    else if (agent.state === 'waiting') waiting++
  }

  // Find busiest window across all accounts
  let busiest: HeaderNumbers['busiest'] = null
  let highestUsed = -1
  for (const account of s.accounts.list) {
    for (const window of account.windows) {
      if (window.used > highestUsed) {
        highestUsed = window.used
        // Format resetsAt as a human readable string if present
        let resets: string | null = null
        if (typeof window.resetsAt === 'number' && window.resetsAt > 0) {
          const ms = window.resetsAt - Date.now()
          if (ms > 0) {
            const h = Math.floor(ms / 3_600_000)
            const d = Math.floor(h / 24)
            const hRem = h % 24
            if (d > 0) {
              resets = `${d} d ${hRem} h`
            } else {
              resets = `${h} h`
            }
          }
        }
        busiest = {
          label: `${account.label} \u00b7 ${window.label}`,
          pct: window.used,
          runsOut: runsOutOf(s.accounts.forecast, account.key, window.label),
          resets,
        }
      }
    }
  }

  // Total tokens from cost workspaces
  const totalTokens = s.cost.workspaces.reduce((sum, ws) => sum + ws.tokens, 0)

  // Cost string
  const cost = s.cost.price ? formatMoney(totalTokens, s.cost.price) : null

  return {
    working,
    waiting,
    tokensToday: s.tokensToday.total,
    busiest,
    totalTokens,
    cost,
  }
}

export function headerOf(s: CanvasSnapshot): HeaderNumbers {
  return headerNumbers({ tree: s.tree, tokensToday: s.tokensToday, accounts: s.accounts, cost: s.cost })
}
