// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/digest.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The Today section: the digest computed on demand from buildDigest of digest.ts.
// No cards, no store, no ledger, no schedule, no model retell. English only, no dash, every text masked.

import type { Tree, TreeAgent } from './types'
import type { Account } from './accounts'
import type { CleanupRow, CleanupMerge } from './cleanup'
import { maskSecrets } from './console'
import { stuckText } from './stuck'
import { t } from './i18n'

/** How many items to show in the digest list. */
export const DIGEST_ITEMS = 8
/** Window limit at or above this percent is considered tight and shown in the digest. */
export const DIGEST_TIGHT = 70
/** Maximum entries in the Today section. */
const MAX_ENTRIES = 20
/** Finished agents kept for one day. */
const FINISHED_MS = 24 * 60 * 60 * 1000

export type TodayKind = 'waiting' | 'stuck' | 'done' | 'cleanup' | 'limit'
export type CleanupRowSummary = { name: string; idleDays: number | null; merge: CleanupMerge | null; outcome: string | null }
export type TodayEntry = { kind: TodayKind; id: string; at: number; title: string; line: string; agentId: string | null; worktreeKey?: string; row?: CleanupRowSummary }
export type Digest = {
  since: number
  workers: { working: number; waiting: number; done: number }
  stuck: number
  tokens: { spent: number | null; partial: boolean }
  tightest: { label: string; used: number } | null
}
export type TodayMemory = { since: number; states: Map<string, { state: string; at: number }>; finished: Map<string, { at: number; title: string }> }

export function newTodayMemory(now: number): TodayMemory {
  return { since: now, states: new Map(), finished: new Map() }
}

/** Notes state changes seen since the worker started: working or waiting to done is a finished entry. */
export function noteStates(mem: TodayMemory, tree: Tree, now: number): void {
  for (const agent of Object.values(tree.agents)) {
    const prev = mem.states.get(agent.id)
    const prevState = prev?.state
    // A transition from working or waiting to done marks a finish
    if (agent.state === 'done' && !agent.closedAsk && (prevState === 'working' || prevState === 'waiting')) {
      mem.finished.set(agent.id, { at: now, title: agent.title })
    }
    // Always record the latest state
    mem.states.set(agent.id, { state: agent.state, at: now })
  }
  // Prune finished older than 24 hours
  for (const [id, { at }] of mem.finished) {
    if (now - at > FINISHED_MS) mem.finished.delete(id)
  }
}

