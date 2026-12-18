// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/cleanup.ts, src/cleanup-allow.ts and src/cleanup-strings.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Cleanup scan only: removeLocal, withWorktreeRemove, worktree rm, remote hosts, installCleanup's removal handlers,
// CLEANUP_REMOTE_KEY and every collector request are left out. Texts in English, no dash; every text masked.

import { lstatSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { GitRunner } from './git'
import type { CliRunner } from './sources'
import { maskSecrets } from './console'

export type CleanupKeep = 'main' | 'folder' | 'pinned' | 'live' | 'terminal' | 'recent' | 'dirty' | 'unknown' | 'orca'
export type CleanupMerge = 'merged' | 'pr-merged' | 'pr-closed' | 'ahead' | null

export type CleanupRow = {
  id: string
  worktreeId: string | null
  project: string
  name: string
  branch: string | null
  shell: string | null
  lastActive: number | null
  outcome: string | null
  outcomeFrom: 'agent' | 'commit' | null
  merge: CleanupMerge
  ahead: number | null
  size: number | null
  sizeMore: boolean
  keep: CleanupKeep | null
  detail: string | null
}

export type SizeProbe = (path: string) => { bytes: number; more: boolean } | null

export type ScanDeps = { run: CliRunner; git: GitRunner; size: SizeProbe; exists: (path: string) => boolean; now: () => number }

export const IDLE_DAYS_DEFAULT = 7
export const DAY_MS = 86_400_000
const MAIN_BRANCHES = new Set(['main', 'master'])
const IDLE_STATES = new Set(['done', 'idle', 'exited', 'stopped', ''])
const SELECTOR_RE = /^identity:[\w:.-]{1,160}$/
const MISSING = 'missing'
const KEEP_ORDER: CleanupKeep[] = ['live', 'terminal', 'dirty', 'unknown', 'orca', 'pinned', 'main', 'folder', 'recent']

export function clampDays(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : IDLE_DAYS_DEFAULT
  return Math.min(365, Math.max(1, n))
}

export function folderSize(path: string, maxEntries = 30_000, maxMs = 400): { bytes: number; more: boolean } | null {
  const started = Date.now()
  let bytes = 0
  let seen = 0
  const stack = [path]
  try {
    if (!lstatSync(path).isDirectory()) return null
  } catch {
    return null
  }
  while (stack.length) {
    const dir = stack.pop() as string
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      continue
    }
    for (const n of names) {
      if (++seen > maxEntries || Date.now() - started > maxMs) return { bytes, more: true }
      try {
        const st = lstatSync(join(dir, n))
        if (st.isDirectory()) stack.push(join(dir, n))
        else bytes += st.size
      } catch {
        // File gone during scan
      }
    }
  }
  return { bytes, more: false }
}

export function cachedSize(probe: SizeProbe = folderSize, ttlMs = 15 * 60_000): SizeProbe {
  const cache = new Map<string, { v: { bytes: number; more: boolean } | null; at: number }>()
  return (path) => {
    const c = cache.get(path)
    if (c && Date.now() - c.at < ttlMs) return c.v
    const v = probe(path)
    cache.set(path, { v, at: Date.now() })
    return v
  }
}

