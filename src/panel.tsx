// Craftar Graph panel: a components panel showing the agent tree.
// This file is ours (not ported from Swarm Graph).

import {
  atom,
  read,
  set,
  plugin,
  Button,
  Callout,
  Collapsible,
  EmptyState,
  Tree,
  KeyValue,
  Select,
  Stack,
  Text,
  List,
  ListItem,
  type PanelContext,
} from 'orca'
import type { Tree as TreeModel, TreeAgent } from './types'
import type { Direction, PlanInfo } from './direction'
import type { CostView, CostItem } from './cost'
import type { Account } from './accounts'
import type { ForecastView, ForecastRow, WindowForecast } from './forecast'
import type { CleanupRow, CleanupKeep, CleanupMerge } from './cleanup'
import type { Digest, TodayEntry } from './today'
import { digestLine } from './today'
import { viewItems, openTarget, details, type ViewFilter } from './view'
import { maskSecrets } from './console'
import { t } from './i18n'

type Snapshot = {
  tree: TreeModel
  at: number | null
  error: string | null
  direction?: Direction
  cost?: CostView
  tokensToday?: { total: number | null; since: number | null }
  accounts?: { list: Account[]; forecast: ForecastView | null; error: string | null }
  today?: { digest: Digest; entries: TodayEntry[] }
}

type CleanupScan = { rows: CleanupRow[]; at: number | null; error: string | null }

const snapshotAtom = atom<Snapshot | null>(null)
// Section collapsed state: only section:* keys, persisted to storage
const sectionCollapsedAtom = atom<Record<string, boolean>>({})
// Tree expanded state: projects, worktrees, and agents; in panel memory only, never stored
const treeExpandedAtom = atom<Set<string>>(new Set())
const selectedAtom = atom<string | null>(null)
const cleanupAtom = atom<CleanupScan | null>(null)
const cleanupLoadingAtom = atom<boolean>(false)
const filterAtom = atom<ViewFilter>('all')
const FILTER_OPTIONS = [
  { value: 'all', label: t('ab.filterAll') },
  { value: 'waiting', label: t('ab.filterNeeds') },
  { value: 'stuck', label: t('ab.filterStuck') },
] as const
const FILTER_OF: Record<string, ViewFilter> = { all: 'all', waiting: 'waiting', stuck: 'stuck' }

async function loadSnapshot(): Promise<void> {
  try {
    const snap = (await plugin.request('graph.snapshot', { fresh: false, watching: true })) as Snapshot
    set(snapshotAtom, snap)
  } catch (e) {
    set(snapshotAtom, {
      tree: { projects: [], agents: {} },
      at: null,
      error: maskSecrets(e instanceof Error ? e.message : String(e)),
      direction: { path: '', plans: [], error: null },
      cost: { workspaces: [], tasks: [], price: null, money: {}, note: null, error: null },
      tokensToday: { total: null, since: null },
    })
  }
}

