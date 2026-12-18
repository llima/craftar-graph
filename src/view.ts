// Craftar Graph panel view: pure functions to transform the tree model into view items.
// This file is ours (not ported from Swarm Graph).

import type { Tree, TreeAgent } from './types'
import { sourceLabel } from './model'
import { stuckText } from './stuck'
import { maskSecrets } from './console'
import { t } from './i18n'

/** Format a reset timestamp as a local time (HH:MM under a day, M/D otherwise). */
export function formatResetTime(resetsAt: number | null, now: number): string {
  if (!resetsAt) return ''
  const ms = resetsAt - now
  if (ms <= 0) return t('ab.now')
  const d = new Date(resetsAt)
  const h = Math.floor(ms / 3600_000)
  if (h < 24) {
    const hours = String(d.getHours()).padStart(2, '0')
    const mins = String(d.getMinutes()).padStart(2, '0')
    return `${hours}:${mins}`
  }
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export type ViewItem = { key: string; label: string; description?: string; children?: ViewItem[] }
/** What the tree shows: every agent, only agents waiting for a person, or only stuck agents. */
export type ViewFilter = 'all' | 'waiting' | 'stuck'

function matches(agent: TreeAgent, filter: ViewFilter): boolean {
  if (filter === 'waiting') return agent.state === 'waiting'
  if (filter === 'stuck') return agent.stuck !== null
  return true
}

/**
 * Build tree view items from the tree model.
 * One item per project, containing waiting agents and worktrees.
 * Worktrees contain their root agents; agents contain their children and subagents.
 */
export function viewItems(tree: Tree, filter: ViewFilter = 'all'): ViewItem[] {
  const items: ViewItem[] = []

  for (const project of tree.projects) {
    const projectChildren: ViewItem[] = []

    // Add waiting agents first (at the top of a project)
    for (const waitingId of project.waiting) {
      const agent = tree.agents[waitingId]
      if (!agent || !matches(agent, filter)) continue
      // Show the stuck reason when the agent is stuck, else just the title
      const description = agent.stuck ? stuckText(agent.stuck) : undefined
      projectChildren.push({
        key: `waiting:${waitingId}`,
        label: t('cg.view.waiting', { title: agent.title }),
        description,
      })
    }

    // Add worktrees
    for (const wt of project.worktrees) {
      const wtChildren: ViewItem[] = []
      for (const rootId of wt.roots) {
        const rootAgent = tree.agents[rootId]
        if (!rootAgent) continue
        const item = buildAgentItem(rootAgent, wt.id, tree, filter)
        if (item) wtChildren.push(item)
      }
      // Under a filter, a worktree with nothing left is not drawn.
      if (filter !== 'all' && wtChildren.length === 0) continue
      projectChildren.push({
        key: `wt:${wt.id}`,
        label: wt.label,
        children: wtChildren,
      })
    }

    if (filter !== 'all' && projectChildren.length === 0) continue
    items.push({
      key: `project:${project.name}`,
      label: project.name,
      children: projectChildren,
    })
  }

  return items
}

/**
 * Build a view item for an agent, recursively including children and subagents.
 */
function buildAgentItem(agent: TreeAgent, currentWorktreeId: string, tree: Tree, filter: ViewFilter): ViewItem | null {
  const children: ViewItem[] = []

  // Add child agents
  for (const childId of agent.children) {
    const child = tree.agents[childId]
    if (!child) continue
    const item = buildAgentItem(child, currentWorktreeId, tree, filter)
    if (item) children.push(item)
  }

  // Under a filter, an agent is drawn when it matches or keeps a matching child below it.
  if (!matches(agent, filter) && children.length === 0) return null

  // Add subagents (only in the full view: a subagent is never waiting or stuck on its own)
  for (const sub of filter === 'all' ? agent.subagents : []) {
    children.push({
      key: `sub:${agent.id}:${sub.id}`,
      label: sub.description || maskSecrets(sub.agentType),
      description: `${sub.state}, ${t('cg.state.subagent')}`,
    })
  }

  // Build description: <state>, <shellLabel> plus optional <tool> and <in worktreeLabel>
  const descParts: string[] = agent.stuck ? [t('cg.state.stuck'), agent.state, agent.shellLabel] : [agent.state, agent.shellLabel]
  if (agent.tool) {
    descParts.push(agent.tool)
  }
  if (agent.worktreeId !== currentWorktreeId) {
    descParts.push(t('cg.view.in', { worktree: agent.worktreeLabel }))
  }

  return {
    key: agent.id,
    label: agent.title,
    description: descParts.join(', '),
    children: children.length > 0 ? children : undefined,
  }
}

/**
 * Determine what to open when clicking on a tree item.
 * Returns the agent id to open, or null for projects and worktrees.
 */
export function openTarget(key: string, tree: Tree): string | null {
  // Projects and worktrees return null
  if (key.startsWith('project:') || key.startsWith('wt:')) {
    return null
  }

  // Waiting items: extract the agent id
  if (key.startsWith('waiting:')) {
    return key.slice('waiting:'.length)
  }

  // Subagent items: extract the agent id (the parent)
  if (key.startsWith('sub:')) {
    // key format: sub:<agentId>:<subId>
    const parts = key.slice('sub:'.length).split(':')
    if (parts.length >= 2) {
      // Rejoin all parts except the last one, in case agent id contains colons
      return parts.slice(0, -1).join(':')
    }
    return null
  }

  // Agent id: check if it exists in the tree
  if (tree.agents[key]) {
    return key
  }

  return null
}

/**
 * Build detail rows for an agent, waiting item, or subagent.
 * Returns empty array for project or worktree keys, and for chat sessions with no terminal.
 */
export function details(key: string, tree: Tree, now: number): { label: string; value: string }[] {
  // Projects and worktrees have no details
  if (key.startsWith('project:') || key.startsWith('wt:')) {
    return []
  }

  // Extract agent id
  let agentId: string
  let subagentId: string | null = null

  if (key.startsWith('waiting:')) {
    agentId = key.slice('waiting:'.length)
  } else if (key.startsWith('sub:')) {
    // key format: sub:<agentId>:<subId>
    const parts = key.slice('sub:'.length).split(':')
    if (parts.length >= 2) {
      subagentId = parts[parts.length - 1]
      agentId = parts.slice(0, -1).join(':')
    } else {
      return []
    }
  } else {
    agentId = key
  }

  const agent = tree.agents[agentId]
  if (!agent) return []

  // If this is a subagent, show subagent details
  if (subagentId !== null) {
    const sub = agent.subagents.find((s) => s.id === subagentId)
    if (!sub) return []

    const rows: { label: string; value: string }[] = []
    rows.push({ label: t('cg.detail.description'), value: sub.description || sub.agentType })

    // State with time since
    if (sub.startedAt) {
      const mins = Math.floor((now - sub.startedAt) / 60000)
      rows.push({ label: t('cg.detail.state'), value: t('cg.state.since', { state: sub.state, m: mins }) })
    } else {
      rows.push({ label: t('cg.detail.state'), value: sub.state })
    }

    rows.push({ label: t('cg.detail.worktree'), value: agent.worktreeLabel })

    return rows
  }

  // Regular agent details
  const rows: { label: string; value: string }[] = []

  // Description: agent.description ?? agent.title (spec 7.2)
  const descriptionValue = agent.description ?? agent.title
  rows.push({ label: t('cg.detail.description'), value: descriptionValue })

  // Task: agent.title when different from description (spec 7.2)
  if (agent.description && agent.title !== agent.description) {
    rows.push({ label: t('cg.detail.task'), value: agent.title })
  }

  // State with time since
  if (agent.stateSince) {
    const mins = Math.floor((now - agent.stateSince) / 60000)
    rows.push({ label: t('cg.detail.state'), value: t('cg.state.since', { state: agent.state, m: mins }) })
  } else {
    rows.push({ label: t('cg.detail.state'), value: agent.state })
  }

  // Link: source label with run name and alsoClaimedBy
  let linkValue: string
  if (agent.role === 'coordinator' && !agent.parentId) {
    // Coordinator with no parent: count children
    const childCount = agent.children.length
    linkValue = t('cg.link.coordinates', { n: childCount })
  } else {
    linkValue = sourceLabel(agent.source)
    if (agent.run) {
      linkValue += ` (${agent.run})`
    }
    if (agent.alsoClaimedBy.length > 0) {
      linkValue += `, ${t('cg.link.alsoClaimedBy', { runs: agent.alsoClaimedBy.join(', ') })}`
    }
  }
  rows.push({ label: t('cg.detail.link'), value: linkValue })

  // Stuck
  if (agent.stuck) rows.push({ label: t('cg.detail.stuck'), value: stuckText(agent.stuck) })

  // Worktree
  rows.push({ label: t('cg.detail.worktree'), value: agent.worktreeLabel })

  // Tool
  if (agent.tool && agent.toolInput) {
    rows.push({ label: t('cg.detail.tool'), value: `${agent.tool}: ${agent.toolInput}` })
  } else if (agent.tool) {
    rows.push({ label: t('cg.detail.tool'), value: agent.tool })
  }

  return rows
}
