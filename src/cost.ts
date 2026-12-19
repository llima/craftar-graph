// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/cost.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Token cost per workspace, PR and task. Pure functions, no I/O.
// Workspace: all sessions with that workspace id. PR: workspaces Orca linked to that PR.
// Task: a root agent's tokens plus all its descendants (by tree edges).

import type { Tree, RawWorktreeWithPR } from './types'
import type { Price } from './price'
import { formatMoney } from './price'
import { workspaceLabel } from './model'
import { maskSecrets } from './console'
import { t } from './i18n'

export type CostSession = { sessionId: string; workspaceId: string | null; totalTokens: number }

export type CostItem = {
  id: string
  kind: 'workspace' | 'pr' | 'task'
  label: string
  project: string | null
  tokens: number
  sessions: number
  workers: number
  workspaces: string[]
  agentId: string | null
}

export type CostView = {
  workspaces: CostItem[]
  tasks: CostItem[]
  price: Price | null
  money: Record<string, string>
  note: string | null
  error: string | null
  /** The workspace with most tokens, also one whose tokens are listed under its pull request. */
  top?: { label: string; tokens: number } | null
}

export const COST_LIST_MAX = 100

type LinkRaw = number | string | { number?: unknown; url?: unknown; iid?: unknown } | null | undefined

