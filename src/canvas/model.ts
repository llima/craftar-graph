// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The approved Canvas mockup (2026-12-18) ported to real data.

import { routeAround, type Leave } from './routes'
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

/**
 * What stands in a row below an agent: an agent with its own row below it, a grid of agents with nothing below them, or
 * the block of its subagents. `w` is the room it takes with all that is below it, `h` the height of its own level only.
 */
type Branch = { agent: TreeAgent; size: 'agent' | 'worker'; below: Block[]; w: number; h: number }
type Grid = { cells: Branch[]; cols: number; cw: number; ch: number; w: number; h: number }
type Subs = { of: TreeAgent; cols: number; w: number; h: number }
type Block = Branch | Grid | Subs

const rowOf = (row: Block[], gap = WG): number => row.reduce((s, b) => s + b.w + gap, 0) - gap
const agentsOf = (row: Block[]): TreeAgent[] => row.flatMap((b) => ('agent' in b ? [b.agent, ...agentsOf(b.below)] : 'cells' in b ? b.cells.map((c) => c.agent) : []))
const colsOf = (n: number): number => (n <= 2 ? n : n <= 4 ? 2 : 3)
/** The room of n small cards in rows of one to three, each with a gutter at its left for its line. */
const roomOf = (n: number, w: number, h: number): { cols: number; w: number; h: number } => {
  const cols = colsOf(n), rows = Math.ceil(n / cols)
  return { cols, w: cols * (w + WG), h: rows * h + (rows - 1) * WG }
}
const subsOf = (agent: TreeAgent): Subs[] => (agent.subagents.length > 0 ? [{ of: agent, ...roomOf(agent.subagents.length, SZ.sub[0], SZ.sub[1]) }] : [])
const gridOf = (cells: Branch[]): Grid => {
  const cw = Math.max(...cells.map((c) => c.w)), ch = Math.max(...cells.map((c) => c.h))
  return { cells, cw, ch, ...roomOf(cells.length, cw, ch) }
}

/**
 * The levels of a frame, by depth. They are shared by all that stands in it, so that between two of them a strip with no
 * card goes from side to side: the lines to other frames use it.
 */
type Levels = { y: number[]; bottom: number[] }
function levelsOf(row: Block[], top: number): Levels {
  const h: number[] = []
  const visit = (blocks: Block[], depth: number): void => {
    for (const b of blocks) {
      h[depth] = Math.max(h[depth] ?? 0, b.h)
      if ('agent' in b) visit(b.below, depth + 1)
    }
  }
  visit(row, 0)
  const y = h.map((_, i) => top + h.slice(0, i).reduce((s, x) => s + x + VY, 0))
  return { y, bottom: y.map((v, i) => v + h[i]) }
}

/** An order that does not depend on the one Orca lists the agents in. */
const inOrder = (a: TreeAgent, b: TreeAgent): number => a.title.localeCompare(b.title, 'en', { numeric: true }) || (a.id < b.id ? -1 : 1)

/**
 * Who stands below whom. An agent stands below the one that started it when both work in one worktree, whatever the link
 * between them, and a child agent also when it works in another one. The others stand on top in their own worktree, and
 * so does one of a cycle of parents. So following `below` from those on top reaches every agent of the tree once.
 */