export function shortBranch(b: string | null | undefined): string | null {
  const s = (b ?? '').replace(/^refs\/heads\//, '').trim()
  return s || null
}

export function firstLine(text: string | null | undefined, max = 140): string | null {
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const s = raw
      .replace(/^\s*(#{1,6}\s+|[-*+]\s+|>\s*|\d+[.)]\s+)/, '')
      .replace(/[*_`]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (s.length < 2) continue
    return s.length > max ? `${s.slice(0, max - 1).trimEnd()}...` : s
  }
  return null
}

export type CleanupWorktree = {
  worktreeId?: string
  workspaceKind?: string
  repo?: string | null
  path?: string | null
  branch?: string | null
  displayName?: string | null
  isMainWorktree?: boolean
  defaultBranch?: boolean
  isPinned?: boolean
  botHome?: boolean
  status?: string | null
  lastActivityAt?: number | null
  lastOutputAt?: number | null
  linkedPR?: unknown
  liveTerminalCount?: number
  unverifiableTerminalCount?: number
  terminalVerdict?: string | null
  hasAttachedPty?: boolean
  address?: { worktree?: string | null } | null
  agents?: { state?: string | null; agentType?: string | null; updatedAt?: number | null; lastAssistantMessage?: string | null }[]
}

export type OpenTerminals = { ids: Set<string>; paths: Set<string> }

export function lastActive(wt: CleanupWorktree): number | null {
  const all = [wt.lastActivityAt, wt.lastOutputAt, ...(wt.agents ?? []).map((a) => a.updatedAt)].filter((x): x is number => typeof x === 'number' && x > 0)
  return all.length ? Math.max(...all) : null
}

export function terminalOpen(wt: CleanupWorktree, open?: OpenTerminals | null): boolean {
  if ((wt.liveTerminalCount ?? 0) > 0 || (wt.unverifiableTerminalCount ?? 0) > 0 || wt.hasAttachedPty === true) return true
  if (typeof wt.terminalVerdict === 'string' && wt.terminalVerdict !== '' && wt.terminalVerdict !== 'none') return true
  if (open && ((wt.worktreeId && open.ids.has(wt.worktreeId)) || (wt.path && open.paths.has(wt.path)))) return true
  return false
}

export async function openTerminals(run: CliRunner): Promise<OpenTerminals | null> {
  try {
    const r = (await run(['terminal', 'list', '--limit', '500'], 15_000)) as { terminals?: { worktreeId?: string | null; worktreePath?: string | null }[] }
    const ids = new Set<string>()
    const paths = new Set<string>()
    for (const x of r.terminals ?? []) {
      if (x.worktreeId) ids.add(x.worktreeId)
      if (x.worktreePath) paths.add(x.worktreePath)
    }
    return { ids, paths }
  } catch {
    return null
  }
}

export function precheck(wt: CleanupWorktree, now: number, idleDays: number, open?: OpenTerminals | null): CleanupKeep | null {
  if (wt.workspaceKind && wt.workspaceKind !== 'git') return 'folder'
  if (wt.botHome) return 'folder'
  const br = shortBranch(wt.branch)
  if (wt.isMainWorktree || wt.defaultBranch || (br && MAIN_BRANCHES.has(br))) return 'main'
  if (wt.isPinned) return 'pinned'
  if (wt.status === 'working' || (wt.agents ?? []).some((a) => !IDLE_STATES.has(String(a.state ?? '')))) return 'live'
  if (terminalOpen(wt, open)) return 'terminal'
  const at = lastActive(wt)
  if (at !== null && now - at < idleDays * DAY_MS) return 'recent'
  // For scanning: we show candidates without strict address check; removal would need the selector
  if (!br || !wt.path) return 'unknown'
  return null
}

function prState(pr: unknown): CleanupMerge {
  if (!pr || typeof pr !== 'object') return null
  const o = pr as Record<string, unknown>
  const st = String(o.state ?? o.status ?? '').toLowerCase()
  if (o.merged === true || o.mergedAt || st === 'merged') return 'pr-merged'
  if (st === 'closed') return 'pr-closed'
  return null
}

function latestAgent(wt: CleanupWorktree) {
  return [...(wt.agents ?? [])].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0] ?? null
}

function baseRow(wt: CleanupWorktree): CleanupRow {
  const a = latestAgent(wt)
  const outcome = firstLine(a?.lastAssistantMessage)
  const rawName = String(wt.displayName ?? '').trim() || shortBranch(wt.branch) || basename(String(wt.path ?? '')) || ''
  return {
    id: SELECTOR_RE.test(wt.address?.worktree ?? '') ? (wt.address?.worktree as string) : String(wt.worktreeId ?? wt.path ?? ''),
    worktreeId: wt.worktreeId ?? null,
    project: String(wt.repo ?? '') || '',
    name: maskSecrets(rawName),
    branch: shortBranch(wt.branch),
    shell: a?.agentType ?? null,
    lastActive: lastActive(wt),
    outcome,
    outcomeFrom: outcome ? 'agent' : null,
    merge: prState(wt.linkedPR),
    ahead: null,
    size: null,
    sizeMore: false,
    keep: null,
    detail: null,
  }
}

async function mergeState(git: GitRunner, path: string): Promise<{ merge: CleanupMerge; ahead: number | null }> {
  const bases: string[] = []
  try {
    const o = (await git(path, ['rev-parse', '--abbrev-ref', 'origin/HEAD'])).trim()
    if (o && o !== 'origin/HEAD') bases.push(o)
  } catch {
    // No remote default branch
  }
  for (const b of MAIN_BRANCHES) {
    try {
      await git(path, ['rev-parse', '--verify', '--quiet', `refs/heads/${b}`])
      bases.push(b)
    } catch {
      // No such branch
    }
  }
  let best: number | null = null
  for (const b of bases) {
    try {
      const n = Number.parseInt((await git(path, ['rev-list', '--count', `${b}..HEAD`])).trim(), 10)
      if (Number.isFinite(n)) best = best === null ? n : Math.min(best, n)
    } catch {
      // Skip this base
    }
  }
  if (best === null) return { merge: null, ahead: null }
  return best === 0 ? { merge: 'merged', ahead: 0 } : { merge: 'ahead', ahead: best }
}

async function orcaVetoes(run: CliRunner): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  try {
    const r = (await run(['workspace', 'cleanup', 'preview'], 20_000)) as { rows?: { worktreeId?: string; evaluation?: { action?: string; cause?: string } }[] }
    for (const row of r.rows ?? []) {
      if (row.worktreeId && row.evaluation?.action === 'keep' && row.evaluation.cause === 'not-removable') out.set(row.worktreeId, 'not removable')
    }
  } catch {
    // Old Orca without preview
  }
  return out
}

export async function checkOne(deps: ScanDeps, wt: CleanupWorktree, idleDays: number, orcaKeep: Map<string, string>, open?: OpenTerminals | null): Promise<CleanupRow> {
  const row = baseRow(wt)
  row.keep = precheck(wt, deps.now(), idleDays, open)
  if (row.keep) return row
  const path = wt.path as string
  if (!deps.exists(path)) return { ...row, keep: 'unknown', detail: MISSING }
  let changed: number
  try {
    const st = await deps.git(path, ['status', '--porcelain=v1', '--untracked-files=normal', '--ignore-submodules=none'])
    changed = st.split(/\r?\n/).filter((l) => l.trim()).length
  } catch (e) {
    return { ...row, keep: 'unknown', detail: short(e) }
  }
  if (changed > 0) return { ...row, keep: 'dirty', detail: String(changed) }
  const veto = orcaKeep.get(String(wt.worktreeId ?? ''))
  if (veto) return { ...row, keep: 'orca', detail: veto }
  const m = await mergeState(deps.git, path)
  if (!row.merge || m.merge === 'merged') row.merge = m.merge
  row.ahead = m.ahead
  if (!row.outcome) {
    try {
      row.outcome = firstLine(await deps.git(path, ['log', '-1', '--format=%s']))
      row.outcomeFrom = row.outcome ? 'commit' : null
    } catch {
      // No commits
    }
  }
  const sz = deps.size(path)
  if (sz) {
    row.size = sz.bytes
    row.sizeMore = sz.more
  }
  return row
}

export async function scanLocal(deps: ScanDeps, idleDays: number): Promise<CleanupRow[]> {
  const r = (await deps.run(['worktree', 'ps', '--limit', '500'], 15_000)) as { worktrees?: CleanupWorktree[] }
  const wts = r.worktrees ?? []
  const vetoes = await orcaVetoes(deps.run)
  const open = await openTerminals(deps.run)
  const rows: CleanupRow[] = []
  for (const wt of wts) rows.push(await checkOne(deps, wt, idleDays, vetoes, open))
  return sortRows(rows)
}

export function sortRows(rows: CleanupRow[]): CleanupRow[] {
  const rank = (r: CleanupRow) => (r.keep ? 1 + KEEP_ORDER.indexOf(r.keep) : 0)
  return [...rows].sort((a, b) => rank(a) - rank(b) || (a.lastActive ?? 0) - (b.lastActive ?? 0) || a.name.localeCompare(b.name))
}

function short(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  return m.replace(/\s+/g, ' ').slice(0, 200)
}

// English texts, no dash, every text masked (kept simple since they are user facing)
export const CLEANUP_KEEP_TEXT: Record<CleanupKeep, string> = {
  main: 'main branch',
  folder: 'not a git workspace',
  pinned: 'pinned',
  live: 'agent running',
  terminal: 'terminal open',
  recent: 'active recently',
  dirty: 'uncommitted changes',
  unknown: 'cannot be identified',
  orca: 'Orca keeps it',
}

export const CLEANUP_MERGE_TEXT: Record<Exclude<CleanupMerge, null>, string> = {
  merged: 'merged',
  'pr-merged': 'PR merged',
  'pr-closed': 'PR closed',
  ahead: 'ahead of main',
}
