// The record of what an owner lets a coordinator do alone: docs/initiatives/<run>/autonomy.md in the workspace of that
// coordinator's tab (Spec 66, section 5.4; spec 64, section 6.5). One file, read only, kept in memory only. It is text
// from outside: anything wrong with it is no record, and nothing the plugin does depends on what it says.
// This file is ours (not ported from Swarm Graph).

import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, type Stats } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import type { Autonomy } from './types'
import { maskSecrets } from './console'

/** What stands at a path. `is` tells one file from another put in its place. */
export type Seen = { dir: boolean; file: boolean; size: number; is: string }
export type AutonomyFs = {
  /** A link is never followed: it is neither a folder nor a file. Null when nothing stands there. */
  lstat(path: string): Seen | null
  /** The file's bytes; null when what was opened is not the file `seen`, or holds more than `max`. */
  read(path: string, max: number, seen: Seen): Uint8Array | null
}

/** Spec 66's limit for any file of an initiative. */
const MAX_BYTES = 262_144
/** The longest text of the record that is drawn. */
const TEXT_MAX = 240
/** What is read of one item: masking reads a text many times over, so a very long one would hold the worker up. */
const ITEM_MAX = 2_000
/** The name of an initiative's folder, which its run's folder shares. */
const INITIATIVE = /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]{0,63}$/

const seenOf = (s: Stats): Seen => ({ dir: s.isDirectory(), file: s.isFile(), size: s.size, is: `${s.dev} ${s.ino} ${s.size} ${s.mtimeMs}` })

export const nodeAutonomyFs: AutonomyFs = {
  lstat: (path) => {
    const s = lstatSync(path, { throwIfNoEntry: false })
    return s ? seenOf(s) : null
  },
  read: (path, max, seen) => {
    // Checked again once open, in case a link, a pipe or another file took its place; neither flag exists on Windows.
    const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    try {
      const now = seenOf(fstatSync(fd))
      if (!now.file || now.is !== seen.is) return null
      const bytes = new Uint8Array(max + 1)
      let n = 0
      while (n < bytes.length) {
        const got = readSync(fd, bytes, n, bytes.length - n, null)
        if (got === 0) break
        n += got
      }
      return n > max ? null : bytes.subarray(0, n)
    } finally {
      closeSync(fd)
    }
  },
}

type Value = string | string[]

/** Without the spaces and tabs at its ends. By index: a pattern for the end tries every space of a long run in turn. */
function trimmed(s: string): string {
  const blank = (i: number): boolean => s[i] === ' ' || s[i] === '\t'
  let from = 0, to = s.length
  while (from < to && blank(from)) from++
  while (to > from && blank(to - 1)) to--
  return s.slice(from, to)
}

/** The frontmatter's keys, by Spec 66's grammar (section 5.1); null when the text breaks it. */
function frontmatter(text: string): Map<string, Value> | null {
  const lines = text.replace(/^\uFEFF/, '').split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l))
  if (lines[0] !== '---') return null
  // At most 64 lines between the two markers
  const end = lines.slice(0, 66).indexOf('---', 1)
  if (end < 0) return null
  const keys = new Map<string, Value>()
  for (const line of lines.slice(1, end)) {
    if (/^[ \t]*$/.test(line) || line.startsWith('#')) continue
    const pair = line.match(/^([a-z][a-z0-9-]{0,31}):(?: (.*))?$/)
    if (!pair || keys.has(pair[1])) return null
    const raw = trimmed(pair[2] ?? '')
    if (!raw.startsWith('"') && !raw.startsWith('[')) {
      keys.set(pair[1], raw)
      continue
    }
    let value: unknown
    try {
      value = JSON.parse(raw)
    } catch {
      return null
    }
    if (typeof value !== 'string' && !(Array.isArray(value) && value.every((v) => typeof v === 'string'))) return null
    keys.set(pair[1], value as Value)
  }
  return keys
}

/** One text of the record on one line, its secrets masked, once no character nobody sees (a direction mark, a zero width space) can split one. */
const clean = (text: string): string =>
  maskSecrets(text.slice(0, ITEM_MAX).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '').replace(/\s+/g, ' ').trim()).trim()

const cut = (text: string): string => (text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 1).replace(/[\ud800-\udbff]$/, '').trimEnd()}\u2026` : text)

/** A list as one text; null when it is no list or one of its items is blank. */
function listText(value: Value | undefined): string | null {
  if (!Array.isArray(value) || value.some((v) => v.trim() === '')) return null
  let text = ''
  for (const v of value) {
    const item = clean(v)
    if (!item) return null
    text += (text ? '; ' : '') + item
    if (text.length > TEXT_MAX) break // the rest is cut anyway
  }
  return cut(text)
}

/** A real time, `2026-12-24T13:38:00Z`, in milliseconds. */
function timeOf(value: Value | undefined): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)) return null
  const at = Date.parse(value)
  return !Number.isNaN(at) && new Date(at).toISOString() === value.replace('Z', '.000Z') ? at : null
}

/** When the day after a real day `2026-12-31` starts, local time. */
function dayAfter(value: Value): number | null {
  const d = typeof value === 'string' ? value.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null
  if (!d) return null
  const [y, m, day] = [Number(d[1]), Number(d[2]) - 1, Number(d[3])]
  const at = new Date(y, m, day)
  return at.getFullYear() === y && at.getMonth() === m && at.getDate() === day ? new Date(y, m, day + 1).getTime() : null
}

/** What the file says; null when it is no record that can be shown. */
export function parseAutonomy(text: string, now: number): Autonomy | null {
  const keys = frontmatter(text)
  if (!keys || keys.get('schema') !== '1' || keys.get('kind') !== 'autonomy') return null
  const since = timeOf(keys.get('granted'))
  const may = listText(keys.get('scope'))
  const asks = keys.has('asks') ? listText(keys.get('asks')) : ''
  const limit = keys.get('until')
  const until = typeof limit === 'string' ? cut(clean(limit)) : ''
  const ends = keys.get('ends')
  const end = ends === undefined ? Infinity : dayAfter(ends)
  if (since === null || !may || asks === null || !until || end === null) return null
  return { ended: now >= end, may, asks: asks || null, until, since }
}

/** The record of the coordinator that leads `run` from a tab in `workspace`; null when there is none that can be shown. */
export function readAutonomy(workspace: string, run: string, now: number, fs: AutonomyFs = nodeAutonomyFs): Autonomy | null {
  if (!INITIATIVE.test(run) || !isAbsolute(workspace)) return null
  try {
    let path = workspace
    for (const name of ['docs', 'initiatives', run]) {
      path = join(path, name)
      if (!fs.lstat(path)?.dir) return null
    }
    path = join(path, 'autonomy.md')
    const file = fs.lstat(path)
    if (!file?.file || file.size > MAX_BYTES) return null
    const bytes = fs.read(path, MAX_BYTES, file)
    return bytes ? parseAutonomy(new TextDecoder('utf-8', { fatal: true }).decode(bytes), now) : null
  } catch {
    return null
  }
}