function family(tree: Tree) {
  const agents = Object.values(tree.agents).sort(inOrder)
  const parentOf = (a: TreeAgent): TreeAgent | null => {
    const p = a.parentId ? tree.agents[a.parentId] : undefined
    return p && (a.role === 'child' || p.worktreeId === a.worktreeId) ? p : null
  }
  const top = new Set<string>()
  const settled = new Set<string>()
  for (const a of agents) {
    const path = new Set<string>()
    for (let x = a; !settled.has(x.id);) {
      const p = path.has(x.id) ? null : parentOf(x)
      path.add(x.id)
      if (!p) { top.add(x.id); break }
      x = p
    }
    for (const x of path) settled.add(x)
  }
  const started = (a: TreeAgent): TreeAgent[] => agents.filter((x) => !top.has(x.id) && parentOf(x) === a)
  const count = (a: TreeAgent): number => started(a).reduce((n, x) => n + 1 + count(x), 0)
  const leads = (a: TreeAgent): boolean => (a.run !== null && a.source !== 'craftar-run') || agents.some((x) => x.parentId === a.id && x.source === 'craftar-run')

  const branch = (agent: TreeAgent, size: 'agent' | 'worker', inBots = false): Branch => {
    const row = below(agent, inBots)
    return { agent, size, below: row, w: Math.max(SZ[size][0], rowOf(row)), h: SZ[size][1] }
  }
  /** Agents in one row; more than three with nothing below them go together in a grid at its end. */
  const rowFor = (list: TreeAgent[], inBots: boolean): Block[] => {
    const row = [...list].sort(inOrder).map((a) => branch(a, a.source === 'craftar-run' && !inBots ? 'agent' : 'worker', inBots))
    const alone = row.filter((b) => b.below.length === 0)
    return alone.length > 3 ? [...row.filter((b) => b.below.length > 0), gridOf(alone)] : row
  }
  const below = (agent: TreeAgent, inBots = false, more: TreeAgent[] = []): Block[] => [...rowFor([...started(agent), ...more], inBots), ...subsOf(agent)]
  /** The one that leads a run first, then the one with the most agents below it, else as they come. */
  const ranked = (list: TreeAgent[]): TreeAgent[] => [...list].sort((a, b) => Number(leads(b)) - Number(leads(a)) || count(b) - count(a))
  return {
    branch, below, ranked,
    isTop: (a: TreeAgent): boolean => top.has(a.id),
    /** Those on top in a worktree, in the order they are drawn. */
    topsOf: (worktreeId: string): TreeAgent[] => ranked(agents.filter((a) => a.worktreeId === worktreeId && top.has(a.id))),
    /** A bot's card stands on top, whoever started its agent. */
    raise: (a: TreeAgent): void => { top.add(a.id) },
  }
}

type TileInfo = {
  id: string
  branch: string
  run: string | null
  agents: TreeAgent[] // every agent drawn in the tile, in the order of their cards
  row: Branch[] // the agents on top, each with its tree below it
  need: boolean // one of them waits for the person
  mostRecentUpdatedAt: number
}

function tileOf(tile: TileInfo): { w: number; h: number } {
  return { w: Math.max(SZ.agent[0], rowOf(tile.row, GX)) + 2 * PAD, h: (levelsOf(tile.row, HEAD).bottom.at(-1) ?? HEAD) + PAD }
}

/** Collect all agents whose worktreeId matches the given worktree id */
function collectWorktreeAgents(wtId: string, tree: Tree): TreeAgent[] {
  return Object.values(tree.agents).filter((a) => a.worktreeId === wtId)
}

