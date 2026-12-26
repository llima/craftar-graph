// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/model.ts (types), MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Types for raw data from Orca CLI responses.

/** Subagent from `orca worktree ps --json`. */
export type RawSubagent = {
  id: string
  agentType: string
  description: string | null
  state: string
  startedAt: number | null
}

/** Agent from `orca worktree ps --json`. */
export type RawAgent = {
  paneKey?: string | null
  address?: string | null
  orcaSessionId?: string | null
  parentPaneKey?: string | null
  state?: string | null
  workingMode?: string | null
  agentType?: string | null
  prompt?: string | null
  taskTitle?: string | null
  displayName?: string | null
  conversationName?: string | null // The conversation name Orca records; may equal the workspace name for structured sessions
  lastAssistantMessage?: string | null
  toolName?: string | null
  toolInput?: string | null
  stateStartedAt?: number | null
  updatedAt?: number | null
  hasLivePty?: boolean
  /** What the agent's program says of itself: blocked on a question or a permission, or idle at its prompt. */
  programStatus?: { state?: string | null; kind?: string | null; message?: string | null; observedAt?: number | null } | null
  subagents?: RawSubagent[]
}

/** Worktree from `orca worktree ps --json`. */
export type RawWorktree = {
  worktreeId?: string
  repo?: string | null
  displayName?: string | null
  branch?: string | null
  isMainWorktree?: boolean
  isArchived?: boolean
  path?: string | null
  hostId?: string | null // 'local' for this computer
  bot?: string | null
  botHome?: boolean
  status?: string | null
  address?: { worktree?: string | null } | null
  agents?: RawAgent[]
}

/** Worktree with optional linked PR fields for cost calculation. */
export type RawWorktreeWithPR = RawWorktree & {
  linkedPR?: number | string | { number?: unknown; url?: unknown } | null
  linkedGitLabMR?: number | string | { iid?: unknown; url?: unknown } | null
}

/** Dispatch row from `orca orchestration worker-list --full --json`. */
export type RawDispatch = {
  dispatchId?: string
  taskId?: string
  runId?: string
  agentTerminalHandle?: string | null
  coordinatedFrom?: string | null
  resource?: { endpointIncarnation?: string | null; terminalHandle?: string | null } | null
}

/** Terminal from `orca terminal list --json`. */
export type RawTerminal = {
  handle: string
  tabId: string
  leafId: string
  worktreeId: string | null
  worktreePath: string | null
  title: string
}

// Tree model types

export type EdgeSource = 'orca' | 'orchestration' | 'craftar-run' | 'none'

export type NodeState = 'working' | 'waiting' | 'done'

export type TreeSubagent = {
  id: string
  agentType: string
  description: string | null
  state: NodeState
  startedAt: number | null
}

export type TreeAgent = {
  id: string                 // the paneKey
  handle: string | null      // the address (term_...)
  orcaSessionId: string | null // the session id from Orca's history API
  role: 'coordinator' | 'agent' | 'child'   // coordinator: has children by orchestration or craftar run; child: under its parent by parentPaneKey, unless worker-list names it as a local dispatch's worker; else agent
  agentType: string
  shellLabel: string
  state: NodeState
  stateSince: number | null
  updatedAt: number | null   // raw updatedAt ?? stateStartedAt, as Swarm Graph
  monitoring: boolean        // working with workingMode monitoring: a coordinator watching its workers
  stuck: import('./stuck').StuckWhy | null // set by the worker after buildTree; null from buildTree
  title: string              // cleanText(taskTitle) ?? cleanText(displayName) ?? workspaceLabel(worktree)
  description: string | null // masked cleanText(taskTitle) ?? masked first line of prompt
  tool: string | null
  toolInput: string | null   // toolInput masked, shortCommand applied, at most 240 chars
  project: string | null
  worktreeId: string
  worktreeSelector: string | null // address.worktree from Orca: identity:wt2:local:<uuid> for git worktrees
  worktreeLabel: string
  parentId: string | null
  source: EdgeSource         // how it got its parent; 'none' when it has neither parent nor children
  run: string | null         // the craftar run name, when source is 'craftar-run' (or for its coordinator)
  alsoClaimedBy: string[]    // other craftar runs whose handles map to this pane
  children: string[]         // ids, sorted by state (waiting, working, done) then title
  subagents: TreeSubagent[]
  asks?: string // an open question, masked, as worktree ps gives it
  closedAsk?: true // it closed a question or a permission request and is back at its prompt: not waiting, not finished
  lastMessage?: string | null // the agent's lastAssistantMessage, masked, in memory only
  autonomy?: Autonomy // what the owner lets this coordinator do alone; drawn, and nothing decides by it
}

export type TreeWorktree = {
  id: string
  label: string
  branch: string | null
  path: string | null
  isMain: boolean
  worktreeSelector: string | null // address.worktree from Orca: identity:wt2:local:<uuid> for git worktrees
  roots: string[]
  bot?: string | null // the bot name from the raw worktree, masked
  idle?: boolean // no live agent: the Canvas folds it into its No activity row; the panel never gets it
}

export type TreeProject = {
  name: string
  worktrees: TreeWorktree[]
  waiting: string[]
}

export type Tree = {
  projects: TreeProject[]
  agents: Record<string, TreeAgent>
}

export type RunHandles = {
  /** The run's folder, which tells two runs of one name apart; never shown. */
  dir?: string
  run: string
  coordinator: string | null
  /** A coordinator.handle stands in the folder, also one that holds no handle or is not a plain file. */
  coordinatorFile?: boolean
  agents: string[]
}

/** What an owner lets a coordinator do alone, as its autonomy.md says it: text cleaned and masked, nothing that acts. */
export type Autonomy = {
  /** Its last day has passed. */
  ended: boolean
  may: string
  asks: string | null
  until: string
  /** When it was given, in milliseconds. */
  since: number
}
