// The numbers of Orca's own "Statistics and Usage" screen, from four of its internal files, read only (spec 64 G16, as
// the user amended it on 2026-12-19). They are not an API: a file in a form this does not know gives no numbers.
// Only numbers and days leave a parser. The same files hold project names, folders, branches, models, session ids and
// pull requests: none of it is returned, kept, logged or put in an error text.

import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { join } from 'node:path'
import { USAGE_DAYS } from './usage-days'

/** A day's tokens: all of them, the new input, and what came from or went to the cache. */
type Day = { tokens: number; fresh: number; cached: number }
type Days = Map<string, Day>
export type Aggregates = { started: number | null; workedMs: number | null; prs: number | null; since: number | null }
export type OrcaStats = Aggregates & {
  tokens: number | null
  activeDays: number | null
  cacheShare: number | null
  engines: string[]
  at: number
}

const MAX_BYTES = 64 * 1024 * 1024

type Row = Record<string, unknown>
const isRow = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)

function parse(text: string, schemaVersion: number): Row | null {
  try {
    const v: unknown = JSON.parse(text)
    return isRow(v) && v.schemaVersion === schemaVersion ? v : null
  } catch {
    return null // its message may quote the file
  }
}

export function parseStats(text: string): Aggregates | null {
  const a = parse(text, 1)?.aggregates
  if (!isRow(a)) return null
  return { started: count(a.totalAgentsSpawned), workedMs: count(a.totalAgentTimeMs), prs: count(a.totalPRsCreated), since: count(a.firstEventAt) || null }
}

/** The tokens of each day, or null when one row is not in the form known: a part of them would be a wrong total. */
function daysOf(text: string, schemaVersion: number, fields: string[], dayOf: (n: number[]) => Day): Days | null {
  const rows = parse(text, schemaVersion)?.dailyAggregates
  if (!Array.isArray(rows)) return null
  const days: Days = new Map()
  for (const row of rows as unknown[]) {
    if (!isRow(row) || typeof row.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.day)) return null
    if (row.worktreeId === null) continue // outside Orca's workspaces, which its screen leaves out too
    const numbers = fields.map((f) => count(row[f]))
    if (typeof row.worktreeId !== 'string' || numbers.includes(null)) return null
    const add = dayOf(numbers as number[])
    const sum = days.get(row.day) ?? { tokens: 0, fresh: 0, cached: 0 }
    days.set(row.day, { tokens: sum.tokens + add.tokens, fresh: sum.fresh + add.fresh, cached: sum.cached + add.cached })
  }
  return days
}

export const parseClaude = (text: string): Days | null =>
  daysOf(text, 7, ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens'], ([input, output, read, written]) =>
    ({ tokens: input + output + read + written, fresh: input, cached: read + written }))

/** Codex and OpenCode: their input includes what came from the cache. */
const parseTotals = (schemaVersion: number) => (text: string): Days | null =>
  daysOf(text, schemaVersion, ['inputTokens', 'cachedInputTokens', 'totalTokens'], ([input, cached, total]) =>
    ({ tokens: total, fresh: Math.max(input - cached, 0), cached }))
export const parseCodex = parseTotals(7)
export const parseOpenCode = parseTotals(8)

const USAGE: [engine: string, file: string, parse: (text: string) => Days | null][] = [
  ['Claude', 'orca-claude-usage.json', parseClaude],
  ['Codex', 'orca-codex-usage.json', parseCodex],
  ['OpenCode', 'orca-opencode-usage.json', parseOpenCode],
]

/** Where Orca keeps its data. Measured on Linux only; the other two are where its framework puts an app's data. */
export function orcaDataDir(home: string, platform: string = process.platform, env: NodeJS.ProcessEnv = process.env): string {
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', 'orca')
  if (platform === 'win32') return join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'orca')
  return join(env.XDG_CONFIG_HOME || join(home, '.config'), 'orca')
}

/** What each file gave, with the time and size it had then. */
export type StatsCache = Map<string, { mtimeMs: number; size: number; value: unknown }>

async function readOne<T>(path: string, parseText: (text: string) => T | null, cache: StatsCache): Promise<T | null> {
  try {
    const seen = await lstat(path)
    if (!seen.isFile() || seen.size > MAX_BYTES) return null
    const kept = cache.get(path)
    if (kept && kept.mtimeMs === seen.mtimeMs && kept.size === seen.size) return kept.value as T | null
    const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    try {
      // Still the file the lstat saw, not one put in its place
      const now = await file.stat()
      if (!now.isFile() || now.size !== seen.size || now.mtimeMs !== seen.mtimeMs || now.ino !== seen.ino) return null
      const value = parseText(await file.readFile('utf8'))
      cache.set(path, { mtimeMs: seen.mtimeMs, size: seen.size, value })
      return value
    } finally {
      await file.close()
    }
  } catch {
    return null
  }
}

function localDay(at: number, back: number): string {
  const d = new Date(at)
  d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() - back)
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}

/** Reads the four files, each parsed again only when its time or size changed. null when none of them gives a number. */
export async function readOrcaStats(dir: string, cache: StatsCache, now: number): Promise<OrcaStats | null> {
  try {
    if (!(await lstat(dir)).isDirectory()) return null // a link in place of the folder is not followed
  } catch {
    return null
  }
  const stats = await readOne(join(dir, 'orca-stats.json'), parseStats, cache)
  const from = localDay(now, USAGE_DAYS - 1)
  const engines: string[] = []
  const active = new Set<string>()
  let tokens = 0, fresh = 0, cached = 0
  for (const [engine, name, parseText] of USAGE) {
    const days = await readOne(join(dir, name), parseText, cache)
    const used = [...(days ?? [])].filter(([day, d]) => day >= from && d.tokens > 0)
    if (used.length > 0) engines.push(engine)
    for (const [day, d] of used) {
      active.add(day)
      tokens += d.tokens
      fresh += d.fresh
      cached += d.cached
    }
  }
  if (engines.length === 0 && (!stats || Object.values(stats).every((v) => v === null))) return null
  const any = engines.length > 0
  return {
    ...(stats ?? { started: null, workedMs: null, prs: null, since: null }),
    tokens: any ? tokens : null,
    activeDays: any ? active.size : null,
    cacheShare: fresh + cached > 0 ? cached / (fresh + cached) : null,
    engines,
    at: now,
  }
}
