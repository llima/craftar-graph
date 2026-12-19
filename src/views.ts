// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Feed and Tasks (spec 64 G21), from what is already read: the Canvas and the side panel draw the same rows.

import type { Tree, TreeAgent } from './types'
import { maskSecrets } from './console'
import { stuckText } from './stuck'

export type Look = 'working' | 'needs' | 'waits' | 'done'

export function lookOf(agent: TreeAgent): Look {
  if (agent.state === 'waiting') return 'needs'
  if (agent.state === 'working' && agent.monitoring) return 'waits'
  if (agent.state === 'working') return 'working'
  return 'done'
}

export const LABEL: Record<string, string> = {
  working: 'working',
  needs: 'needs you',
  waits: 'waits for workers',
  done: 'finished',
  paused: 'paused',
}

/** The mark an agent of a team puts before its text: an emoji and a name in brackets, or one of those names alone. */
const TEAM_MARK = /^(?:\p{Extended_Pictographic}\uFE0F?\s*\[[^\]]{1,60}\]|\[(?:AGENTE?\s+\d+|COORDENADOR|COORDINATOR)\])[\s:,]*/u

/** A text for one line: without the team marks that open it and without line breaks. Text of only a mark stays. */
export function plainLine(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  let out = flat
  for (let next = out.replace(TEAM_MARK, ''); next !== out; next = out.replace(TEAM_MARK, '')) out = next
  return out || flat
}

/** Format age in short form: "9 min", "2 h", "1 d" */
export function shortAge(since: number | null, now?: number): string {
  if (since === null) return ''
  const ms = (now ?? Date.now()) - since
  if (ms < 60_000) return 'now'
  const min = Math.floor(ms / 60_000)
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} h`
  const d = Math.floor(h / 24)
  return `${d} d`
}

export function formatTime(ms: number): string {
  const d = new Date(ms)
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
}

/**
 * Parses the progress from text: the LAST "progress N%" mark, the form Swarm Graph's Tasks view reads (the rule only: this code is written here, not copied).
 * Case insensitive, optional ** around the word, optional :, spaces, a number, optional space, %.
 * Never a bare N% without the word. Clamped to 100. Returns null when no match or no text.
 */
export function parseProgress(text: string | null | undefined): number | null {
  if (!text) return null
  // Pattern: optional **, the word progress, optional **, optional :, spaces, number, optional space, %
  const pattern = /\*{0,2}progress\*{0,2}:?\s*(\d+)\s*%/gi
  let last: number | null = null
  const matches = text.matchAll(pattern)
  for (const match of matches) {
    const n = parseInt(match[1], 10)
    last = Math.min(n, 100)
  }
  return last
}

export type TaskRow = {
  id: string
  task: string
  agent: string
  engine: string
  label: string
  progress: number | null
  branch: string
  look: Look
  since: number | null
}

/** Order for task row sorting: needs you first, then working, then waits, then done. */
const LOOK_ORDER: Record<Look, number> = { needs: 0, working: 1, waits: 2, done: 3 }

/**
 * Builds task rows for the Tasks view: one row per agent.
 * Order: needs you, then working, then waits for workers, then finished; stable inside each group (tree order).
 */
export function taskRows(tree: Tree): TaskRow[] {
  const rows: TaskRow[] = []
  const agents = Object.values(tree.agents)

  // Create rows with their tree order preserved
  const withOrder: { row: TaskRow; order: number }[] = []
  let order = 0
  for (const agent of agents) {
    const look = lookOf(agent)
    // Find the worktree for the branch
    let branch = ''
    for (const proj of tree.projects) {
      for (const wt of proj.worktrees) {
        if (wt.id === agent.worktreeId) {
          branch = wt.branch ?? wt.label
          break
        }
      }
      if (branch) break
    }
    withOrder.push({
      row: {
        id: agent.id,
        task: agent.description ?? agent.title,
        agent: agent.title,
        engine: agent.agentType.toLowerCase(),
        label: LABEL[look] || look,
        progress: parseProgress(agent.lastMessage),
        branch,
        look,
        since: agent.stateSince,
      },
      order: order++,
    })
  }

  // Sort: by look order, then by original tree order for stability
  withOrder.sort((a, b) => {
    const lookDiff = LOOK_ORDER[a.row.look] - LOOK_ORDER[b.row.look]
    if (lookDiff !== 0) return lookDiff
    return a.order - b.order
  })

  for (const { row } of withOrder) {
    rows.push(row)
  }

  return rows
}

export type FeedCard = {
  id: string
  type: 'waits for an answer' | 'needs a look'
  title: string
  project: string
  branch: string
  agent: string
  engine: string
  at: number | null
  why: string | null
  look: Look
}

/**
 * Builds feed cards for the Feed view: one per waiting agent (type "waits for an answer"),
 * then one per stuck agent (type "needs a look"). Nothing else.
 */
export function feedCards(tree: Tree): FeedCard[] {
  const cards: FeedCard[] = []

  // Waiting agents: state === 'waiting'
  for (const agent of Object.values(tree.agents)) {
    if (agent.state !== 'waiting') continue
    // Title: the open question, else the first non-empty line of the masked lastMessage, else the agent's title
    let title = agent.title
    if (agent.asks) title = agent.asks
    else if (agent.lastMessage) {
      const lines = agent.lastMessage.split('\n').map((l) => l.trim()).filter((l) => l)
      if (lines.length > 0) {
        title = maskSecrets(lines[0])
      }
    }
    // Find project and branch
    let project = agent.project ?? ''
    let branch = ''
    for (const proj of tree.projects) {
      for (const wt of proj.worktrees) {
        if (wt.id === agent.worktreeId) {
          project = proj.name
          branch = wt.branch ?? wt.label
          break
        }
      }
      if (branch) break
    }
    cards.push({ id: agent.id, type: 'waits for an answer', title, project, branch, agent: agent.title, engine: agent.agentType.toLowerCase(), at: agent.stateSince ?? null, why: null, look: 'needs' })
  }

  // Stuck agents: stuck is set
  for (const agent of Object.values(tree.agents)) {
    if (!agent.stuck) continue
    // Skip if already added as waiting
    if (agent.state === 'waiting') continue
    // Title: first non-empty line of masked lastMessage, else agent title
    let title = agent.title
    if (agent.lastMessage) {
      const lines = agent.lastMessage.split('\n').map((l) => l.trim()).filter((l) => l)
      if (lines.length > 0) {
        title = maskSecrets(lines[0])
      }
    }
    // Find project and branch
    let project = agent.project ?? ''
    let branch = ''
    for (const proj of tree.projects) {
      for (const wt of proj.worktrees) {
        if (wt.id === agent.worktreeId) {
          project = proj.name
          branch = wt.branch ?? wt.label
          break
        }
      }
      if (branch) break
    }
    cards.push({ id: agent.id, type: 'needs a look', title, project, branch, agent: agent.title, engine: agent.agentType.toLowerCase(), at: agent.stateSince ?? null, why: stuckText(agent.stuck), look: lookOf(agent) })
  }

  return cards
}

/** How many agents wait for the person: the number on the Feed tab. */
export const waitingCount = (cards: FeedCard[]): number => cards.filter((c) => c.type === 'waits for an answer').length