export function linkNumber(v: LinkRaw): string | null {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return String(Math.trunc(v))
  if (typeof v === 'string') {
    const m = v.match(/(?:^|\/|#|!)(\d+)\/?$/)
    return m ? m[1] : null
  }
  if (v && typeof v === 'object') {
    const n = typeof v.number === 'number' ? v.number : typeof v.iid === 'number' ? v.iid : null
    if (n) return String(n)
    if (typeof v.url === 'string') return linkNumber(v.url)
  }
  return null
}

/** PR of a worktree from Orca's record (`linkedPR`, or `linkedGitLabMR` for GitLab). */
export function prOf(wt: RawWorktreeWithPR): { key: string; label: string } | null {
  const repo = wt.repo ?? ''
  const pr = linkNumber(wt.linkedPR)
  if (pr) return { key: `${repo}|pr|${pr}`, label: `PR #${pr}` }
  const mr = linkNumber(wt.linkedGitLabMR)
  if (mr) return { key: `${repo}|mr|${mr}`, label: `MR !${mr}` }
  return null
}

export function costView(input: {
  tree: Tree
  worktrees: RawWorktreeWithPR[]
  sessions: CostSession[] | null
  agentTokens: Record<string, number>
  price: Price | null
  note?: string | null
}): CostView {
  const { tree, worktrees, sessions, agentTokens, price, note = null } = input

  // If sessions is null, history is unavailable
  if (sessions === null) {
    return {
      workspaces: [],
      tasks: [],
      price,
      money: {},
      note,
      error: t('cg.cost.unavailable'),
    }
  }

  // Build workspace items
  type Ws = { id: string; label: string; project: string | null; tokens: number; sessions: number; pr: { key: string; label: string } | null }
  const wsByKey = new Map<string, Ws>()

  for (const wt of worktrees) {
    const wtId = wt.worktreeId
    if (!wtId) continue

    // Match by worktreeId or by address.worktree (Orca writes workspaceId as the address.worktree for git worktrees)
    const wtSelector = wt.address?.worktree ?? null

    let tokens = 0
    let sessionCount = 0
    for (const s of sessions) {
      // A session with no workspace is no one's, also not of a row that has no address
      if (s.workspaceId === null || (s.workspaceId !== wtId && s.workspaceId !== wtSelector)) continue
      tokens += Math.max(0, s.totalTokens)
      sessionCount += 1
    }

    if (tokens <= 0) continue

    wsByKey.set(wtId, {
      id: `ws:${wtId}`,
      label: maskSecrets(workspaceLabel(wt)),
      project: wt.repo ?? null,
      tokens,
      sessions: sessionCount,
      pr: prOf(wt),
    })
  }

  const top = [...wsByKey.values()].reduce<Ws | null>((a, b) => (a && a.tokens >= b.tokens ? a : b), null)

  // PR: workspaces with the same PR merge into one row
  const prs = new Map<string, CostItem>()
  const workspaceItems: CostItem[] = []
  for (const w of wsByKey.values()) {
    if (!w.pr) {
      workspaceItems.push({
        id: w.id,
        kind: 'workspace',
        label: w.label,
        project: w.project,
        tokens: w.tokens,
        sessions: w.sessions,
        workers: 0,
        workspaces: [w.label],
        agentId: null,
      })
      continue
    }
    const cur = prs.get(w.pr.key)
    if (!cur) {
      prs.set(w.pr.key, {
        id: `pr:${w.pr.key}`,
        kind: 'pr',
        label: w.pr.label,
        project: w.project,
        tokens: w.tokens,
        sessions: w.sessions,
        workers: 0,
        workspaces: [w.label],
        agentId: null,
      })
    } else {
      cur.tokens += w.tokens
      cur.sessions += w.sessions
      if (!cur.workspaces.includes(w.label)) cur.workspaces.push(w.label)
    }
  }
  workspaceItems.push(...prs.values())

  // Antigravity: sum all agy: sessions with no workspace into one row
  let agyTokens = 0
  for (const s of sessions) {
    if (s.sessionId.startsWith('agy:') && s.workspaceId === null) {
      agyTokens += Math.max(0, s.totalTokens)
    }
  }
  if (agyTokens > 0) {
    workspaceItems.push({
      id: 'agy:all',
      kind: 'workspace',
      label: 'Antigravity',
      project: null,
      tokens: agyTokens,
      sessions: sessions.filter((s) => s.sessionId.startsWith('agy:') && s.workspaceId === null).length,
      workers: 0,
      workspaces: [],
      agentId: null,
    })
  }

  // Task items: one per root agent (no parent), with tokens from itself and all descendants
  const agents = Object.values(tree.agents)
  const children = new Map<string, string[]>()
  for (const a of agents) {
    if (a.parentId) {
      children.set(a.parentId, [...(children.get(a.parentId) ?? []), a.id])
    }
  }

  const subtree = new Map<string, { tokens: number; workers: number }>()
  const sum = (id: string, depth = 0): { tokens: number; workers: number } => {
    const hit = subtree.get(id)
    if (hit) return hit
    let tokens = agentTokens[id] ?? 0
    let workers = 0
    if (depth < 20) {
      for (const c of children.get(id) ?? []) {
        const s = sum(c, depth + 1)
        tokens += s.tokens
        if (agentTokens[c] || s.workers > 0) workers += 1 + s.workers
      }
    }
    const r = { tokens, workers }
    subtree.set(id, r)
    return r
  }

  const taskItems: CostItem[] = []
  for (const a of agents) {
    // Only root agents (no parent)
    if (a.parentId) continue
    const s = sum(a.id)
    if (s.tokens <= 0) continue
    taskItems.push({
      id: `task:${a.id}`,
      kind: 'task',
      label: a.title,
      project: a.project,
      tokens: s.tokens,
      sessions: 1 + s.workers,
      workers: s.workers,
      workspaces: [a.worktreeLabel],
      agentId: a.id,
    })
  }

  // Sort by tokens descending then label (code point)
  const desc = (a: CostItem, b: CostItem) => {
    const diff = b.tokens - a.tokens
    if (diff !== 0) return diff
    if (a.label < b.label) return -1
    if (a.label > b.label) return 1
    return 0
  }

  const workspacesSorted = workspaceItems.sort(desc).slice(0, COST_LIST_MAX)
  const tasksSorted = taskItems.sort(desc).slice(0, COST_LIST_MAX)

  // Money: only when price is set
  const money: Record<string, string> = {}
  if (price) {
    for (const w of workspacesSorted) {
      money[w.id] = formatMoney(w.tokens, price)
    }
    for (const t of tasksSorted) {
      money[t.id] = formatMoney(t.tokens, price)
    }
  }

  return {
    workspaces: workspacesSorted,
    tasks: tasksSorted,
    price,
    money,
    note,
    error: null,
    top: top && { label: top.label, tokens: top.tokens },
  }
}