export function layoutCanvas(tree: Tree, logs: Record<string, LogLine[]>, extras?: CanvasExtras): { regions: Region[]; nodes: CanvasNode[]; subs: SubCard[]; edges: Edge[]; width: number; height: number } {
  const regions: Region[] = []
  const nodes: CanvasNode[] = []
  const subs: SubCard[] = []
  const edges: Edge[] = []
  const ext = extras ?? { bots: [], projects: {}, tokens: {} }

  const { isTop, topsOf, ranked, below, branch, raise } = family(tree)

  // Build bot cards: one per worktree whose bot is set (the card of the agent that stands on top there),
  // then one per listed bot with no such worktree
  type BotCardInfo = {
    botName: string
    botInfo: CanvasExtras['bots'][0] | null
    agent: TreeAgent | null
    wt: TreeWorktree | null
    log: LogLine[]
    otherAgents: TreeAgent[] // the others on top in this worktree
  }
  const botCards: BotCardInfo[] = []
  const usedBotNames = new Set<string>()

  for (const p of tree.projects) {
    for (const wt of p.worktrees) {
      if (!wt.bot) continue
      const wtAgents = collectWorktreeAgents(wt.id, tree)
      const firstAgent = ranked(wtAgents.filter(isTop))[0] ?? wtAgents[0] ?? null
      if (firstAgent) raise(firstAgent)
      const botInfo = ext.bots.find((b) => b.name === wt.bot) ?? null
      botCards.push({ botName: wt.bot, botInfo, agent: firstAgent, wt, log: firstAgent ? (logs[firstAgent.id] ?? []) : [], otherAgents: wtAgents.filter((a) => a !== firstAgent && isTop(a)) })
      usedBotNames.add(wt.bot)
    }
  }

  // Add listed bots with no worktree
  for (const b of ext.bots) {
    if (!usedBotNames.has(b.name)) {
      botCards.push({ botName: b.name, botInfo: b, agent: null, wt: null, log: [], otherAgents: [] })
    }
  }

  // For the lines: the agents that stand in the row of the one that started them, the line into a cell of a grid, and how a
  // line to another frame leaves a card (down to the strip below its level, in a grid through the gutter at its left).
  const placed = new Set<string>()
  const into = new Map<string, string>()
  const leave = new Map<string, Leave>()

  type Above = { id: string; title: string; cx: number; bottom: number }

  // An agent's subagents. Each line goes down the gutter at its card's left, so that it crosses no other card.
  const placeSubs = (b: Subs, x: number, y: number, frame: string, by: Above): void => {
    b.of.subagents.forEach((s, i) => {
      const sx = x + WG + (i % b.cols) * (SZ.sub[0] + WG)
      const sy = y + Math.floor(i / b.cols) * (SZ.sub[1] + WG)
      subs.push({
        id: s.id, parent: b.of.id, frame, engine: b.of.agentType.toLowerCase(), type: s.agentType, task: s.description,
        look: s.state === 'waiting' ? 'idle' : s.state, since: s.startedAt,
        link: `M${by.cx},${by.bottom} V${y - VY / 2} H${sx - WG / 2} V${sy + SZ.sub[1] / 2} H${sx}`,
        x: sx, y: sy, w: SZ.sub[0], h: SZ.sub[1],
      })
    })
  }

  const placeCard = ({ agent, size }: Branch, x: number, y: number, frame: string, ws: string, by: Above | null): void => {
    if (by && agent.parentId === by.id) placed.add(agent.id)
    nodes.push({
      frame,
      card: cardOf(tree, agent),
      size,
      look: lookOf(agent),
      what: agent.description,
      log: logs[agent.id] ?? [],
      workerOf: size === 'worker' && by ? by.title : null,
      since: agent.stateSince,
      avatar: null,
      foot: { left: null, ws, host: 'this computer', tok: ext.tokens[agent.id] ?? null, age: agent.stateSince },
      paused: false,
      x,
      y,
      w: SZ[size][0],
      h: SZ[size][1],
    })
  }

  // A row centred on cx at one level, below the card `by` or on top of its worktree, each agent with its own row below it
  const placeRow = (row: Block[], cx: number, levels: Levels, depth: number, frame: string, ws: string, by: Above | null, gap = WG): void => {
    const y = levels.y[depth], bottom = levels.bottom[depth]
    let x = cx - rowOf(row, gap) / 2
    for (const b of row) {
      if ('agent' in b) {
        const mid = x + b.w / 2
        placeCard(b, mid - SZ[b.size][0] / 2, y, frame, ws, by)
        leave.set(b.agent.id, { bottom })
        placeRow(b.below, mid, levels, depth + 1, frame, ws, { id: b.agent.id, title: b.agent.title, cx: mid, bottom: y + b.h })
      } else if ('cells' in b) {
        for (const [i, cell] of b.cells.entries()) {
          const gutter = x + WG / 2 + (i % b.cols) * (b.cw + WG), top = y + Math.floor(i / b.cols) * (b.ch + WG)
          const mid = gutter + WG / 2 + b.cw / 2
          placeCard(cell, mid - cell.w / 2, top, frame, ws, by)
          leave.set(cell.agent.id, { bottom, gutter })
          if (by) into.set(cell.agent.id, `M${by.cx},${by.bottom} V${y - VY / 2} H${gutter} V${top - 8} H${mid} V${top}`)
        }
      } else if (by) {
        placeSubs(b, x, y, frame, by)
      }
      x += b.w + gap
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
    const botCardBottom = botCardTop + SZ.bot[1]
    const unders = botCards.map((bc) => (bc.agent ? below(bc.agent, true, bc.otherAgents) : []))
    const levels = levelsOf(unders.flat(), botCardBottom + VY) // one for all bots

    let rowLeft = bx // where the next row of worker cards may start
    let right = 0 // the right edge of the cards so far

    for (const [i, bc] of botCards.entries()) {
      const id = bc.agent ? bc.agent.id : `bot:${bc.botInfo?.id ?? bc.botName}`
      const engine = (bc.botInfo?.agent || bc.agent?.agentType || '').toLowerCase()
      const state = bc.agent ? bc.agent.state : 'done' as NodeState
      const look = bc.agent ? lookOf(bc.agent) : 'done' as Look
      const paused = bc.botInfo?.paused ?? false
      const chats = bc.botInfo?.chats ?? 0
      const avatar = bc.botInfo?.avatar ?? null
      const foot = { left: count(chats, 'chat'), ws: null, host: 'this computer', tok: bc.agent ? (ext.tokens[bc.agent.id] ?? null) : null, age: bc.agent?.stateSince ?? null }

      // In a row under its card: what the bot's own agent started, and the others on top in its worktree
      const under = unders[i]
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

      if (bc.agent) leave.set(bc.agent.id, { bottom: botCardBottom })
      if (bc.agent && under.length > 0) {
        const cx = bx + SZ.bot[0] / 2
        placeRow(under, cx, levels, 0, 'bots', bc.wt?.branch ?? '', { id: bc.agent.id, title: bc.botName, cx, bottom: botCardBottom })
        const rowRight = cx + rowOf(under) / 2
        rowLeft = rowRight + WG
        right = Math.max(right, rowRight)
      }

      right = Math.max(right, bx + SZ.bot[0])
      bx += SZ.bot[0] + 24
    }

    // Bots region width: the right edge of its cards + 30
    botsRegionWidth = right + 30

    // Bots region height: down to the lowest card + 30
    botsRegionHeight = (levels.bottom.at(-1) ?? botCardBottom) + 30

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

      const row = topsOf(wt.id).map((a) => branch(a, 'agent'))
      const drawn = agentsOf(row)

      // Most recent updatedAt among all agents
      const mostRecentUpdatedAt = Math.max(...wtAgents.map((a) => a.updatedAt ?? 0))

      tiles.push({
        id: wt.id,
        branch: wt.branch ?? wt.label,
        run: drawn.find((a) => a.run)?.run ?? null,
        agents: drawn,
        row,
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

      placeRow(tile.row, ax + t.w / 2, levelsOf(tile.row, ay + HEAD), 0, projectRegion.id, tile.branch, null, GX)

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
  const at = new Map(nodes.map((n) => [n.card.id, n]))
  for (const node of nodes) {
    const agent = tree.agents[node.card.id]
    const from = agent?.parentId ? at.get(agent.parentId) : undefined
    if (!from) continue
    const path = placed.has(agent.id) ? into.get(agent.id) : routeAround(from, node, regions, leave.get(from.card.id)!)
    edges.push({ from: from.card.id, to: agent.id, kind: agent.source === 'craftar-run' ? 'run' : 'link', ...(path ? { path } : {}) })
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
