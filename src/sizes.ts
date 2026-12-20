// The size on disk of a worktree's folder, for the Worktrees tab (the user's ruling of 2026-12-20). It lists folders
// and reads each entry's metadata with lstat: a link is never followed, no file is opened, nothing is stored.
// This file is ours (not ported from Swarm Graph).

import { lstat, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'

export { formatBytes, groupSize, type WtSize } from './worktrees-types'

/** Limits per worktree: then the size is shown as "at least". */
export const SIZE_MAX_ENTRIES = 200_000
export const SIZE_MAX_MS = 10_000

export type SizeOpts = {
  /** Folders left out: a main checkout's .git, and every other worktree inside this one. */
  skip: string[]
  maxEntries?: number
  maxMs?: number
  clock?: () => number
}

/**
 * Sums the blocks every entry under `root` takes (what removing it frees, as du counts), each inode once, a link as the
 * link itself. Stops at the entry cap or the time limit and says so. A folder gone or unreadable counts 0.
 */
export async function sizeOf(root: string, o: SizeOpts): Promise<{ bytes: number; cut: boolean; nodeModules: boolean }> {
  const clock = o.clock ?? Date.now
  const maxEntries = o.maxEntries ?? SIZE_MAX_ENTRIES
  const until = clock() + (o.maxMs ?? SIZE_MAX_MS)
  // Compared as the walk writes its paths: git gives them with / on Windows too
  const skip = new Set(o.skip.map((p) => resolve(p)))
  const seen = new Set<string>()
  let bytes = 0
  let entries = 0
  let nodeModules = false
  const add = (s: { blocks?: number; size: number; nlink: number; dev: number; ino: number }): void => {
    if (s.nlink > 1) {
      const k = `${s.dev}:${s.ino}`
      if (seen.has(k)) return
      seen.add(k)
    }
    // Windows gives no blocks: the size is the nearest there is
    bytes += typeof s.blocks === 'number' && Number.isFinite(s.blocks) ? s.blocks * 512 : s.size
  }
  try {
    const top = await lstat(root)
    if (!top.isDirectory()) return { bytes: 0, cut: false, nodeModules: false }
    add(top)
  } catch {
    return { bytes: 0, cut: false, nodeModules: false }
  }
  const stack = [resolve(root)]
  while (stack.length > 0) {
    if (entries >= maxEntries || clock() > until) return { bytes, cut: true, nodeModules }
    const dir = stack.pop()!
    let names: string[]
    try {
      names = (await readdir(dir, { withFileTypes: true })).map((e) => e.name)
    } catch {
      continue
    }
    for (const name of names) {
      if (entries >= maxEntries) return { bytes, cut: true, nodeModules }
      const p = join(dir, name)
      if (skip.has(p)) continue
      entries++
      let s
      try {
        s = await lstat(p)
      } catch {
        continue
      }
      add(s)
      if (s.isDirectory()) {
        if (name === 'node_modules') nodeModules = true
        stack.push(p)
      }
    }
  }
  return { bytes, cut: false, nodeModules }
}
