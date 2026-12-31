// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/model.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Tree model for the Craftar Graph panel. Ported from Swarm Graph, cut to what Craftar Graph needs.

import type {
  Autonomy,
  EdgeSource,
  NodeState,
  RawWorktree,
  RawTerminal,
  RawDispatch,
  RawAgent,
  RunHandles,
  Tree,
  TreeAgent,
  TreeProject,
  TreeWorktree,
  TreeSubagent,
} from './types'
import { dropWrappers, maskSecrets, shortBranch, shortCommand, shortPath } from './console'
import { t } from './i18n'
import { askedText } from './question'

/** Agent types are identifiers; other strings still go through secret masking. */
export function maskedType(type: string): string {
  return /^(?=.{1,64}$)[a-z-]+(?::[a-z-]+)?$/.test(type) ? type : maskSecrets(type)
}

export { type EdgeSource, type NodeState, type TreeAgent, type TreeProject, type TreeWorktree, type TreeSubagent, type Tree, type RunHandles } from './types'

/** Source label lookup; must be called at render time to get localized text. */
export function sourceLabel(source: EdgeSource): string {
  if (source === 'orca') return 'Orca'
  if (source === 'orchestration') return t('cg.link.orcaOrchestration')
  if (source === 'craftar-run') return t('cg.link.craftarRun')
  return t('cg.link.noLink')
}

const STATE_ORDER: Record<NodeState, number> = { waiting: 0, working: 1, done: 2 }

const SHELL_LABELS: Record<string, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  antigravity: 'Antigravity',
  gemini: 'Gemini CLI',
  opencode: 'OpenCode',
  opencode2: 'OpenCode',
  cursor: 'Cursor',
  copilot: 'Copilot',
  droid: 'Droid',
  grok: 'Grok',
  devin: 'Devin',
  kiro: 'Kiro',
  'qwen-code': 'Qwen Code',
  kimi: 'Kimi',
  pi: 'Pi'
}

/** Shell label for an agent type; unknown when none. */
export function shellLabel(shell: string | null | undefined): string {
  if (!shell) return 'unknown'
  return SHELL_LABELS[shell] ?? shell.charAt(0).toUpperCase() + shell.slice(1)
}

const TEXT_LIMIT = 700

/** Squashes whitespace and trims; from an orchestrator prompt, keeps only the task. */
export function cleanText(text: string | null | undefined, limit = TEXT_LIMIT): string | null {
  if (!text) return null
  let t = String(text)
  const task = t.indexOf('=== TASK ===')
  if (task >= 0) t = t.slice(task + '=== TASK ==='.length)
  // Orchestration mail: remove the service header and Subject.
  t = t.replace(/─{2,}\s*From:[\s\S]*?─{2,}/g, ' ').replace(/(^|\s)Subject:\s*/g, '$1')
  t = t.replace(/\s+/g, ' ').trim()
  if (!t) return null
  return t.length > limit ? t.slice(0, limit - 1).trimEnd() + '…' : t
}

/** Keys, tokens and e-mail addresses never reach a card. */
const masked = (text: string | null | undefined): string | null => (text ? maskSecrets(String(text)) : null)

/** Caps text at 2000 characters after masking, keeping head and tail. */
const cappedMessage = (text: string | null): string | null => {
  if (!text) return text
  if (text.length <= 2000) return text
  // Keep first 1000, then ellipsis, then last 997 (2000 total)
  return text.slice(0, 1000) + '\n\u2026\n' + text.slice(-997)
}

const GENERIC_BRANCHES = new Set(['main', 'master', 'head', 'trunk', 'develop'])

/** Workspace label; for a main branch, adds the project so "main" is not nameless. */
export function workspaceLabel(wt: { displayName?: string | null; repo?: string | null }): string {
  const name = (wt.displayName ?? '').trim()
  const repo = (wt.repo ?? '').trim()
  if (!name) return repo || 'workspace'
  if (repo && GENERIC_BRANCHES.has(name.toLowerCase())) return `${repo} · ${name}`
  return name
}

