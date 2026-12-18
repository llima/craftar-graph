// Craftar Graph panel: a components panel showing the agent tree.
// This file is ours (not ported from Swarm Graph).

import {
  atom,
  read,
  set,
  plugin,
  Callout,
  Collapsible,
  EmptyState,
  Tree,
  KeyValue,
  Stack,
  type PanelContext,
} from 'orca'
import type { Tree as TreeModel } from './types'
import type { Direction, PlanInfo } from './direction'
import type { CostView, CostItem } from './cost'
import { viewItems, openTarget, details } from './view'

type Snapshot = {
  tree: TreeModel
  at: number | null
  error: string | null
  direction: Direction
  cost: CostView
  tokensToday: { total: number | null; since: number | null }
}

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
      direction: { path: '', plans: [], error: null },
      cost: { workspaces: [], tasks: [], price: null, money: {}, error: null },
      tokensToday: { total: null, since: null },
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

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

function DirectionSection(props: { direction: Direction; collapsed: Record<string, boolean>; onToggle: (key: string, open: boolean) => void }) {
  const { direction, collapsed, onToggle } = props
  const isOpen = !collapsed['section:direction']

  if (direction.error) {
    return (
      <Collapsible
        title="Direction"
        open={isOpen}
        onChange={(open: boolean) => onToggle('section:direction', open)}
      >
        <Stack gap="sm">
          <Callout tone="warning">{direction.error}</Callout>
        </Stack>
      </Collapsible>
    )
  }

  if (direction.plans.length === 0) {
    return (
      <Collapsible
        title="Direction"
        open={isOpen}
        onChange={(open: boolean) => onToggle('section:direction', open)}
      >
        <Stack gap="sm">
          <EmptyState title="No plans found" icon="file-text" />
        </Stack>
      </Collapsible>
    )
  }

  const items: Array<{ label: string; value: string }> = []
  for (const plan of direction.plans) {
    if (plan.goal) {
      items.push({ label: plan.title || plan.file, value: plan.goal })
    }
    for (const item of plan.items.slice(0, 10)) {
      items.push({ label: '', value: item })
    }
  }

  return (
    <Collapsible
      title="Direction"
      open={isOpen}
      onChange={(open: boolean) => onToggle('section:direction', open)}
    >
      <Stack gap="sm">
        <KeyValue items={items} />
      </Stack>
    </Collapsible>
  )
}

function CostSection(props: { cost: CostView; tokensToday: { total: number | null; since: number | null }; collapsed: Record<string, boolean>; onToggle: (key: string, open: boolean) => void }) {
  const { cost, tokensToday, collapsed, onToggle } = props
  const isOpen = !collapsed['section:cost']

  if (cost.error) {
    return (
      <Collapsible
        title="Cost"
        open={isOpen}
        onChange={(open: boolean) => onToggle('section:cost', open)}
      >
        <Stack gap="sm">
          <Callout tone="warning">{cost.error}</Callout>
        </Stack>
      </Collapsible>
    )
  }

  const items: Array<{ label: string; value: string }> = []

  // Today's total
  if (tokensToday.total !== null) {
    const value = cost.price
      ? `${formatTokens(tokensToday.total)} tokens`
      : formatTokens(tokensToday.total)
    items.push({ label: 'Today', value })
  }

  // Workspaces
  for (const ws of cost.workspaces.slice(0, 10)) {
    const money = cost.money[ws.id]
    const value = money ? `${formatTokens(ws.tokens)} (${money})` : formatTokens(ws.tokens)
    items.push({ label: ws.label, value })
  }

  // Tasks
  for (const task of cost.tasks.slice(0, 10)) {
    const money = cost.money[task.id]
    const value = money ? `${formatTokens(task.tokens)} (${money})` : formatTokens(task.tokens)
    items.push({ label: task.label, value })
  }

  if (items.length === 0) {
    return (
      <Collapsible
        title="Cost"
        open={isOpen}
        onChange={(open: boolean) => onToggle('section:cost', open)}
      >
        <Stack gap="sm">
          <EmptyState title="No token data" icon="gauge" />
        </Stack>
      </Collapsible>
    )
  }

  return (
    <Collapsible
      title="Cost"
      open={isOpen}
      onChange={(open: boolean) => onToggle('section:cost', open)}
    >
      <Stack gap="sm">
        <KeyValue items={items} />
      </Stack>
    </Collapsible>
  )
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

  const handleSectionToggle = (key: string, open: boolean) => {
    const newCollapsed = { ...collapsed, [key]: !open }
    set(collapsedAtom, newCollapsed)
    void saveCollapsed(newCollapsed)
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
      {snapshot.direction && (
        <DirectionSection
          direction={snapshot.direction}
          collapsed={collapsed}
          onToggle={handleSectionToggle}
        />
      )}
      {snapshot.cost && (
        <CostSection
          cost={snapshot.cost}
          tokensToday={snapshot.tokensToday ?? { total: null, since: null }}
          collapsed={collapsed}
          onToggle={handleSectionToggle}
        />
      )}
    </Stack>
  )
}
