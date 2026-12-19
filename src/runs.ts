// Craftar run handles adapter: reads only coordinator.handle and agent-<N>.handle from run directories.

import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RunHandles } from './types'

export type RunFs = {
  readdir(dir: string): string[]
  isDir(path: string): boolean
  isFile(path: string): boolean
  readFile(path: string): string
}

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
}

/** A leading ~ or ~/ becomes home; on Windows also ~\. */
export function expandHome(p: string, home: string, platform: NodeJS.Platform = process.platform): string {
  if (p === '~') return home
  if (p.startsWith('~/') || (platform === 'win32' && p.startsWith('~\\'))) return home + p.slice(1)
  return p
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
 * Agents sorted by N numerically. A run with neither file is skipped.
 */
export function readRunHandles(runsDir: string, fs: RunFs = nodeRunFs): RunHandles[] {
  let entries: string[]
  try {
    entries = fs.readdir(runsDir)
  } catch {
    return []
  }

  const runs: RunHandles[] = []
  for (const entry of entries.sort()) {
    const entryPath = join(runsDir, entry)
    if (!fs.isDir(entryPath)) continue

    let files: string[]
    try {
      files = fs.readdir(entryPath)
    } catch {
      continue
    }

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
      // Skip if not a plain file (e.g., link, FIFO, folder)
      if (!fs.isFile(filePath)) continue
      let content: string
      try {
        content = fs.readFile(filePath).trim()
      } catch {
        continue
      }

      if (!HANDLE_RE.test(content)) continue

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

    runs.push({ run: entry, coordinator, agents })
  }

  return runs
}
