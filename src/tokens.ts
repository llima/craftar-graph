// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/tokens.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Token counter from Orca's session history (`agent.listSessions`, this computer only).
// Orca stores only the total count per session, so "today" = total now minus total at start of day.
// The plugin stores the day baseline in memory, not in storage.

import { dropWrappers } from './console'
import type { TreeAgent } from './types'

/** A row from `agent.listSessions` (only the fields we read). */
export type RawSession = {
  sessionId: string
  agent: string
  title: string
  workspaceId: string | null
  createdAt: number | null
  updatedAt: number
  totalTokens: number
  running: boolean
}

export type TokenDay = {
  /** Local date `YYYY-MM-DD`. */
  day: string
  /** When the plugin first counted in this day. */
  since: number
  /** Each session's count at the start of the day (or when the plugin first saw it). */
  base: Record<string, number>
  /** Sessions that worked today before the plugin saw them: their "today" is undercounted. */
  partial: string[]
}

/** Agents that do not write tokens to Orca's history: 0 means "no data" for them. */
const NO_TOKEN_AGENTS = new Set(['antigravity'])

export function hasTokenData(s: RawSession): boolean {
  return !(NO_TOKEN_AGENTS.has(s.agent) && !s.totalTokens)
}

export function dayKey(now: number): string {
  const d = new Date(now)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function dayStart(now: number): number {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Updates the day baseline with new sessions; a new day starts the baseline over. */
export function updateDay(prev: TokenDay | null, sessions: RawSession[], now: number): { day: TokenDay; changed: boolean } {
  const key = dayKey(now)
  const start = dayStart(now)
  const rolled = !prev || prev.day !== key
  // The plugin was running at midnight: current counts are the day's baseline.
  const fromMidnight = Boolean(prev && rolled && prev.day === dayKey(start - 1))
  const day: TokenDay = rolled ? { day: key, since: fromMidnight ? start : now, base: {}, partial: [] } : { ...prev!, base: { ...prev!.base }, partial: [...prev!.partial] }
  let changed = rolled
  for (const s of sessions) {
    if (!hasTokenData(s) || s.sessionId in day.base) continue
    changed = true
    if ((s.createdAt ?? 0) >= start) {
      day.base[s.sessionId] = 0
    } else {
      day.base[s.sessionId] = s.totalTokens
      // Worked today before the plugin started counting: part of today's count is not visible.
      if (s.updatedAt >= start && day.since > start + 60_000 && !fromMidnight) day.partial.push(s.sessionId)
    }
  }
  return { day, changed }
}

export function todayOf(day: TokenDay, s: RawSession): number | null {
  if (!hasTokenData(s)) return null
  const base = day.base[s.sessionId]
  if (base === undefined) return null
  return Math.max(0, s.totalTokens - base)
}

export function todayTotal(day: TokenDay, sessions: RawSession[]): { total: number | null; since: number | null } {
  let total = 0
  let any = false
  for (const s of sessions) {
    const t = todayOf(day, s)
    if (t === null) continue
    any = true
    total += t
  }
  return { total: any ? total : null, since: day.partial.length > 0 ? day.since : null }
}

/**
 * Finds a history session for an agent in a workspace. First by orcaSessionId, then by title,
 * then the only running session in that workspace when there is exactly one unmatched agent there.
 * Sessions are matched by worktreeId or worktreeSelector (address.worktree), as Orca writes the
 * selector for git worktrees.
 */
export function matchSessions(
  agents: TreeAgent[],
  sessions: RawSession[]
): Map<string, RawSession> {
  const out = new Map<string, RawSession>()
  const used = new Set<string>()
  const byWs = new Map<string, RawSession[]>()
  for (const s of sessions) if (s.workspaceId) byWs.set(s.workspaceId, [...(byWs.get(s.workspaceId) ?? []), s])

  // Helper to get sessions for a workspace, matching by worktreeId or worktreeSelector
  const sessionsFor = (a: TreeAgent): RawSession[] => {
    const byId = byWs.get(a.worktreeId) ?? []
    if (a.worktreeSelector && a.worktreeSelector !== a.worktreeId) {
      const bySel = byWs.get(a.worktreeSelector) ?? []
      // Merge without duplicates
      const merged = [...byId]
      for (const s of bySel) if (!byId.includes(s)) merged.push(s)
      return merged
    }
    return byId
  }

  // Pass 0: match by orcaSessionId.
  for (const a of agents) {
    if (!a.orcaSessionId) continue
    const session = sessions.find((s) => s.sessionId === a.orcaSessionId)
    if (session && !used.has(session.sessionId)) {
      out.set(a.id, session)
      used.add(session.sessionId)
    }
  }

  // The agent's name lost the tags around pasted text (model.ts); the session's title still has them.
  const norm = (t: string | null | undefined) => dropWrappers(t).replace(/\s+/g, ' ').trim().toLowerCase()
  // Pass 1: match by title; take the most recently updated when there are several.
  for (const a of agents) {
    if (out.has(a.id) || !a.worktreeId) continue
    const titles = new Set([norm(a.title), norm(a.description)].filter(Boolean))
    const hit = sessionsFor(a)
      .filter((s) => !used.has(s.sessionId) && titles.has(norm(s.title)))
      .sort((x, y) => Number(y.running) - Number(x.running) || y.updatedAt - x.updatedAt)[0]
    if (hit) {
      out.set(a.id, hit)
      used.add(hit.sessionId)
    }
  }

  // Pass 2: one unmatched agent and one running session in the workspace.
  const left = new Map<string, TreeAgent[]>()
  for (const a of agents) if (a.worktreeId && !out.has(a.id)) left.set(a.worktreeId, [...(left.get(a.worktreeId) ?? []), a])
  for (const [ws, list] of left) {
    if (list.length !== 1) continue
    const a = list[0]
    const running = sessionsFor(a).filter((s) => s.running && !used.has(s.sessionId))
    if (running.length === 1) {
      out.set(a.id, running[0])
      used.add(running[0].sessionId)
    }
  }
  return out
}
