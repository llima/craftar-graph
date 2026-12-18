// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/agy.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Antigravity's tokens, from its own conversation databases (it does not write them to Orca's history).
// Read only `~/.gemini/antigravity{,-cli}/conversations/<id>.db`, read only, numbers only: each model answer in table
// `gen_metadata` carries a usage block (field 1.4: 2 is input, 3 is output); each step in `steps.metadata` carries a
// time (field 1.1, seconds). No conversation text, no login file. Links are never followed. The format is not
// documented: if it changes, the conversation is skipped. Nothing read here is stored.
import { lstatSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { RawSession } from './tokens'

type Field = { f: number; t: number; v: number | Uint8Array }

/** Protobuf without a schema: the top level fields. A broken buffer gives an empty list. */
export function decodeFields(b: Uint8Array): Field[] {
  const out: Field[] = []
  let i = 0
  const varint = (): number => {
    let r = 0
    let mul = 1
    for (let n = 0; n < 10; n++) {
      if (i >= b.length) throw new Error('end of buffer')
      const c = b[i++]
      r += (c & 0x7f) * mul
      if (c < 0x80) return r
      mul *= 128
    }
    throw new Error('varint too long')
  }
  try {
    while (i < b.length) {
      const key = varint()
      const f = Math.floor(key / 8)
      const t = key % 8
      if (t === 0) out.push({ f, t, v: varint() })
      else if (t === 2) {
        const len = varint()
        if (i + len > b.length) throw new Error('length past the end')
        out.push({ f, t, v: b.subarray(i, i + len) })
        i += len
      } else if (t === 1) i += 8
      else if (t === 5) i += 4
      else throw new Error(`wire type ${t}`)
    }
  } catch {
    return []
  }
  return out
}

function sub(b: Uint8Array, f: number): Uint8Array | null {
  const x = decodeFields(b).find((x) => x.f === f && x.t === 2)
  return x ? (x.v as Uint8Array) : null
}

function num(b: Uint8Array, f: number): number | null {
  const x = decodeFields(b).find((x) => x.f === f && x.t === 0)
  return x ? (x.v as number) : null
}

/** One model answer's tokens: input plus output. No usage block: null. */
export function genTokens(blob: Uint8Array): number | null {
  const resp = sub(blob, 1)
  const usage = resp ? sub(resp, 4) : null
  if (!usage) return null
  const input = num(usage, 2) ?? 0
  const output = num(usage, 3) ?? 0
  return input + output > 0 ? input + output : null
}

/** A step's time, in ms. */
export function stepAt(blob: Uint8Array): number | null {
  const meta = sub(blob, 1)
  const sec = meta ? num(meta, 1) : null
  return sec && sec > 1_000_000_000 ? sec * 1000 : null
}

/** The least we need from sqlite: run a query and get its rows. */
export type AgyDb = { all(sql: string): Record<string, unknown>[]; close(): void }
export type OpenAgyDb = (path: string) => AgyDb

const Q_TOKENS = 'select data from gen_metadata'
const Q_FIRST = 'select metadata from steps order by idx asc limit 1'
const Q_LAST = 'select metadata from steps order by idx desc limit 1'
/** The only queries ever run: one binary column each, never a text column. */
export const AGY_QUERIES: ReadonlySet<string> = new Set([Q_TOKENS, Q_FIRST, Q_LAST])

const asBytes = (v: unknown): Uint8Array | null => (v instanceof Uint8Array ? v : null)

/** One conversation as a history row (like Orca's), id prefixed `agy:`. Only the counts and times are kept. */
export function readConversation(db: AgyDb, id: string, mtime: number, now: number): RawSession | null {
  let total = 0
  for (const row of db.all(Q_TOKENS)) {
    const b = asBytes(row.data)
    const t = b ? genTokens(b) : null
    if (t) total += t
  }
  if (total === 0) return null
  const first = db.all(Q_FIRST)[0]
  const last = db.all(Q_LAST)[0]
  const createdAt = first ? stepAt(asBytes(first.metadata) ?? new Uint8Array()) : null
  const updatedAt = (last ? stepAt(asBytes(last.metadata) ?? new Uint8Array()) : null) ?? mtime
  return {
    sessionId: `agy:${id}`,
    agent: 'antigravity',
    title: '',
    workspaceId: null,
    createdAt,
    updatedAt,
    totalTokens: total,
    running: now - updatedAt < 120_000,
  } as RawSession
}

/** The two fixed folders, under the person's home. */
export function agyDirs(home = homedir()): string[] {
  return [join(home, '.gemini', 'antigravity', 'conversations'), join(home, '.gemini', 'antigravity-cli', 'conversations')]
}

/** True when `dir` is one of the fixed folders and none of `.gemini`, `antigravity{,-cli}`, `conversations` is a link. */
function fixedAndNoLink(dir: string): boolean {
  const parts = dir.split(/[\\/]/)
  const n = parts.length
  if (parts[n - 1] !== 'conversations' || !/^antigravity(-cli)?$/.test(parts[n - 2]) || parts[n - 3] !== '.gemini') return false
  let p = dir
  for (let i = 0; i < 3; i++) {
    try {
      if (!lstatSync(p).isDirectory()) return false
    } catch {
      return false
    }
    p = join(p, '..')
  }
  return true
}

/** Opens sqlite read only with the worker's own `node:sqlite`. No module: null. */
export async function nodeSqliteOpener(): Promise<OpenAgyDb | null> {
  try {
    const mod = (await import('node:sqlite')) as unknown as {
      DatabaseSync: new (path: string, opts: { readOnly: boolean }) => { prepare(sql: string): { all(): Record<string, unknown>[] }; close(): void }
    }
    return (path) => {
      const db = new mod.DatabaseSync(path, { readOnly: true })
      return {
        all: (sql) => {
          if (!AGY_QUERIES.has(sql)) throw new Error('query not allowed')
          return db.prepare(sql).all()
        },
        close: () => db.close(),
      }
    }
  } catch {
    return null
  }
}

export type AgyCache = Map<string, { mtime: number; session: RawSession | null }>

/** Every Antigravity conversation on this computer; only changed files are read again. */
export function readAntigravity(dirs: string[], open: OpenAgyDb, cache: AgyCache, now: number): { sessions: RawSession[]; error: string | null } {
  const sessions: RawSession[] = []
  let error: string | null = null
  const seen = new Set<string>()
  for (const dir of dirs) {
    if (!fixedAndNoLink(dir)) continue
    let files: string[]
    try {
      files = readdirSync(dir).filter((f) => /^[\w-]+\.db$/.test(f))
    } catch {
      continue
    }
    for (const f of files) {
      const path = join(dir, f)
      try {
        const st = lstatSync(path)
        if (!st.isFile()) continue
        seen.add(path)
        const mtime = st.mtimeMs
        const hit = cache.get(path)
        if (hit && hit.mtime === mtime) {
          if (hit.session) sessions.push({ ...hit.session, running: now - hit.session.updatedAt < 120_000 })
          continue
        }
        const db = open(path)
        try {
          const s = readConversation(db, f.replace(/\.db$/, ''), mtime, now)
          cache.set(path, { mtime, session: s })
          if (s) sessions.push(s)
        } finally {
          db.close()
        }
      } catch {
        // Never the file's content or the error's words: only that one was not read.
        error = 'An Antigravity conversation could not be read'
      }
    }
  }
  for (const k of [...cache.keys()]) if (!seen.has(k)) cache.delete(k)
  return { sessions, error }
}