export function buildDigest(i: { tree: Tree; tokensToday: { total: number | null; since: number | null } | null; accounts: Account[]; since: number }): Digest {
  const agents = Object.values(i.tree.agents)
  const working = agents.filter((a) => a.state === 'working').length
  const waiting = agents.filter((a) => a.state === 'waiting').length
  // Count done only for agents whose (stateSince ?? updatedAt) >= since
  const done = agents.filter((a) => a.state === 'done' && !a.closedAsk && (a.stateSince ?? a.updatedAt ?? 0) >= i.since).length
  const stuck = agents.filter((a) => a.stuck && (a.stuck.kind === 'idle' || a.stuck.kind === 'loop')).length

  // Find the tightest window at or above DIGEST_TIGHT
  let tightest: { label: string; used: number } | null = null
  for (const acc of i.accounts) {
    for (const w of acc.windows) {
      if (w.used >= DIGEST_TIGHT) {
        if (!tightest || w.used > tightest.used) {
          tightest = { label: `${acc.label} ${w.label}`, used: w.used }
        }
      }
    }
  }

  return {
    since: i.since,
    workers: { working, waiting, done },
    stuck,
    tokens: { spent: i.tokensToday?.total ?? null, partial: i.tokensToday?.since !== null },
    tightest,
  }
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

export function digestLine(d: Digest): string {
  const date = new Date(d.since)
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  const parts: string[] = []

  // Workers summary
  const { working, waiting, done } = d.workers
  parts.push(t('cg.today.working', { n: working }))
  parts.push(t('cg.today.waiting', { n: waiting }))
  // Stuck only when > 0
  if (d.stuck > 0) {
    parts.push(t('cg.today.stuck', { n: d.stuck }))
  }
  // Done since the plugin started counting
  parts.push(t('cg.today.doneSince', { n: done, time: `${hh}:${mm}` }))

  // Tokens
  if (d.tokens.spent !== null) {
    const tokens = formatTokens(d.tokens.spent)
    if (d.tokens.partial) {
      parts.push(t('cg.today.tokensTodayPartial', { tokens }))
    } else {
      parts.push(t('cg.today.tokensToday', { tokens }))
    }
  }

  // Tightest limit
  if (d.tightest) {
    parts.push(t('cg.today.tightest', { label: d.tightest.label, pct: d.tightest.used }))
  }

  return parts.join(', ')
}

function entryOf(kind: TodayKind, id: string, at: number, title: string, line: string, agentId: string | null, worktreeKey?: string, row?: CleanupRowSummary): TodayEntry {
  return { kind, id, at, title: maskSecrets(title), line: maskSecrets(line), agentId, worktreeKey, row }
}

export function todayEntries(i: { tree: Tree; mem: TodayMemory; cleanup: CleanupRow[] | null; accounts: Account[]; now: number }): TodayEntry[] {
  const entries: TodayEntry[] = []

  // waiting: per agent in state waiting (line "waiting for you", or the stuck reason when permission)
  for (const agent of Object.values(i.tree.agents)) {
    if (agent.state === 'waiting') {
      const line = agent.stuck?.kind === 'permission' ? stuckText(agent.stuck) : t('cg.today.waitingForYou')
      entries.push(entryOf('waiting', agent.id, agent.stateSince ?? i.now, agent.title, line, agent.id))
    }
  }

  // stuck: per agent with stuck of kind idle or loop (line stuckText)
  for (const agent of Object.values(i.tree.agents)) {
    if (agent.stuck && (agent.stuck.kind === 'idle' || agent.stuck.kind === 'loop')) {
      entries.push(entryOf('stuck', agent.id, agent.updatedAt ?? i.now, agent.title, stuckText(agent.stuck), agent.id))
    }
  }

  // done: per finished agent noted in memory in the last 24 h
  for (const [agentId, { at, title }] of i.mem.finished) {
    if (i.now - at <= FINISHED_MS) {
      entries.push(entryOf('done', agentId, at, title, t('cg.today.finished'), agentId))
    }
  }

  // cleanup: per Cleanup row with keep === null (only when a scan is cached; never start a scan for it)
  // The entry carries a row summary so the panel shows details without scanning.
  if (i.cleanup) {
    for (const row of i.cleanup) {
      if (row.keep === null) {
        const worktreeKey = row.worktreeId ? `wt:${row.worktreeId}` : (row.id ? `wt:${row.id}` : undefined)
        const idleDays = row.lastActive !== null ? Math.floor((i.now - row.lastActive) / 86_400_000) : null
        const summary: CleanupRowSummary = {
          name: maskSecrets(row.name),
          idleDays,
          merge: row.merge ?? null,
          outcome: row.outcome ? maskSecrets(row.outcome) : null,
        }
        entries.push(entryOf('cleanup', row.id, row.lastActive ?? i.now, row.name, t('cg.today.staleWorkspace'), null, worktreeKey, summary))
      }
    }
  }

  // limit: per window at DIGEST_TIGHT % or more (title the account label, line <window>: <used>% used)
  // Keep at most 4 limit entries (SG limitsOf)
  const limitEntries: TodayEntry[] = []
  for (const acc of i.accounts) {
    for (const w of acc.windows) {
      if (w.used >= DIGEST_TIGHT) {
        limitEntries.push(entryOf('limit', `${acc.key}:${w.label}`, i.now, acc.label, t('cg.today.limitUsed', { window: w.label, pct: w.used }), null))
      }
    }
  }
  limitEntries.sort((a, b) => {
    // Sort by usage descending (extracted from line)
    const usedA = parseInt(a.line.match(/(\d+)%/)?.[1] ?? '0', 10)
    const usedB = parseInt(b.line.match(/(\d+)%/)?.[1] ?? '0', 10)
    return usedB - usedA
  })
  entries.push(...limitEntries.slice(0, 4))

  // Newest first
  entries.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))

  // At most MAX_ENTRIES
  return entries.slice(0, MAX_ENTRIES)
}

/**
 * A key for each entry, in their order. One agent may have several (finished an hour ago, waiting now), and two accounts
 * or workspaces may share an id; Orca draws nothing of a panel where a list repeats a key.
 */
export function todayKeys(entries: readonly TodayEntry[]): string[] {
  const seen = new Map<string, number>()
  return entries.map((e) => {
    const key = `${e.kind}:${e.id}`
    const n = (seen.get(key) ?? 0) + 1
    seen.set(key, n)
    return n === 1 ? key : `${key}#${n}`
  })
}
