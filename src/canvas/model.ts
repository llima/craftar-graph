// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The approved Canvas mockup (2026-12-18) ported to real data.

import type { Tree, TreeAgent, TreeSubagent, NodeState } from '../types'
import type { LogLine } from '../canvas-console'
import type { Account } from '../accounts'
import { formatMoney, type Price } from '../price'
import type { CanvasSnapshot } from '../worker'

export type CanvasCard = {
  id: string
  name: string
  engine: string
  state: NodeState
  project: string
  branch: string
  kind: 'chat' | 'terminal'
}

export type Look = 'working' | 'needs' | 'waits' | 'done'

export type CanvasNode = {
  card: CanvasCard
  size: 'agent' | 'worker'
  look: Look
  what: string | null
  log: LogLine[]
  subagents: TreeSubagent[]
  workerOf: string | null
  since: number | null
  x: number
  y: number
  w: number
  h: number
}

export type Region = {
  id: string
  kind: 'project' | 'wt' | 'idle'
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
}

export type Edge = {
  from: string
  to: string
  kind: 'link' | 'run'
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
  }
}

export function lookOf(agent: TreeAgent): Look {
  if (agent.state === 'waiting') return 'needs'
  if (agent.state === 'working' && agent.monitoring) return 'waits'
  if (agent.state === 'working') return 'working'
  return 'done'
}

// Layout constants from the mockup
const SZ = { agent: [320, 210], worker: [280, 180] } as const
const PAD = 20
const HEAD = 52
const GX = 24
const VY = 56
const WG = 16
const TILE_GAP = 24
const P_PAD = 24
const P_HEAD = 64
const P_INNER = 1700

function rank(agents: TreeAgent[]): number {
  // 0 when any agent needs you, 1 otherwise
  for (const a of agents) {
    if (lookOf(a) === 'needs') return 0
  }
  return 1
}

type TileInfo = {
  id: string
  branch: string
  run: string | null
  agents: TreeAgent[]
  coord: TreeAgent | null
  columns: { agent: TreeAgent; workers: TreeAgent[] }[]
  need: boolean
  mostRecentUpdatedAt: number
}

function tileOf(tile: TileInfo): { w: number; h: number; cols: number[] } {
  const cols = tile.columns.map((col) => Math.max(SZ.agent[0], col.workers.length * (SZ.worker[0] + WG) - WG))
  const cw = cols.reduce((s, c) => s + c, 0) + GX * Math.max(0, cols.length - 1)
  const hasWorkers = tile.columns.some((col) => col.workers.length > 0)
  const ht = HEAD + (tile.coord ? SZ.agent[1] + VY : 0) + SZ.agent[1] + (hasWorkers ? VY + SZ.worker[1] : 0) + PAD
  return { w: Math.max(cw, SZ.agent[0]) + 2 * PAD, h: ht, cols }
}

/** Collect all agents whose worktreeId matches the given worktree id */
function collectWorktreeAgents(wtId: string, tree: Tree): TreeAgent[] {
  return Object.values(tree.agents).filter((a) => a.worktreeId === wtId)
}

