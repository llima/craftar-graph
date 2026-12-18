// Craftar Graph panel: a components panel showing the agent tree.
// This file is ours (not ported from Swarm Graph).

import {
  atom,
  read,
  set,
  plugin,
  Callout,
  EmptyState,
  Tree,
  KeyValue,
  Stack,
  type PanelContext,
} from 'orca'
import type { Tree as TreeModel } from './types'
import { viewItems, openTarget, details } from './view'

type Snapshot = { tree: TreeModel; at: number | null; error: string | null }

const snapshotAtom = atom<Snapshot | null>(null)
const collapsedAtom = atom<Record<string, boolean>>({})
const selectedAtom = atom<string | null>(null)

async function loadSnapshot(): Promise<void> {
  try {
    const snap = (await plugin.request('graph.snapshot', { fresh: false, watching: true })) as Snapshot
    set(snapshotAtom, snap)
  } catch (e) {
    set(snapshotAtom, {
      tree: { projects: [], agents: {} },
      at: null,
      error: e instanceof Error ? e.message : String(e),
    })
  }
}

async function loadCollapsed(): Promise<void> {
  try {
    const stored = (await plugin.request('graph.collapsed.get', {})) as Record<string, boolean>
    set(collapsedAtom, stored)
  } catch {
    // Ignore errors loading collapsed state
  }
}

async function saveCollapsed(sections: Record<string, boolean>): Promise<void> {
  try {
    await plugin.request('graph.collapsed.set', { sections })
  } catch {
    // Ignore errors saving collapsed state
  }
}

async function handleOpen(id: string): Promise<void> {
  try {
    await plugin.request('graph.open', { id })
  } catch {
    // Ignore errors opening
  }
}

export function setup(ctx: PanelContext): void {
  // Subscribe to graph.changed events
  ctx.subscriptions.push(
    plugin.on('graph.changed', () => {
      void loadSnapshot()
    })
  )

  // Load initial data
  void loadSnapshot()
  void loadCollapsed()
}

export default function Panel() {
  const snapshot = read(snapshotAtom)
  const collapsed = read(collapsedAtom)
  const selected = read(selectedAtom)

  // Show error callout if there is one
  if (snapshot?.error) {
    return (
      <Stack gap="md">
        <Callout tone="warning">{snapshot.error}</Callout>
      </Stack>
    )
  }

  // Show empty state if no projects
  if (!snapshot || snapshot.tree.projects.length === 0) {
    return (
      <Stack gap="md">
        <EmptyState title="No agents running in Orca" icon="activity" />
      </Stack>
    )
  }

  const items = viewItems(snapshot.tree)

  // Compute default expanded: all projects and worktrees except those stored as collapsed
  const defaultExpanded: string[] = []
  for (const project of snapshot.tree.projects) {
    const projectKey = `project:${project.name}`
    if (!collapsed[projectKey]) {
      defaultExpanded.push(projectKey)
    }
    for (const wt of project.worktrees) {
      const wtKey = `wt:${wt.id}`
      if (!collapsed[wtKey]) {
        defaultExpanded.push(wtKey)
      }
    }
  }

  const handleToggle = (item: { key: string; expanded: boolean }) => {
    const newCollapsed = { ...collapsed, [item.key]: !item.expanded }
    set(collapsedAtom, newCollapsed)
    void saveCollapsed(newCollapsed)
  }

  const handleSelect = (item: { key: string }) => {
    set(selectedAtom, item.key)
  }

  const handleAction = (item: { key: string }) => {
    const target = openTarget(item.key, snapshot.tree)
    if (target) {
      void handleOpen(target)
    }
  }

  // Build KeyValue items for selected key
  const detailItems = selected ? details(selected, snapshot.tree, Date.now()) : []

  return (
    <Stack gap="md">
      <Tree
        label="Agents"
        items={items}
        expanded={defaultExpanded}
        selected={selected ?? undefined}
        onToggle={handleToggle}
        onSelect={handleSelect}
        onAction={handleAction}
      />
      {detailItems.length > 0 && <KeyValue items={detailItems} />}
    </Stack>
  )
}
