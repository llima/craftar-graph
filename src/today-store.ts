// Today kept on disk (the user's ruling of 2026-12-19): the one thing the plugin stores, under one key of its own
// storage (storage:own). Each entry has its kind, id, time and agent's id, and its title and line are masked once more
// by maskedLine and cut. Also keeps the start of the window. Never a conversation, a question, a path or a token count beyond
// what an entry's line says. This file is ours (not ported from Swarm Graph).

import { maskedLine } from './console'
import type { TodayEntry, TodayKind, TodayMemory } from './today'

export const TODAY_KEY = 'today'
const DAY = 24 * 60 * 60 * 1000
const MAX = 20
const TEXT = 300
/** A going in circles line (ab.loop), up to where the tool input it repeats begins. */
const LOOP = /^(going in circles: the same thing \d+ times?): [\s\S]*$/
/** The kinds that are events of the day; a limit entry is read anew from the accounts each time. */
const KEPT: ReadonlySet<TodayKind> = new Set(['done', 'waiting', 'stuck'])

export type TodayRecord = { v: 1; since: number; entries: TodayEntry[] }

const isText = (x: unknown): x is string => typeof x === 'string'
const time = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)

/** One entry, its six fields only, masked again and cut; anything else is null. */
function entryOf(x: unknown): TodayEntry | null {
  if (!x || typeof x !== 'object') return null
  const e = x as Record<string, unknown>
  if (!KEPT.has(e.kind as TodayKind) || !isText(e.id) || !time(e.at) || !isText(e.title) || !isText(e.line) || !(e.agentId === null || isText(e.agentId))) return null
  const cut = (s: string) => maskedLine(s).slice(0, TEXT)
  // A going in circles line names the tool input it repeats, which can hold a path: kept without it
  const line = e.kind === 'stuck' ? e.line.replace(LOOP, '$1') : e.line
  return { kind: e.kind as TodayKind, id: e.id.slice(0, TEXT), at: e.at, title: cut(e.title), line: cut(line), agentId: e.agentId === null ? null : e.agentId.slice(0, TEXT) }
}

/** The record to keep: the window's start, and the last day's entries, at most twenty, newest first, each once. */
function clean(since: number, entries: (TodayEntry | null)[], now: number): TodayRecord {
  const seen = new Set<string>()
  const kept = entries.filter((e): e is TodayEntry => !!e && now - e.at <= DAY && e.at <= now + 60_000)
    .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
    .filter((e) => { const k = `${e.kind}:${e.id}`; if (seen.has(k)) return false; seen.add(k); return true })
    .slice(0, MAX)
  return { v: 1, since: Math.min(now, since), entries: kept }
}

/** Where the day's digest counts from: the window's start, at most a day back. Kept apart from the record, so the
 * record changes only when Today does. */
export function windowStart(since: number, now: number): number {
  return Math.max(since, now - DAY)
}

/** A stored record, checked: a damaged or old shaped one is null, a bad entry in a good one is left out. */
export function readRecord(raw: unknown, now: number): TodayRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  if (r.v !== 1 || !time(r.since) || !Array.isArray(r.entries)) return null
  return clean(r.since, r.entries.map(entryOf), now)
}

/** What to store now, from what Today shows. */
export function recordOf(since: number, entries: TodayEntry[], now: number): TodayRecord {
  return clean(since, entries.map(entryOf), now)
}

/** Brings a stored record back: its start becomes the digest's, and its finishes the memory's, once each. */
export function restore(mem: TodayMemory, rec: TodayRecord): void {
  mem.since = Math.min(mem.since, rec.since)
  for (const e of rec.entries) {
    if (e.kind !== 'done') continue
    const id = e.agentId ?? e.id
    if (!mem.finished.has(id) || mem.finished.get(id)!.at < e.at) mem.finished.set(id, { at: e.at, title: e.title })
  }
}

/** The stored entries that the worker does not see itself, for the time before it started: a waiting or stuck entry
 * of an agent no longer listed. One whose agent the worker sees now is its own to say, so a stored one never
 * outlives what the agent does now. Merged with Today's own by kind and id. */
export function merge(own: TodayEntry[], stored: TodayEntry[], now: number, present: ReadonlySet<string>): TodayEntry[] {
  const gone = stored.filter((e) => e.kind !== 'done' && !present.has(e.agentId ?? e.id))
  const events = clean(0, [...own.filter((e) => e.kind !== 'limit'), ...gone], now).entries
  return [...events, ...own.filter((e) => e.kind === 'limit')].sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)).slice(0, MAX)
}
