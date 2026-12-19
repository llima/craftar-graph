// The panel's "Open Canvas": finds a .cgcanvas file at the root of the workspace in focus, or creates one empty file
// there, the only file this plugin ever writes (spec 64 G4, as the user amended it on 2026-12-19).

import { closeSync, lstatSync, openSync, readdirSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import type { RawWorktree } from './types'

export const CANVAS_EXTENSION = '.cgcanvas'
const NEW_FILE = `untitled${CANVAS_EXTENSION}`

/** The folder of the workspace in focus, or null when it is not a plain folder of this computer. */
export function localRoot(worktrees: RawWorktree[], focused: unknown): string | null {
  if (typeof focused !== 'string' || !focused) return null
  // Orca names the workspace in focus by the id `worktree ps` gives as its address
  const path = worktrees.find((w) => w.address?.worktree === focused && w.hostId === 'local')?.path
  // A network path is another computer, or a WSL distribution
  return typeof path === 'string' && isAbsolute(path) && !/^[\\/]{2}/.test(path) ? path : null
}

/** 'file' when a plain file stands there, 'other' for a link, a folder or anything else, null for nothing. */
function standing(path: string): 'file' | 'other' | null {
  try {
    return lstatSync(path).isFile() ? 'file' : 'other'
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? null : 'other'
  }
}

/** The Canvas file at the root of that folder, created empty when it holds no plain one. Throws when it cannot be. */
export function canvasFile(root: string): string {
  const names = readdirSync(root).filter((n) => n.endsWith(CANVAS_EXTENSION)).sort()
  for (const name of [NEW_FILE, ...names]) {
    if (standing(join(root, name)) === 'file') return join(root, name)
  }
  // An exclusive create fails when anything stands under that name, a link that leads nowhere too: never over it, never through it
  closeSync(openSync(join(root, NEW_FILE), 'wx'))
  return join(root, NEW_FILE)
}
