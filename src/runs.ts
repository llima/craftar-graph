// Craftar run handles adapter: reads only coordinator.handle and agent-<N>.handle from run directories.

import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RunHandles } from './types'

export type RunFs = {
  readdir(dir: string): string[]
  isDir(path: string): boolean
  isFile(path: string): boolean
  readFile(path: string): string
  /** What tells that a path was not touched since; null when that cannot be told (gone, or changed just now). */
  stamp?(path: string): string | null
}

/** What the last read found in each run folder, so that the next one opens only what changed. */
export type RunCache = Map<string, { stamp: string | null; names: string[]; files: Map<string, { stamp: string | null; handle: string | null }> }>

/** A file system may give two writes this close the same time, so a change this fresh is read again. */
const FRESH_MS = 2_000

export const nodeRunFs: RunFs = {
  readdir: (dir: string) => readdirSync(dir),
  isDir: (path: string) => {
    try {
      return lstatSync(path).isDirectory()
    } catch {
      return false
    }
  },
  isFile: (path: string) => {
    try {
      return lstatSync(path).isFile()
    } catch {
      return false
    }
  },
  readFile: (path: string) => readFileSync(path, 'utf8'),
  stamp: (path: string) => {
    let s
    try {
      s = lstatSync(path, { throwIfNoEntry: false })
    } catch {
      return null
    }
    if (!s || Date.now() - Math.max(s.mtimeMs, s.ctimeMs) < FRESH_MS) return null
    return `${s.mode}:${s.dev}:${s.ino}:${s.size}:${s.mtimeMs}:${s.ctimeMs}`
  },
}

/** A leading ~ or ~/ becomes home; on Windows also ~\. */
export function expandHome(p: string, home: string, platform: NodeJS.Platform = process.platform): string {
  if (p === '~') return home
  if (p.startsWith('~/') || (platform === 'win32' && p.startsWith('~\\'))) return home + p.slice(1)
  return p
}

/** The setting's default: the runs of every workspace on this computer. The only path with a `*` there is. */
export const ALL_RUNS = '~/.local/share/*/orchestration/runs'
/** The default up to 0.5.0, which a saved setting may still hold: it means the same. */
const OLD_DEFAULT = '~/.local/share/craftar/orchestration/runs'

/** The runs folders a setting names: every workspace's for the default, else the one folder written there. */
function runsDirs(setting: string, home: string, fs: RunFs): string[] {
  const trimmed = setting.trim().replace(/(?<=.)\/+$/, '')
  if (trimmed && trimmed !== ALL_RUNS && trimmed !== OLD_DEFAULT) return [expandHome(trimmed, home)]
  const share = join(home, '.local', 'share')
  let names: string[]
  try {
    names = fs.readdir(share)
  } catch {
    return []
  }
  return names.sort().flatMap((name) => {
    const steps = [join(share, name), join(share, name, 'orchestration'), join(share, name, 'orchestration', 'runs')]
    return steps.every((dir) => fs.isDir(dir)) ? [steps[2]] : []
  })
}

/** The run handles of every folder the setting names. */
export function readRuns(setting: string, home: string, fs: RunFs = nodeRunFs, cache: RunCache = new Map()): RunHandles[] {
  const before = new Map(cache)
  cache.clear()
  return runsDirs(setting, home, fs).flatMap((dir) => readRunHandles(dir, fs, before, cache))
}

/** Terminal handle pattern: term_ followed by alphanumerics, underscores and hyphens. */
const HANDLE_RE = /^term_[A-Za-z0-9_-]+$/

/** Agent handle file pattern: agent-<N>.handle where N is one or more digits. */
const AGENT_FILE_RE = /^agent-(\d+)\.handle$/

/**
 * Reads craftar run handles from the runs directory.
 * A missing or unreadable runsDir returns [].
 * For each directory entry sorted by name:
 *   read only coordinator.handle and files matching agent-<N>.handle
 *   each content trimmed, kept only when it matches the terminal handle pattern.
 * What `before` holds with the same stamp is not opened again; `after` gets what this read found.
 * Agents sorted by N numerically. A run with neither file is skipped.
 */
export function readRunHandles(runsDir: string, fs: RunFs = nodeRunFs, before: RunCache = new Map(), after: RunCache = new Map()): RunHandles[] {
  let entries: string[]
  try {
    entries = fs.readdir(runsDir)
  } catch {
    return []
  }

  const runs: RunHandles[] = []
  for (const entry of entries.sort()) {
    const entryPath = join(runsDir, entry)
    const stamp = fs.stamp?.(entryPath) ?? null
    const old = before.get(entryPath)
    let files: string[]
    if (old && stamp !== null && old.stamp === stamp) {
      files = old.names
    } else {
      if (!fs.isDir(entryPath)) continue
      try {
        files = fs.readdir(entryPath).filter((file) => file === 'coordinator.handle' || AGENT_FILE_RE.test(file))
      } catch {
        continue
      }
    }
    const found = new Map<string, { stamp: string | null; handle: string | null }>()
    after.set(entryPath, { stamp, names: files, files: found })

    // Filter to only the files we're allowed to read
    const toRead: string[] = []
    const agentNumbers: Map<string, number> = new Map()

    for (const file of files) {
      if (file === 'coordinator.handle') {
        toRead.push(file)
      } else {
        const match = file.match(AGENT_FILE_RE)
        if (match) {
          toRead.push(file)
          agentNumbers.set(file, parseInt(match[1], 10))
        }
      }
    }

    let coordinator: string | null = null
    const agentHandles: { n: number; handle: string }[] = []

    for (const file of toRead) {
      const filePath = join(entryPath, file)
      const fileStamp = fs.stamp?.(filePath) ?? null
      const known = old?.files.get(file)
      let content: string | null = null
      if (known && fileStamp !== null && known.stamp === fileStamp) {
        content = known.handle
      } else {
        // Skip if not a plain file (e.g., link, FIFO, folder)
        if (!fs.isFile(filePath)) continue
        try {
          const text = fs.readFile(filePath).trim()
          content = HANDLE_RE.test(text) ? text : null
        } catch {
          continue
        }
      }
      found.set(file, { stamp: fileStamp, handle: content })
      if (content === null) continue

      if (file === 'coordinator.handle') {
        coordinator = content
      } else {
        const n = agentNumbers.get(file)
        if (n !== undefined) {
          agentHandles.push({ n, handle: content })
        }
      }
    }

    // Sort agents by N numerically
    agentHandles.sort((a, b) => a.n - b.n)
    const agents = agentHandles.map((x) => x.handle)

    // A run with neither file is skipped
    if (coordinator === null && agents.length === 0) continue

    runs.push({ dir: entryPath, run: entry, coordinator, coordinatorFile: files.includes('coordinator.handle'), agents })
  }

  return runs
}
