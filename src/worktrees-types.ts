// What the Worktrees tab draws, shared by the worker and the panel's page, which can load no Node module.
// This file is ours (not ported from Swarm Graph).

export type WtGroup = 'risk' | 'ready' | 'active' | 'idle'
/** The groups, most urgent first. */
export const WT_GROUPS: readonly WtGroup[] = ['risk', 'ready', 'active', 'idle']
export type WtRow = { id: string; group: WtGroup; repo: string; branch: string; path: string; fullPath: string; inOrca: boolean; reason: string; since: number | null; facts: { label: string; value: string }[] }
export type WorktreesView = { at: number; rows: WtRow[]; more: number; problems: string[] }
