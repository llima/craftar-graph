// Craftar Graph panel view: pure functions to transform the tree model into view items.
// This file is ours (not ported from Swarm Graph).

import type { Tree, TreeAgent } from './types'
import { SOURCE_LABEL } from './model'
import { stuckText } from './stuck'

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

    // Add waiting agents first
    for (const waitingId of project.waiting) {
      const agent = tree.agents[waitingId]
      if (!agent || !matches(agent, filter)) continue
      projectChildren.push({
        key: `waiting:${waitingId}`,
        label: `Waiting: ${agent.title}`,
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
      label: sub.description || sub.agentType,
      description: `${sub.state}, subagent`,
    })
  }

  // Build description: <state>, <shellLabel> plus optional <tool> and <in worktreeLabel>
  const descParts: string[] = agent.stuck ? ['stuck', agent.state, agent.shellLabel] : [agent.state, agent.shellLabel]
  if (agent.tool) {
    descParts.push(agent.tool)
  }
  if (agent.worktreeId !== currentWorktreeId) {
    descParts.push(`in ${agent.worktreeLabel}`)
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

  // Chat sessions with no terminal: show no details (handle is orca_session_id:..., not term_...)
  if (agent.handle && !agent.handle.startsWith('term_')) {
    return []
  }

  // If this is a subagent, show subagent details
  if (subagentId !== null) {
    const sub = agent.subagents.find((s) => s.id === subagentId)
    if (!sub) return []

    const rows: { label: string; value: string }[] = []
    rows.push({ label: 'Description', value: sub.description || sub.agentType })

    // State with time since
    if (sub.startedAt) {
      const mins = Math.floor((now - sub.startedAt) / 60000)
      rows.push({ label: 'State', value: `${sub.state} since ${mins} min` })
    } else {
      rows.push({ label: 'State', value: sub.state })
    }

    rows.push({ label: 'Worktree', value: agent.worktreeLabel })

    return rows
  }

  // Regular agent details
  const rows: { label: string; value: string }[] = []

  // Description
  rows.push({ label: 'Description', value: agent.title })

  // State with time since
  if (agent.stateSince) {
    const mins = Math.floor((now - agent.stateSince) / 60000)
    rows.push({ label: 'State', value: `${agent.state} since ${mins} min` })
  } else {
    rows.push({ label: 'State', value: agent.state })
  }

  // Link: source label with run name and alsoClaimedBy
  let linkValue: string
  if (agent.role === 'coordinator' && !agent.parentId) {
    // Coordinator with no parent: count children
    const childCount = agent.children.length
    linkValue = `coordinates ${childCount} agents`
  } else {
    linkValue = SOURCE_LABEL[agent.source]
    if (agent.run) {
      linkValue += ` (${agent.run})`
    }
    if (agent.alsoClaimedBy.length > 0) {
      linkValue += `, also claimed by ${agent.alsoClaimedBy.join(', ')}`
    }
  }
  rows.push({ label: 'Link', value: linkValue })
  if (agent.stuck) rows.push({ label: 'Stuck', value: stuckText(agent.stuck) })

  // Worktree
  rows.push({ label: 'Worktree', value: agent.worktreeLabel })

  // Tool
  if (agent.tool && agent.toolInput) {
    rows.push({ label: 'Tool', value: `${agent.tool}: ${agent.toolInput}` })
  } else if (agent.tool) {
    rows.push({ label: 'Tool', value: agent.tool })
  }

  return rows
}