/** Map raw state string to NodeState. */
export function mapState(state: string | null | undefined): NodeState {
  if (state === 'working') return 'working'
  if (state === 'blocked' || state === 'waiting') return 'waiting'
  return 'done'
}

/**
 * A Claude agent back at its prompt after a question or a permission request was closed: Orca keeps its state at waiting,
 * with the same tool call, while the program itself is idle since (measured on 2026-12-19).
 */
export function closedAsk(a: RawAgent): boolean {
  const p = a.programStatus
  return mapState(a.state) === 'waiting' && (a.agentType ?? '').toLowerCase() === 'claude' && p?.state === 'idle' &&
    typeof p.observedAt === 'number' && p.observedAt >= (a.stateStartedAt ?? Infinity)
}

const STRUCTURED_PREFIX = 'structured-agent-session-'

/** Extract session id from a paneKey. */
export function sessionFromPaneKey(paneKey: string): string | null {
  if (!paneKey.startsWith(STRUCTURED_PREFIX)) return null
  const rest = paneKey.slice(STRUCTURED_PREFIX.length)
  const colon = rest.indexOf(':')
  return colon >= 0 ? rest.slice(0, colon) : rest
}

/** Check if setting child's parent to parent would create a cycle. */
export function createsCycle(childId: string, parentId: string, getParent: (id: string) => string | null): boolean {
  let cur: string | null = parentId
  for (let i = 0; cur && i < 50; i++) {
    if (cur === childId) return true
    cur = getParent(cur)
  }
  return false
}

type Built = {
  id: string
  paneKey: string
  address: string | null
  orcaSessionId: string | null
  parentPaneKey: string | null
  hasLivePty: boolean
  agentType: string
  state: NodeState
  closedAsk: boolean
  asks: string | null
  stateSince: number | null
  updatedAt: number | null
  monitoring: boolean
  taskTitle: string | null
  displayName: string | null
  conversationName: string | null
  prompt: string | null
  toolName: string | null
  toolInput: string | null
  lastAssistantMessage: string | null
  worktreeId: string
  worktreeSelector: string | null
  worktreeLabel: string
  worktreeDisplayName: string | null
  project: string | null
  branch: string | null
  path: string | null
  isMain: boolean
  bot: string | null
  subagents: TreeSubagent[]
  // Computed during edge resolution
  parentId: string | null
  source: EdgeSource
  role: 'coordinator' | 'agent' | 'child'
  run: string | null
  alsoClaimedBy: string[]
  children: string[]
  /** The last run by name whose coordinator.handle names this pane, as its folder is called. */
  leads: string | null
  /** In a workspace of this computer that is no bot's home. */
  local: boolean
}

/** Check if the conversation name matches the worktree's displayName or branch (case insensitive). */
function conversationMatchesWorkspace(b: Built): boolean {
  const name = cleanText(b.conversationName)
  if (!name) return false
  const lower = name.toLowerCase().trim()
  if (b.worktreeDisplayName && lower === b.worktreeDisplayName.toLowerCase().trim()) return true
  if (b.branch && lower === b.branch.toLowerCase().trim()) return true
  return false
}

/** Title for an agent: taskTitle, displayName, conversationName (unless it matches the workspace), or the workspace label. */
function agentTitle(b: Built): string {
  const task = cleanText(masked(dropWrappers(b.taskTitle)))
  if (task) return task
  const display = cleanText(masked(dropWrappers(b.displayName)))
  if (display) return display
  const conversation = cleanText(masked(dropWrappers(b.conversationName)))
  if (conversation && !conversationMatchesWorkspace(b)) return conversation
  return masked(b.worktreeLabel) ?? b.worktreeLabel
}