export function layoutCanvas(tree: Tree, logs: Record<string, LogLine[]>): { regions: Region[]; nodes: CanvasNode[]; edges: Edge[]; width: number; height: number } {
  const regions: Region[] = []
  const nodes: CanvasNode[] = []
  const edges: Edge[] = []

  let px = 0

  for (const project of tree.projects) {
    // Build tiles for each worktree that has agents
    const tiles: TileInfo[] = []
    const idleItems: { id: string; branch: string }[] = []

    for (const wt of project.worktrees) {
      const wtAgents = collectWorktreeAgents(wt.id, tree)
      if (wtAgents.length === 0) {
        // No agents: fold into idle
        idleItems.push({ id: wt.id, branch: wt.branch ?? wt.label })
        continue
      }

      // Find coordinator (first agent with role coordinator)
      const coord = wtAgents.find((a) => a.role === 'coordinator') ?? null

      // Columns: agents that are not the first coordinator and not role 'child'
      // (a second coordinator is also a column)
      const columns: { agent: TreeAgent; workers: TreeAgent[] }[] = []
      for (const a of wtAgents) {
        if (a === coord) continue // skip the first coordinator (it's on top)
        if (a.role === 'child') continue // child agents are workers, not columns
        // Workers are role 'child' agents whose parentId is this agent (wherever they are)
        const workers = Object.values(tree.agents)
          .filter((c) => c.role === 'child' && c.parentId === a.id)
        columns.push({ agent: a, workers })
      }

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
        agents: wtAgents,
        coord,
        columns,
        need: rank(wtAgents) === 0,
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

    // Layout tiles left to right, wrapping
    const inner = P_INNER
    let cx = 0, cy = 0, rowH = 0, maxW = 0

    const projectRegion: Region = {
      id: `project-${project.name}`,
      kind: 'project',
      name: project.name,
      x: px,
      y: 0,
      w: 0,
      h: 0,
    }
    regions.push(projectRegion)

    for (const tile of tiles) {
      const t = tileOf(tile)
      if (cx > 0 && cx + t.w > inner) { cx = 0; cy += rowH + TILE_GAP; rowH = 0 }

      const ax = px + P_PAD + cx
      const ay = P_HEAD + cy

      // Worktree region
      const wtAgentChips: [string, Look][] = []
      if (tile.coord) wtAgentChips.push([tile.coord.agentType.toLowerCase(), lookOf(tile.coord)])
      for (const col of tile.columns) {
        wtAgentChips.push([col.agent.agentType.toLowerCase(), lookOf(col.agent)])
        for (const w of col.workers) wtAgentChips.push([w.agentType.toLowerCase(), lookOf(w)])
      }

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
        nodes.push({
          card,
          size: 'agent',
          look: lookOf(tile.coord),
          what: tile.coord.description,
          log: logs[tile.coord.id] ?? [],
          subagents: tile.coord.subagents,
          workerOf: null,
          since: tile.coord.stateSince,
          x: ax + (t.w - SZ.agent[0]) / 2,
          y: ay + rowY,
          w: SZ.agent[0],
          h: SZ.agent[1],
        })
        rowY += SZ.agent[1] + VY
      }

      // Columns of agents with their workers below
      for (let i = 0; i < tile.columns.length; i++) {
        const col = tile.columns[i]
        const colW = t.cols[i]

        const card = cardOf(tree, col.agent)
        const agentX = ax + ox + (colW - SZ.agent[0]) / 2
        nodes.push({
          card,
          size: 'agent',
          look: lookOf(col.agent),
          what: col.agent.description,
          log: logs[col.agent.id] ?? [],
          subagents: col.agent.subagents,
          workerOf: null,
          since: col.agent.stateSince,
          x: agentX,
          y: ay + rowY,
          w: SZ.agent[0],
          h: SZ.agent[1],
        })

        // Edge from coordinator to agent (run)
        // NOTE: edges are now created after all nodes are placed

        // Workers below
        const ww = col.workers.length * (SZ.worker[0] + WG) - WG
        for (let j = 0; j < col.workers.length; j++) {
          const worker = col.workers[j]
          const wcard = cardOf(tree, worker)
          const workerX = ax + ox + (colW - ww) / 2 + j * (SZ.worker[0] + WG)
          nodes.push({
            card: wcard,
            size: 'worker',
            look: lookOf(worker),
            what: worker.description,
            log: logs[worker.id] ?? [],
            subagents: worker.subagents,
            workerOf: col.agent.title,
            since: worker.stateSince,
            x: workerX,
            y: ay + rowY + SZ.agent[1] + VY,
            w: SZ.worker[0],
            h: SZ.worker[1],
          })

          // Edge from agent to worker (link)
          // NOTE: edges are now created after all nodes are placed
        }

        ox += colW + GX
      }

      cx += t.w + TILE_GAP
      rowH = Math.max(rowH, t.h)
      maxW = Math.max(maxW, cx - TILE_GAP)
    }

    cy += rowH + TILE_GAP

    // Idle row
    if (idleItems.length > 0) {
      regions.push({
        id: `${project.name}-idle`,
        kind: 'idle',
        project: project.name,
        x: px + P_PAD,
        y: P_HEAD + cy,
        w: Math.max(maxW, inner),
        h: 52,
        items: idleItems,
      })
      cy += 52 + TILE_GAP
    }

    // Update project region size
    projectRegion.w = Math.max(maxW, inner) + 2 * P_PAD
    projectRegion.h = P_HEAD + cy

    // Meta text - store raw data, not HTML
    const nAgents = tiles.reduce((s, t) => s + t.agents.length, 0)
    const nNeeds = tiles.filter((t) => t.need).length
    // Format: "N worktrees \u00b7 M agents" or "N worktrees \u00b7 M agents \u00b7 K need you"
    projectRegion.meta = nNeeds > 0
      ? `${project.worktrees.length} worktrees \u00b7 ${nAgents} agents \u00b7 ${nNeeds} need you`
      : `${project.worktrees.length} worktrees \u00b7 ${nAgents} agents`

    px += projectRegion.w + 80
  }

  const width = px > 0 ? px - 80 : 0
  const height = Math.max(...regions.filter((r) => r.kind === 'project').map((r) => r.h), 0)

  // Create edges: one edge per drawn agent whose parentId is drawn
  const drawnIds = new Set(nodes.map((n) => n.card.id))
  for (const node of nodes) {
    const agent = tree.agents[node.card.id]
    if (agent && agent.parentId && drawnIds.has(agent.parentId)) {
      edges.push({
        from: agent.parentId,
        to: agent.id,
        kind: agent.source === 'craftar-run' ? 'run' : 'link',
      })
    }
  }

  return { regions, nodes, edges, width, height }
}

export type HeaderNumbers = {
  working: number
  waiting: number
  tokensToday: number | null
  busiest: { label: string; pct: number; runsOut: string | null; resets: string | null } | null
  totalTokens: number
  cost: string | null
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
        // Extract runsOut from forecast if it has that property
        const fc = s.accounts.forecast as { runsOut?: string | null } | null
        busiest = {
          label: `${account.label} \u00b7 ${window.label}`,
          pct: window.used,
          runsOut: fc?.runsOut ?? null,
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
