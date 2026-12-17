// Types for raw data from Orca CLI responses.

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
  conversationName?: string | null
  lastAssistantMessage?: string | null
  toolName?: string | null
  toolInput?: string | null
  stateStartedAt?: number | null
  updatedAt?: number | null
  subagents?: RawAgent[]
}

/** Worktree from `orca worktree ps --json`. */
export type RawWorktree = {
  worktreeId?: string
  repo?: string | null
  displayName?: string | null
  branch?: string | null
  isMainWorktree?: boolean
  path?: string | null
  bot?: string | null
  botHome?: boolean
  status?: string | null
  address?: { worktree?: string | null } | null
  agents?: RawAgent[]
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
  title: string
  agent: string | null
  worktreePath: string | null
}