/** Sort key for a child agent (not masked for deterministic sorting). */
function agentSortKey(b: Built): string {
  const task = cleanText(dropWrappers(b.taskTitle))
  if (task) return task
  const display = cleanText(dropWrappers(b.displayName))
  if (display) return display
  const conversation = cleanText(dropWrappers(b.conversationName))
  if (conversation && !conversationMatchesWorkspace(b)) return conversation
  return b.worktreeLabel
}

/** A tab a coordinator named itself: exactly one of the two names, after the status glyph Claude Code may put first. */
const COORDINATOR_TAB = /^(?:[\u2800-\u28ff\u00b7\u2722\u2733\u2736\u273b\u273d*]\s+)?(?:COORDENADOR|COORDINATOR)$/u

const runKey = (run: RunHandles): string => run.dir ?? run.run

/**
 * The coordinator's terminal of each run that holds no coordinator.handle, by run: the one tab so named in a worktree of
 * the run's live agents. A guess is made only when nothing speaks against it: one such tab and no more, one agent in it,
 * no run's file that names it, no second run that would take it too, and no run with a live agent there that has lost
 * the coordinator its file names (the tab may well be that run's own coordinator, opened again).
 */
function coordinatorsByTab(runs: RunHandles[], terminals: RawTerminal[], agentAt: (handle: string) => { worktreeId: string } | undefined): Map<string, string> {
  const named = new Set(runs.flatMap((r) => [...(r.coordinator ? [r.coordinator] : []), ...r.agents]))
  const tabs = terminals.filter((t) => COORDINATOR_TAB.test(t.title.trim()))
  // For runs that lost their coordinator (file exists but coordinator is not live), track which worktrees hold their
  // live agents: a tab in such a worktree is contested even if no file names it.
  const contested = new Set<string>()
  for (const run of runs) {
    if (!run.coordinatorFile) continue
    // A run "lost its coordinator" when its file exists but the coordinator is not a live agent
    const coordLive = run.coordinator && agentAt(run.coordinator)
    if (coordLive) continue
    for (const h of run.agents) {
      const wt = agentAt(h)?.worktreeId
      if (wt) contested.add(wt)
    }
  }
  const picked = new Map<string, string>()
  for (const run of tabs.length > 0 ? runs : []) {
    if (run.coordinator || run.coordinatorFile) continue
    const worktrees = new Set(run.agents.flatMap((h) => agentAt(h)?.worktreeId ?? []))
    const here = tabs.filter((t) => worktrees.has(agentAt(t.handle)?.worktreeId ?? t.worktreeId ?? ''))
    const panes = here.filter((t) => agentAt(t.handle))
    if (new Set(here.map((t) => t.tabId)).size !== 1 || panes.length !== 1 || named.has(panes[0].handle)) continue
    const tabWt = agentAt(panes[0].handle)?.worktreeId ?? ''
    if (contested.has(tabWt)) continue
    picked.set(runKey(run), panes[0].handle)
  }
  const takers = [...picked.values()]
  return new Map([...picked].filter(([, handle]) => takers.filter((h) => h === handle).length === 1))
}