async function loadCollapsed(): Promise<void> {
  try {
    const stored = (await plugin.request('graph.collapsed.get', {})) as Record<string, boolean>
    set(sectionCollapsedAtom, stored)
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

async function loadCleanup(): Promise<void> {
  set(cleanupLoadingAtom, true)
  try {
    const scan = (await plugin.request('graph.cleanup.scan', {})) as CleanupScan
    set(cleanupAtom, scan)
  } catch (e) {
    set(cleanupAtom, { rows: [], at: null, error: maskSecrets(e instanceof Error ? e.message : String(e)) })
  } finally {
    set(cleanupLoadingAtom, false)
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

function TodaySection(props: {
  today: { digest: Digest; entries: TodayEntry[] }
  collapsed: Record<string, boolean>
  onToggle: (key: string, open: boolean) => void
  onSelect: (agentId: string) => void
  onSelectWorktree: (key: string) => void
}) {
  const { today, collapsed, onToggle, onSelect, onSelectWorktree } = props
  // Today section is open by default
  const isOpen = collapsed['section:today'] !== true

  const handleEntryPress = (entry: TodayEntry) => {
    if (entry.agentId) {
      onSelect(entry.agentId)
    } else if (entry.worktreeKey) {
      onSelectWorktree(entry.worktreeKey)
    }
  }

  return (
    <Collapsible
      title={t('cg.section.today')}
      open={isOpen}
      onChange={(open: boolean) => onToggle('section:today', open)}
    >
      <Stack gap="sm">
        <Text>{digestLine(today.digest)}</Text>
        {today.entries.length > 0 && (
          <List>
            {today.entries.map((entry) => (
              <ListItem
                key={entry.id}
                title={entry.title}
                description={entry.line}
                onPress={entry.agentId || entry.worktreeKey ? () => handleEntryPress(entry) : undefined}
              />
            ))}
          </List>
        )}
      </Stack>
    </Collapsible>
  )
}

function DirectionSection(props: { direction: Direction; collapsed: Record<string, boolean>; onToggle: (key: string, open: boolean) => void }) {
  const { direction, collapsed, onToggle } = props
  const isOpen = !collapsed['section:direction']

  if (direction.error) {
    return (
      <Collapsible
        title={t('cg.section.direction')}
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
        title={t('cg.section.direction')}
        open={isOpen}
        onChange={(open: boolean) => onToggle('section:direction', open)}
      >
        <Stack gap="sm">
          <EmptyState title={t('cg.empty.noPlans')} icon="file-text" />
        </Stack>
      </Collapsible>
    )
  }

  const kvItems: Array<{ label: string; value: string }> = []
  const textLines: string[] = []
  for (const plan of direction.plans) {
    if (plan.goal) {
      kvItems.push({ label: plan.title || plan.file, value: plan.goal })
    }
    for (const item of plan.items.slice(0, 10)) {
      textLines.push(item)
    }
  }

  return (
    <Collapsible
      title={t('cg.section.direction')}
      open={isOpen}
      onChange={(open: boolean) => onToggle('section:direction', open)}
    >
      <Stack gap="sm">
        {kvItems.length > 0 && <KeyValue items={kvItems} />}
        {textLines.length > 0 && (
          <List>
            {textLines.map((line, i) => (
              <ListItem key={i} title={line} />
            ))}
          </List>
        )}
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
        title={t('cg.section.cost')}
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
    items.push({ label: t('cg.section.today'), value })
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
        title={t('cg.section.cost')}
        open={isOpen}
        onChange={(open: boolean) => onToggle('section:cost', open)}
      >
        <Stack gap="sm">
          <EmptyState title={t('cg.empty.noTokenData')} icon="gauge" />
        </Stack>
      </Collapsible>
    )
  }

  return (
    <Collapsible
      title={t('cg.section.cost')}
      open={isOpen}
      onChange={(open: boolean) => onToggle('section:cost', open)}
    >
      <Stack gap="sm">
        <KeyValue items={items} />
      </Stack>
    </Collapsible>
  )
}

function formatResetTime(resetsAt: number | null, now: number): string {
  if (!resetsAt) return ''
  const ms = resetsAt - now
  if (ms <= 0) return 'now'
  const d = new Date(resetsAt)
  const h = Math.floor(ms / 3600_000)
  if (h < 24) {
    const hours = String(d.getHours()).padStart(2, '0')
    const mins = String(d.getMinutes()).padStart(2, '0')
    return `${hours}:${mins}`
  }
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function forecastText(wf: WindowForecast, now: number): string | null {
  if (wf.exhaustAt === null) return null
  if (wf.exhaustAt <= now) return t('cg.account.exhausted')
  const ms = wf.exhaustAt - now
  const h = Math.floor(ms / 3600_000)
  const m = Math.floor((ms % 3600_000) / 60_000)
  if (h < 1) return t('cg.account.runsOutMin', { m })
  if (h < 24) return t('cg.account.runsOutH', { h, m })
  const days = Math.ceil(ms / 86400_000)
  return t('cg.account.runsOutDays', { d: days })
}

function AccountSection(props: {
  accounts: { list: Account[]; forecast: ForecastView | null; error: string | null }
  collapsed: Record<string, boolean>
  onToggle: (key: string, open: boolean) => void
}) {
  const { accounts, collapsed, onToggle } = props
  const isOpen = !collapsed['section:account']
  const now = Date.now()

  if (accounts.error) {
    return (
      <Collapsible
        title={t('cg.section.account')}
        open={isOpen}
        onChange={(open: boolean) => onToggle('section:account', open)}
      >
        <Stack gap="sm">
          <Callout tone="warning">{accounts.error}</Callout>
        </Stack>
      </Collapsible>
    )
  }

  if (accounts.list.length === 0) {
    return (
      <Collapsible
        title={t('cg.section.account')}
        open={isOpen}
        onChange={(open: boolean) => onToggle('section:account', open)}
      >
        <Stack gap="sm">
          <EmptyState title={t('cg.empty.noAccounts')} icon="gauge" />
        </Stack>
      </Collapsible>
    )
  }

  const kvItems: Array<{ label: string; value: string }> = []
  const textLines: string[] = []
  for (const a of accounts.list) {
    // Label with active status
    const activeText = a.active ? t('cg.account.active') : t('cg.account.inactive')
    kvItems.push({ label: a.label, value: activeText })
    // Windows
    for (const w of a.windows) {
      const left = 100 - w.used
      const reset = formatResetTime(w.resetsAt, now)
      textLines.push(`${w.label}: ${left}% left${reset ? `, resets ${reset}` : ''}`)
    }
    // Forecast if available
    if (accounts.forecast) {
      const row = accounts.forecast.rows.find((r) => r.key === a.key)
      if (row) {
        const wf = row.windows[row.main]
        const ft = forecastText(wf, now)
        if (ft) textLines.push(ft)
      }
    }
  }

  return (
    <Collapsible
      title={t('cg.section.account')}
      open={isOpen}
      onChange={(open: boolean) => onToggle('section:account', open)}
    >
      <Stack gap="sm">
        {kvItems.length > 0 && <KeyValue items={kvItems} />}
        {textLines.map((line, i) => (
          <Text key={i}>{line}</Text>
        ))}
      </Stack>
    </Collapsible>
  )
}

function formatIdleDays(lastActive: number | null, now: number): string {
  if (!lastActive) return 'unknown'
  const days = Math.floor((now - lastActive) / 86400_000)
  return `${days}`
}

function CleanupSection(props: {
  cleanup: CleanupScan | null
  loading: boolean
  collapsed: Record<string, boolean>
  onToggle: (key: string, open: boolean) => void
  onOpen: () => void
}) {
  const { cleanup, loading, collapsed, onToggle, onOpen } = props
  // Cleanup section is closed by default
  const isOpen = collapsed['section:cleanup'] === false
  const now = Date.now()

  const handleChange = (open: boolean) => {
    onToggle('section:cleanup', open)
    if (open && !cleanup && !loading) {
      onOpen()
    }
  }

  if (!isOpen) {
    return (
      <Collapsible
        title={t('cg.section.cleanup')}
        open={false}
        onChange={handleChange}
      >
        <Stack gap="sm" />
      </Collapsible>
    )
  }

  if (loading) {
    return (
      <Collapsible
        title={t('cg.section.cleanup')}
        open={true}
        onChange={handleChange}
      >
        <Stack gap="sm">
          <EmptyState title={t('cg.empty.scanning')} icon="refresh" />
        </Stack>
      </Collapsible>
    )
  }

  if (cleanup?.error) {
    return (
      <Collapsible
        title={t('cg.section.cleanup')}
        open={true}
        onChange={handleChange}
      >
        <Stack gap="sm">
          <Callout tone="warning">{cleanup.error}</Callout>
        </Stack>
      </Collapsible>
    )
  }

  const rows = cleanup?.rows ?? []
  if (rows.length === 0) {
    return (
      <Collapsible
        title={t('cg.section.cleanup')}
        open={true}
        onChange={handleChange}
      >
        <Stack gap="sm">
          <EmptyState title={t('cg.empty.noWorkspaces')} icon="folder" />
        </Stack>
      </Collapsible>
    )
  }

  // Candidates first (keep === null), then kept with reason
  const candidates = rows.filter((r) => r.keep === null)
  const kept = rows.filter((r) => r.keep !== null)

  const items: Array<{ label: string; value: string }> = []

  for (const r of candidates) {
    const days = formatIdleDays(r.lastActive, now)
    const merge = r.merge ? t(`cg.cleanup.merge.${r.merge}`) : ''
    items.push({ label: r.name, value: t('cg.cleanup.idleDays', { d: days }) + (merge ? `, ${merge}` : '') })
  }

  for (const r of kept) {
    const reason = r.keep ? t(`cg.cleanup.keep.${r.keep}`) : 'unknown'
    items.push({ label: r.name, value: reason })
  }

  return (
    <Collapsible
      title={t('cg.section.cleanup')}
      open={true}
      onChange={handleChange}
    >
      <Stack gap="sm">
        {items.length > 0 && <KeyValue items={items} />}
        <Text muted>{t('cg.cleanup.note')}</Text>
      </Stack>
    </Collapsible>
  )
}

/** Build the default expanded set: all projects and worktrees. */
function defaultExpanded(tree: TreeModel): Set<string> {
  const expanded = new Set<string>()
  for (const project of tree.projects) {
    expanded.add(`project:${project.name}`)
    for (const wt of project.worktrees) {
      expanded.add(`wt:${wt.id}`)
    }
  }
  return expanded
}

/** Check if at least one agent is stuck. */
function hasStuckAgent(tree: TreeModel): boolean {
  return Object.values(tree.agents).some((a) => a.stuck !== null)
}

/** Check if at least one agent is waiting. */
function hasWaitingAgent(tree: TreeModel): boolean {
  return Object.values(tree.agents).some((a) => a.state === 'waiting')
}

export default function Panel() {
  const snapshot = read(snapshotAtom)
  const sectionCollapsed = read(sectionCollapsedAtom)
  const treeExpanded = read(treeExpandedAtom)
  const selected = read(selectedAtom)
  const cleanup = read(cleanupAtom)
  const cleanupLoading = read(cleanupLoadingAtom)
  const filter = read(filterAtom)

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
        <EmptyState title={t('cg.empty.noAgents')} icon="activity" />
      </Stack>
    )
  }

  const items = viewItems(snapshot.tree, filter)

  // Compute expanded: defaults plus any agent keys the person opened
  // On first render, initialize with defaults
  const computeExpanded = (): string[] => {
    const defaults = defaultExpanded(snapshot.tree)
    const result = new Set(defaults)
    // Add any agent keys from treeExpanded
    for (const key of treeExpanded) {
      result.add(key)
    }
    return [...result]
  }

  const handleToggle = (item: { key: string; expanded: boolean }) => {
    // Update in-memory expanded state for all keys
    const newExpanded = new Set(treeExpanded)
    if (item.expanded) {
      newExpanded.add(item.key)
    } else {
      newExpanded.delete(item.key)
    }
    set(treeExpandedAtom, newExpanded)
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
    // Only section keys go to storage
    const newCollapsed = { ...sectionCollapsed, [key]: !open }
    set(sectionCollapsedAtom, newCollapsed)
    void saveCollapsed(newCollapsed)
  }

  // Build KeyValue items for selected key
  const detailItems = selected ? details(selected, snapshot.tree, Date.now()) : []

  // Show "Open session" button for coordinator, agent, child agent or subagent (not chat, not project/worktree)
  const canOpen = ((): boolean => {
    if (!selected) return false
    // Not for projects or worktrees
    if (selected.startsWith('project:') || selected.startsWith('wt:')) return false
    // Find the agent
    const target = openTarget(selected, snapshot.tree)
    if (!target) return false
    const agent = snapshot.tree.agents[target]
    if (!agent) return false
    // Not for chat sessions (handle is orca_session_id:..., not term_...)
    if (!agent.handle || !agent.handle.startsWith('term_')) return false
    return true
  })()

  const handleOpenButton = () => {
    if (!selected) return
    const target = openTarget(selected, snapshot.tree)
    if (target) {
      void handleOpen(target)
    }
  }

  const handleTodaySelect = (agentId: string) => {
    set(selectedAtom, agentId)
  }

  const handleTodaySelectWorktree = (key: string) => {
    set(selectedAtom, key)
  }

  // Determine if the filter should be shown: only when at least one agent is stuck
  const showFilter = hasStuckAgent(snapshot.tree)
  // Reset filter to 'all' if no stuck agents
  const effectiveFilter = showFilter ? filter : 'all'
  if (!showFilter && filter !== 'all') {
    // Reset the filter atom when it disappears
    set(filterAtom, 'all')
  }
  // Build filter options: show Waiting only if an agent waits
  const filterOptions = showFilter
    ? hasWaitingAgent(snapshot.tree)
      ? FILTER_OPTIONS
      : FILTER_OPTIONS.filter((o) => o.value !== 'waiting')
    : []

  return (
    <Stack gap="md">
      {snapshot.today && (
        <TodaySection
          today={snapshot.today}
          collapsed={sectionCollapsed}
          onToggle={handleSectionToggle}
          onSelect={handleTodaySelect}
          onSelectWorktree={handleTodaySelectWorktree}
        />
      )}
      {showFilter && (
        <Select
          label={t('ab.filterLabel')}
          value={filterOptions.find((o) => FILTER_OF[o.value] === effectiveFilter)?.value ?? 'all'}
          options={filterOptions}
          onChange={(v: string) => set(filterAtom, FILTER_OF[v] ?? 'all')}
        />
      )}
      {items.length === 0 && showFilter && (
        <EmptyState title={effectiveFilter === 'stuck' ? t('ab.noneStuck') : t('ab.noneNeeds')} icon="activity" />
      )}
      <Tree
        label={t('cg.section.agents')}
        items={items}
        expanded={computeExpanded()}
        selected={selected ?? undefined}
        onToggle={handleToggle}
        onSelect={handleSelect}
        onAction={handleAction}
      />
      {detailItems.length > 0 && <KeyValue items={detailItems} />}
      {canOpen && <Button onPress={handleOpenButton}>{t('cg.action.openSession')}</Button>}
      {snapshot.direction && (
        <DirectionSection
          direction={snapshot.direction}
          collapsed={sectionCollapsed}
          onToggle={handleSectionToggle}
        />
      )}
      {snapshot.cost && (
        <CostSection
          cost={snapshot.cost}
          tokensToday={snapshot.tokensToday ?? { total: null, since: null }}
          collapsed={sectionCollapsed}
          onToggle={handleSectionToggle}
        />
      )}
      {snapshot.accounts && (
        <AccountSection
          accounts={snapshot.accounts}
          collapsed={sectionCollapsed}
          onToggle={handleSectionToggle}
        />
      )}
      <CleanupSection
        cleanup={cleanup}
        loading={cleanupLoading}
        collapsed={sectionCollapsed}
        onToggle={handleSectionToggle}
        onOpen={() => void loadCleanup()}
      />
    </Stack>
  )
}
