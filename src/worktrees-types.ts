// What the Worktrees tab draws, shared by the worker and the panel's page, which can load no Node module.
// This file is ours (not ported from Swarm Graph).

export type WtGroup = 'risk' | 'ready' | 'active' | 'idle'
/** The groups, most urgent first. */
export const WT_GROUPS: readonly WtGroup[] = ['risk', 'ready', 'active', 'idle']
export type WtRow = { id: string; group: WtGroup; repo: string; branch: string; path: string; fullPath: string; inOrca: boolean; reason: string; since: number | null; facts: { label: string; value: string }[] }
export type WorktreesView = { at: number; rows: WtRow[]; more: number; problems: string[]; /** The read's number, which the sizes ask for. */ read?: number }

/** One worktree's size on disk, as the worker sums it: `cut` when it stopped at a limit; `skipped` when folders of
 * another worktree or a main checkout's .git were left out; `nodeModules` when a node_modules folder was counted. */
export type WtSize = { bytes: number; cut: boolean; nodeModules: boolean; skipped: boolean; /** The folder is gone. */ gone?: boolean }

/** B, KB, MB, GB (base 1024), one decimal past bytes. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${Math.round(n)} B`
  const [v, u] = n < 1024 ** 2 ? [n / 1024, 'KB'] : n < 1024 ** 3 ? [n / 1024 ** 2, 'MB'] : [n / 1024 ** 3, 'GB']
  return `${v.toFixed(1)} ${u}`
}

/** A group's sum, "at least" when a row was cut; null while a row is not sized yet. */
export function groupSize(rows: ({ bytes: number; cut: boolean } | null | undefined)[]): string | null {
  if (rows.some((r) => !r)) return null
  const sum = rows.reduce((s, r) => s + r!.bytes, 0)
  return rows.some((r) => r!.cut) ? `at least ${formatBytes(sum)}` : formatBytes(sum)
}