export function buildTree(input: {
  worktrees: RawWorktree[]
  terminals: RawTerminal[]
  dispatches: RawDispatch[]
  runs: RunHandles[]
  /** The record of autonomy of a run's coordinator, in the workspace of its tab. */
  autonomyOf?: (workspace: string, run: string) => Autonomy | null
}): Tree {
  // Build terminal handle to paneKey map
  const handleToPane = new Map<string, string>()
  for (const t of input.terminals) {
    handleToPane.set(t.handle, `${t.tabId}:${t.leafId}`)
  }

  // Build all agents from worktrees
  const agents: Built[] = []
  const byPaneKey = new Map<string, Built>()
  const byAddress = new Map<string, Built>()
  const bySession = new Map<string, Built[]>()

  for (const wt of input.worktrees) {
    const wtLabel = workspaceLabel(wt)
    const wtId = wt.worktreeId ?? 'unknown'
    const wtSelector = wt.address?.worktree ?? null
    const project = wt.repo ?? null
    const branch = shortBranch(wt.branch)
    const path = wt.path ?? null
    const isMain = wt.isMainWorktree ?? false
    const bot = typeof wt.bot === 'string' ? wt.bot : null
    const local = (wt.hostId ?? 'local') === 'local' && !wt.botHome

    for (const a of wt.agents ?? []) {
      // Rule 1: skip agents without paneKey or with hasLivePty === false
      if (!a.paneKey) continue
      if (a.hasLivePty === false) continue

      const subagents: TreeSubagent[] = (a.subagents ?? []).map((s) => ({
        id: s.id,
        agentType: maskedType(s.agentType),
        description: cleanText(masked(dropWrappers(s.description))),
        state: mapState(s.state),
        startedAt: s.startedAt ?? null,
      }))

      const built: Built = {
        id: a.paneKey,
        paneKey: a.paneKey,
        address: a.address ?? null,
        orcaSessionId: a.orcaSessionId ?? null,
        parentPaneKey: a.parentPaneKey ?? null,
        hasLivePty: a.hasLivePty ?? true,
        agentType: a.agentType ?? 'unknown',
        state: closedAsk(a) ? 'done' : mapState(a.state),
        closedAsk: closedAsk(a),
        asks: masked(askedText(a)),
        stateSince: a.stateStartedAt ?? null,
        updatedAt: a.updatedAt ?? a.stateStartedAt ?? null,
        monitoring: mapState(a.state) === 'working' && a.workingMode === 'monitoring',
        taskTitle: a.taskTitle ?? null,
        displayName: a.displayName ?? null,
        conversationName: a.conversationName ?? null,
        prompt: a.prompt ?? null,
        toolName: a.toolName ?? null,
        toolInput: a.toolInput ?? null,
        lastAssistantMessage: a.lastAssistantMessage ?? null,
        worktreeId: wtId,
        worktreeSelector: wtSelector,
        worktreeLabel: wtLabel,
        worktreeDisplayName: wt.displayName ?? null,
        project,
        branch,
        path,
        isMain,
        bot,
        subagents,
        // Will be set during edge resolution
        parentId: null,
        source: 'none',
        role: 'agent',
        run: null,
        alsoClaimedBy: [],
        children: [],
        leads: null,
        local,
      }
      agents.push(built)
      byPaneKey.set(built.paneKey, built)
      if (built.address) byAddress.set(built.address, built)
      if (built.orcaSessionId) {
        const list = bySession.get(built.orcaSessionId) ?? []
        list.push(built)
        bySession.set(built.orcaSessionId, list)
      }
    }
  }

  // Helper to find agent by paneKey or session
  const findByPaneKeyOrSession = (key: string): Built | undefined => {
    const direct = byPaneKey.get(key)
    if (direct) return direct
    const sid = sessionFromPaneKey(key)
    if (sid) {
      const list = bySession.get(sid)
      if (list && list.length > 0) return list[0]
    }
    return undefined
  }

  // Helper to find agent by address (term_...) or session id (orca_session_id:<sid>)
  const findByAddressOrSession = (handle: string): Built | undefined => {
    if (handle.startsWith('term_')) {
      return byAddress.get(handle)
    }
    if (handle.startsWith('orca_session_id:')) {
      const sid = handle.slice('orca_session_id:'.length)
      const list = bySession.get(sid)
      if (list && list.length > 0) return list[0]
    }
    return undefined
  }

  // Parent getter for cycle detection
  const getParent = (id: string): string | null => byPaneKey.get(id)?.parentId ?? null

  // Terminals that worker-list names as workers of a local dispatch (no coordinatedFrom). Such a dispatch
  // reaches the tree through parentPaneKey: Orca fills coordinatedFrom only with a paired peer's home label.
  const dispatchedHandles = new Set<string>()
  for (const d of input.dispatches) {
    if (d.coordinatedFrom) continue
    if (d.agentTerminalHandle) dispatchedHandles.add(d.agentTerminalHandle)
    if (d.resource?.terminalHandle) dispatchedHandles.add(d.resource.terminalHandle)
  }

  // Phase 1: Resolve parentPaneKey (source: orca; orchestration when worker-list names the child)
  for (const agent of agents) {
    if (!agent.parentPaneKey) continue
    if (agent.parentPaneKey.startsWith('peer:')) continue
    const parent = findByPaneKeyOrSession(agent.parentPaneKey)
    if (!parent || parent === agent) continue
    if (createsCycle(agent.id, parent.id, getParent)) continue
    agent.parentId = parent.id
    if (agent.address && dispatchedHandles.has(agent.address)) {
      agent.source = 'orchestration'
    } else {
      agent.source = 'orca'
      agent.role = 'child'
    }
  }

  // Phase 2: Resolve orchestration worker-list (source: orchestration)
  for (const d of input.dispatches) {
    if (!d.coordinatedFrom) continue
    // Find the worker by agentTerminalHandle or resource.terminalHandle
    let worker: Built | undefined
    if (d.agentTerminalHandle) {
      worker = byAddress.get(d.agentTerminalHandle)
    }
    if (!worker && d.resource?.terminalHandle) {
      worker = byAddress.get(d.resource.terminalHandle)
    }
    if (!worker) continue
    // Skip if already has parent
    if (worker.parentId) continue

    // Find the coordinator
    const coordinator = findByAddressOrSession(d.coordinatedFrom)
    if (!coordinator || coordinator === worker) continue
    if (createsCycle(worker.id, coordinator.id, getParent)) continue

    worker.parentId = coordinator.id
    worker.source = 'orchestration'
  }

  // Phase 3: Resolve craftar runs (source: craftar-run)
  // Sort runs by name (code point order) so last one wins for conflicts; two of one name by their folder
  const order = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0
  const sortedRuns = [...input.runs].sort((a, b) => order(a.run, b.run) || order(runKey(a), runKey(b)))
  const byTab = coordinatorsByTab(sortedRuns, input.terminals, (handle) => byPaneKey.get(handleToPane.get(handle) ?? ''))

  // Track claims for alsoClaimedBy: file-backed claims beat name-based ones
  const claims = new Map<string, { key: string; run: string; coordId: string; byFile: boolean }[]>()

  for (const run of sortedRuns) {
    // Find coordinator
    const handle = run.coordinator ?? byTab.get(runKey(run))
    if (!handle) continue
    const coordPane = handleToPane.get(handle)
    if (!coordPane) continue
    const coordinator = byPaneKey.get(coordPane)
    if (!coordinator) continue

    // Set run name on coordinator
    coordinator.run = run.run
    // Only a run that names its coordinator: one found by its tab's name is a guess, and a guess gets no colour
    if (run.coordinator) coordinator.leads = run.run
    const byFile = !!run.coordinator || !!run.coordinatorFile

    // Process agent handles
    for (const handle of run.agents) {
      const agentPane = handleToPane.get(handle)
      if (!agentPane) continue
      const agent = byPaneKey.get(agentPane)
      if (!agent || agent === coordinator) continue

      // Track claim
      const existing = claims.get(agent.id) ?? []
      existing.push({ key: runKey(run), run: run.run, coordId: coordinator.id, byFile })
      claims.set(agent.id, existing)
    }
  }

  // Apply claims: a file-backed claim beats one by name; among claims of the same kind the last run wins
  for (const [agentId, agentClaims] of claims) {
    const agent = byPaneKey.get(agentId)
    if (!agent) continue
    // Skip if already has parent
    if (agent.parentId) continue

    // File-backed claims take precedence; among same kind, last wins (runs sorted by name)
    const fileClaims = agentClaims.filter((c) => c.byFile)
    const winner = fileClaims.length > 0 ? fileClaims[fileClaims.length - 1] : agentClaims[agentClaims.length - 1]
    const coordinator = byPaneKey.get(winner.coordId)
    if (!coordinator || coordinator === agent) continue
    if (createsCycle(agent.id, coordinator.id, getParent)) continue

    agent.parentId = coordinator.id
    agent.source = 'craftar-run'
    agent.run = winner.run

    // Other claims go to alsoClaimedBy
    agent.alsoClaimedBy = agentClaims
      .filter((c) => c.key !== winner.key)
      .map((c) => c.run)
      .sort()
  }

  // Phase 4: Set role to coordinator for agents with children from orchestration or craftar-run
  const childrenMap = new Map<string, string[]>()
  for (const agent of agents) {
    if (agent.parentId && (agent.source === 'orchestration' || agent.source === 'craftar-run')) {
      const list = childrenMap.get(agent.parentId) ?? []
      list.push(agent.id)
      childrenMap.set(agent.parentId, list)
    }
  }
  for (const [parentId] of childrenMap) {
    const parent = byPaneKey.get(parentId)
    if (parent) parent.role = 'coordinator'
  }

  // Phase 5: Collect all children and sort them
  for (const agent of agents) {
    if (agent.parentId) {
      const parent = byPaneKey.get(agent.parentId)
      if (parent) parent.children.push(agent.id)
    }
  }
  // Sort children by state (waiting, working, done) then title
  for (const agent of agents) {
    agent.children.sort((a, b) => {
      const childA = byPaneKey.get(a)
      const childB = byPaneKey.get(b)
      if (!childA || !childB) return 0
      const stateOrder = STATE_ORDER[childA.state] - STATE_ORDER[childB.state]
      if (stateOrder !== 0) return stateOrder
      const titleA = agentSortKey(childA)
      const titleB = agentSortKey(childB)
      return titleA < titleB ? -1 : titleA > titleB ? 1 : 0
    })
  }

  // Build TreeAgent records
  const agentsMap: Record<string, TreeAgent> = {}
  for (const b of agents) {
    const title = agentTitle(b)
    const description = cleanText(masked(dropWrappers(b.taskTitle))) ?? cleanText(masked(dropWrappers(b.prompt).trimStart().split('\n')[0]))

    // Apply toolInput processing
    let toolInput: string | null = null
    if (b.toolInput) {
      let processed = shortCommand(masked(b.toolInput) ?? '')
      if (!processed) processed = shortPath(masked(b.toolInput) ?? '')
      if (processed.length > 240) processed = processed.slice(0, 239) + '…'
      toolInput = processed || null
    }

    const autonomy = b.leads && b.path && b.local && !b.bot ? input.autonomyOf?.(b.path, b.leads) : null

    agentsMap[b.id] = {
      id: b.id,
      handle: b.address,
      orcaSessionId: b.orcaSessionId,
      role: b.role,
      agentType: maskedType(b.agentType),
      shellLabel: shellLabel(maskedType(b.agentType)),
      state: b.state,
      stateSince: b.stateSince,
      updatedAt: b.updatedAt,
      monitoring: b.monitoring,
      stuck: null,
      title,
      description,
      tool: masked(b.toolName),
      toolInput,
      ...(b.asks ? { asks: b.asks } : {}),
      ...(b.closedAsk ? { closedAsk: true as const } : {}),
      project: masked(b.project),
      worktreeId: b.worktreeId,
      worktreeSelector: b.worktreeSelector,
      worktreeLabel: masked(b.worktreeLabel) ?? b.worktreeLabel,
      parentId: b.parentId,
      source: b.source,
      run: masked(b.run),
      alsoClaimedBy: b.alsoClaimedBy.map((r) => masked(r) ?? r),
      children: b.children,
      subagents: b.subagents,
      lastMessage: cappedMessage(masked(b.lastAssistantMessage)),
      ...(autonomy ? { autonomy } : {}),
    }
  }

  // Build projects and worktrees
  const projectMap = new Map<string, { worktrees: Map<string, TreeWorktree>; agents: Built[] }>()

  for (const b of agents) {
    const projectName = masked(b.project) ?? (masked(b.worktreeLabel) ?? b.worktreeLabel)
    let proj = projectMap.get(projectName)
    if (!proj) {
      proj = { worktrees: new Map(), agents: [] }
      projectMap.set(projectName, proj)
    }
    proj.agents.push(b)

    let wt = proj.worktrees.get(b.worktreeId)
    if (!wt) {
      wt = {
        id: b.worktreeId,
        label: masked(b.worktreeLabel) ?? b.worktreeLabel,
        branch: masked(b.branch),
        path: b.path,
        isMain: b.isMain,
        worktreeSelector: b.worktreeSelector,
        roots: [],
        bot: b.bot ? (masked(b.bot) ?? b.bot) : null,
      }
      proj.worktrees.set(b.worktreeId, wt)
    }
  }

  // Worktrees with no live agent, flagged: the Canvas's No activity row. An archived one and a bot's are left out.
  const withAgents = new Set(agents.map((b) => b.worktreeId))
  for (const raw of input.worktrees) {
    if (!raw.worktreeId || withAgents.has(raw.worktreeId)) continue
    if (raw.isArchived || raw.bot || raw.botHome) continue
    const label = workspaceLabel(raw)
    const projectName = masked(raw.repo) ?? (masked(label) ?? label)
    const proj = projectMap.get(projectName) ?? { worktrees: new Map(), agents: [] }
    projectMap.set(projectName, proj)
    proj.worktrees.set(raw.worktreeId, {
      id: raw.worktreeId,
      label: masked(label) ?? label,
      branch: masked(shortBranch(raw.branch)),
      path: raw.path ?? null,
      isMain: raw.isMainWorktree ?? false,
      worktreeSelector: raw.address?.worktree ?? null,
      roots: [],
      bot: null,
      idle: true,
    })
  }

  // Find roots: agents with no parent that belong to this worktree
  for (const [, proj] of projectMap) {
    for (const [wtId, wt] of proj.worktrees) {
      wt.roots = proj.agents
        .filter((b) => b.worktreeId === wtId && !b.parentId)
        .map((b) => b.id)
    }
  }

  // Build waiting list for each project
  const projects: TreeProject[] = []
  for (const [name, proj] of [...projectMap].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)) {
    // Sort worktrees: main first, then by label
    const worktrees = [...proj.worktrees.values()].sort((a, b) => {
      if (a.isMain !== b.isMain) return a.isMain ? -1 : 1
      return a.label < b.label ? -1 : a.label > b.label ? 1 : 0
    })

    // Waiting agents: coordinators first, then by stateSince ascending
    const waiting = proj.agents
      .filter((b) => b.state === 'waiting')
      .sort((a, b) => {
        const aIsCoord = a.role === 'coordinator' ? 0 : 1
        const bIsCoord = b.role === 'coordinator' ? 0 : 1
        if (aIsCoord !== bIsCoord) return aIsCoord - bIsCoord
        return (a.stateSince ?? Infinity) - (b.stateSince ?? Infinity)
      })
      .map((b) => b.id)

    projects.push({ name: masked(name) ?? name, worktrees, waiting })
  }

  return { projects, agents: agentsMap }
}

/** The tree without its idle worktrees, nor the projects left with none: what runs now, as the panel shows it. */
export function liveTree(tree: Tree): Tree {
  const projects = tree.projects
    .map((p) => ({ ...p, worktrees: p.worktrees.filter((w) => !w.idle) }))
    .filter((p) => p.worktrees.length > 0)
  return { ...tree, projects }
}
