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
  Card,
  Tabs,
  Tab,
  type PanelContext,
} from 'orca'
import type { Tree as TreeModel, TreeAgent } from './types'
import type { Direction, PlanInfo } from './direction'
import type { CostView, CostItem } from './cost'
import type { Account } from './accounts'
import type { ForecastView, ForecastRow, WindowForecast } from './forecast'
import type { CleanupRow, CleanupKeep, CleanupMerge } from './cleanup'
import type { Digest, TodayEntry, CleanupRowSummary } from './today'
import { digestLine, todayKeys } from './today'
import { viewItems, openTarget, details, formatResetTime, type ViewFilter } from './view'
import { maskSecrets } from './console'
import { feedCards, formatTime, shortAge, taskRows, waitingCount } from './views'
import { t } from './i18n'

type Snapshot = {
  tree: TreeModel
  at: number | null
  error: string | null
  direction?: Direction
  cost?: CostView
  tokensToday?: { total: number | null; since: number | null }
  accounts?: { list: Account[]; forecast: ForecastView | null; error: string | null }
  today?: { digest: Digest; entries: TodayEntry[] } | null
}

type CleanupScan = { rows: CleanupRow[]; at: number | null; error: string | null }

const snapshotAtom = atom<Snapshot | null>(null)
// Section collapsed state: only section:* keys, persisted to storage
const sectionCollapsedAtom = atom<Record<string, boolean>>({})
// Tree expanded state: projects, worktrees, and agents; in panel memory only, never stored
const treeExpandedAtom = atom<Set<string>>(new Set())
// Track if tree was seeded with defaults
const treeSeededAtom = atom<boolean>(false)
// Track known keys to add new ones as expanded
const knownKeysAtom = atom<Set<string>>(new Set())
const selectedAtom = atom<string | null>(null)
const cleanupAtom = atom<CleanupScan | null>(null)
const cleanupLoadingAtom = atom<boolean>(false)
const filterAtom = atom<ViewFilter>('all')
const tabAtom = atom<string>('overview')
const openingCanvasAtom = atom<boolean>(false)
const canvasNoteAtom = atom<string | null>(null)
const FILTER_OPTIONS = [
  { value: 'all', label: t('ab.filterAll') },
  { value: 'waiting', label: t('ab.filterNeeds') },
  { value: 'stuck', label: t('ab.filterStuck') },
] as const
const FILTER_OF: Record<string, ViewFilter> = { all: 'all', waiting: 'waiting', stuck: 'stuck' }

async function loadSnapshot(opened = false): Promise<void> {
  try {
    const snap = (await plugin.request('graph.snapshot', { fresh: false, watching: true, ...(opened ? { opened } : {}) })) as Snapshot
    set(snapshotAtom, snap)
    // Reset the filter to 'all' when the chosen option is no longer available
    const currentFilter = read(filterAtom)
    if (currentFilter === 'waiting' && !hasWaitingAgent(snap.tree)) {
      set(filterAtom, 'all')
    } else if (currentFilter !== 'all' && !hasStuckAgent(snap.tree)) {
      set(filterAtom, 'all')
    }
    // Seed tree expanded state once with defaults, and add new projects/worktrees as they appear
    const defaults = defaultExpanded(snap.tree)
    const seeded = read(treeSeededAtom)
    if (!seeded) {
      // First load: seed with defaults
      set(treeExpandedAtom, defaults)
      set(knownKeysAtom, defaults)
      set(treeSeededAtom, true)
    } else {
      // Add any new projects or worktrees that appeared
      const known = read(knownKeysAtom)
      const current = read(treeExpandedAtom)
      const newKeys: string[] = []
      for (const key of defaults) {
        if (!known.has(key)) {
          newKeys.push(key)
        }
      }
      if (newKeys.length > 0) {
        const newExpanded = new Set(current)
        const newKnown = new Set(known)
        for (const key of newKeys) {
          newExpanded.add(key)
          newKnown.add(key)
        }
        set(treeExpandedAtom, newExpanded)
        set(knownKeysAtom, newKnown)
      }
    }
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
    // If cleanup section is open, load cleanup data
    if (stored['section:cleanup'] === false) {
      void loadCleanup()
    }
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

async function handleOpenCanvas(): Promise<void> {
  if (read(openingCanvasAtom)) return
  set(openingCanvasAtom, true)
  set(canvasNoteAtom, null)
  try {
    const r = (await plugin.request('graph.canvas.open', {})) as { ok: boolean; message?: string }
    if (!r.ok) set(canvasNoteAtom, r.message ?? t('cg.canvasOpen.notShown'))
  } catch {
    set(canvasNoteAtom, t('cg.canvasOpen.notShown'))
  } finally {
    set(openingCanvasAtom, false)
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
  void loadSnapshot(true)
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
  onSelectWorktree: (key: string, entry: TodayEntry) => void
}) {
  const { today, collapsed, onToggle, onSelect, onSelectWorktree } = props
  // Today section is open by default
  const isOpen = collapsed['section:today'] !== true
  const keys = todayKeys(today.entries)

  const handleEntryPress = (entry: TodayEntry) => {
    if (entry.agentId) {
      onSelect(entry.agentId)
    } else if (entry.worktreeKey) {
      onSelectWorktree(entry.worktreeKey, entry)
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
          <List label={t('cg.section.today')}>
            {today.entries.map((entry, i) => (
              <ListItem
                key={keys[i]}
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
          <Callout tone="warning" title={t('cg.callout.direction')}>{direction.error}</Callout>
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
          <Callout tone="warning" title={t('cg.callout.cost')}>{cost.error}</Callout>
        </Stack>
      </Collapsible>
    )
  }

  // Today row
  const todayItems: Array<{ label: string; value: string }> = []
  if (tokensToday.total !== null) {
    const value = cost.price
      ? t('cg.cost.tokensFormat', { n: formatTokens(tokensToday.total) })
      : formatTokens(tokensToday.total)
    todayItems.push({ label: t('cg.section.today'), value })
  }

  // All time rows: workspaces and tasks
  const allTimeItems: Array<{ label: string; value: string }> = []
  for (const ws of cost.workspaces.slice(0, 10)) {
    const money = cost.money[ws.id]
    const value = money ? `${formatTokens(ws.tokens)} (${money})` : formatTokens(ws.tokens)
    allTimeItems.push({ label: ws.label, value })
  }
  for (const task of cost.tasks.slice(0, 10)) {
    const money = cost.money[task.id]
    const value = money ? `${formatTokens(task.tokens)} (${money})` : formatTokens(task.tokens)
    allTimeItems.push({ label: task.label, value })
  }

  if (todayItems.length === 0 && allTimeItems.length === 0 && !cost.note) {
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

  // Today since time
  const todaySince = (() => {
    if (tokensToday.since !== null) {
      const d = new Date(tokensToday.since)
      const hh = String(d.getHours()).padStart(2, '0')
      const mm = String(d.getMinutes()).padStart(2, '0')
      return `${hh}:${mm}`
    }
    return '00:00'
  })()

  return (
    <Collapsible
      title={t('cg.section.cost')}
      open={isOpen}
      onChange={(open: boolean) => onToggle('section:cost', open)}
    >
      <Stack gap="sm">
        {todayItems.length > 0 && <Text muted>{t('cg.cost.todaySince', { time: todaySince })}</Text>}
        {todayItems.length > 0 && <KeyValue items={todayItems} />}
        {allTimeItems.length > 0 && <Text muted>{t('cg.cost.allTime')}</Text>}
        {allTimeItems.length > 0 && <KeyValue items={allTimeItems} />}
        {cost.note && <Text muted>{cost.note}</Text>}
      </Stack>
    </Collapsible>
  )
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
          <Callout tone="warning" title={t('cg.callout.account')}>{accounts.error}</Callout>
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
      const leftText = t('cg.account.left', { left })
      textLines.push(`${w.label}: ${leftText}${reset ? `, ${t('cg.account.resets', { time: reset })}` : ''}`)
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
  if (!lastActive) return t('ab.unknown')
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
          <Callout tone="warning" title={t('cg.callout.cleanup')}>{cleanup.error}</Callout>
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
    const reason = r.keep ? t(`cg.cleanup.keep.${r.keep}`) : t('ab.unknown')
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

function OpenCanvas() {
  const note = read(canvasNoteAtom)
  return (
    <Stack gap="sm">
      <Button disabled={read(openingCanvasAtom)} onPress={() => void handleOpenCanvas()}>{t('cg.action.openCanvas')}</Button>
      {note && <Text>{note}</Text>}
    </Stack>
  )
}

/** What the Canvas's Feed shows: who waits or looks stuck, the digest and today's list. */
function FeedTab(props: { tree: TreeModel; today: Snapshot['today'] }) {
  const { tree, today } = props
  const cards = feedCards(tree)
  const keys = todayKeys(today?.entries ?? [])
  return (
    <Stack gap="md">
      <Text muted>{t('cg.feed.waiting')}</Text>
      {cards.length === 0 && <Text>{t('cg.feed.none')}</Text>}
      {cards.map((c) => (
        <Card key={c.id} title={c.agent} description={[c.type, c.project, c.branch, c.at === null ? '' : formatTime(c.at)].filter(Boolean).join(', ')}>
          {c.title !== c.agent && <Text>{c.title}</Text>}
          {c.why && <Text muted>{c.why}</Text>}
        </Card>
      ))}
      {today && <Text>{digestLine(today.digest)}</Text>}
      {today && today.entries.length > 0 && (
        <List label={t('cg.section.today')}>
          {today.entries.map((e, i) => <ListItem key={keys[i]} title={e.title} description={`${formatTime(e.at)}, ${e.line}`} />)}
        </List>
      )}
    </Stack>
  )
}

/** What the Canvas's Tasks shows: one row per agent, who needs you first. */
function TasksTab(props: { tree: TreeModel }) {
  const now = Date.now()
  return (
    <Stack gap="md">
      {taskRows(props.tree).map((r) => (
        <Card key={r.id} title={r.task} description={[
          r.label,
          r.progress === null ? '' : t('cg.tasks.progress', { n: r.progress }),
          r.agent === r.task ? '' : r.agent,
          r.engine,
          r.branch,
          shortAge(r.since, now),
        ].filter(Boolean).join(', ')} />
      ))}
    </Stack>
  )
}

export default function Panel() {
  const snapshot = read(snapshotAtom)
  const sectionCollapsed = read(sectionCollapsedAtom)
  const treeExpanded = read(treeExpandedAtom)
  const selected = read(selectedAtom)
  const cleanup = read(cleanupAtom)
  const cleanupLoading = read(cleanupLoadingAtom)
  const filter = read(filterAtom)
  const tab = read(tabAtom)

  // Show error callout if there is one
  if (snapshot?.error) {
    return (
      <Stack gap="md">
        <OpenCanvas />
        <Callout tone="warning" title={t('cg.callout.snapshot')}>{snapshot.error}</Callout>
        <Text muted>{t('cg.canvasHint')}</Text>
      </Stack>
    )
  }

  // Show empty state if no projects
  if (!snapshot || snapshot.tree.projects.length === 0) {
    return (
      <Stack gap="md">
        <OpenCanvas />
        <EmptyState title={t('cg.empty.noAgents')} icon="activity" />
        <Text muted>{t('cg.canvasHint')}</Text>
      </Stack>
    )
  }

  // Determine if the filter should be shown: only when at least one agent is stuck
  const showFilter = hasStuckAgent(snapshot.tree)
  // Build filter options: show Waiting only if an agent waits
  const filterOptions = showFilter
    ? hasWaitingAgent(snapshot.tree)
      ? FILTER_OPTIONS
      : FILTER_OPTIONS.filter((o) => o.value !== 'waiting')
    : []
  // Derive the effective filter: fall back to 'all' when the chosen filter is not among the options
  const filterInOptions = filterOptions.some((o) => FILTER_OF[o.value] === filter)
  const effectiveFilter = showFilter && filterInOptions ? filter : 'all'

  const items = viewItems(snapshot.tree, effectiveFilter)

  const expanded = [...treeExpanded]

  const handleToggle = (item: { key: string; expanded: boolean }) => {
    // Update in-memory expanded state for all keys
    const currentExpanded = read(treeExpandedAtom)
    const newExpanded = new Set(currentExpanded)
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
  let detailItems: { label: string; value: string }[] = []
  if (selected) {
    // Check if this is a cleanup worktree key (from Today section): wt:<id> that is NOT a tree worktree
    const isCleanupKey = selected.startsWith('wt:') && !snapshot.tree.projects.some((p) => p.worktrees.some((w) => `wt:${w.id}` === selected))
    if (isCleanupKey) {
      // Cleanup row details: from the Today entry's row for this key, else from the scan
      const cleanupId = selected.slice('wt:'.length)
      const entryRow = snapshot.today?.entries.find((e) => e.worktreeKey === selected)?.row
      const scanRow = cleanup?.rows?.find((r) => (r.worktreeId ?? r.id) === cleanupId)
      if (entryRow) {
        detailItems = [
          { label: t('cg.cleanup.detail.workspace'), value: entryRow.name },
          { label: t('cg.cleanup.detail.idle'), value: entryRow.idleDays !== null ? t('cg.cleanup.detail.days', { n: entryRow.idleDays }) : t('ab.unknown') },
        ]
        if (entryRow.merge) {
          detailItems.push({ label: t('cg.cleanup.detail.merge'), value: t(`cg.cleanup.merge.${entryRow.merge}`) })
        }
        if (entryRow.outcome) {
          detailItems.push({ label: t('cg.cleanup.detail.outcome'), value: entryRow.outcome })
        }
      } else if (scanRow) {
        const now = Date.now()
        const days = scanRow.lastActive ? Math.floor((now - scanRow.lastActive) / 86400_000) : null
        detailItems = [
          { label: t('cg.cleanup.detail.workspace'), value: scanRow.name },
          { label: t('cg.cleanup.detail.idle'), value: days !== null ? t('cg.cleanup.detail.days', { n: days }) : t('ab.unknown') },
        ]
        if (scanRow.merge) {
          detailItems.push({ label: t('cg.cleanup.detail.merge'), value: t(`cg.cleanup.merge.${scanRow.merge}`) })
        }
        if (scanRow.outcome) {
          detailItems.push({ label: t('cg.cleanup.detail.outcome'), value: maskSecrets(scanRow.outcome) })
        }
      }
    } else {
      detailItems = details(selected, snapshot.tree, Date.now())
    }
  }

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

  const handleTodaySelectWorktree = (key: string, _entry: TodayEntry) => {
    set(selectedAtom, key)
  }

  const overview = (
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
        expanded={expanded}
        selected={selected ?? undefined}
        onToggle={handleToggle}
        onSelect={handleSelect}
        onAction={handleAction}
      />
      {detailItems.length > 0 && <KeyValue items={detailItems} />}
      {canOpen && <Button onPress={handleOpenButton}>{t('cg.action.openSession')}</Button>}
      {/* No planPath, no section; one set that cannot be read keeps its warning */}
      {snapshot.direction && snapshot.direction.error !== t('cg.direction.notSet') && (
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
      <Text muted>{t('cg.canvasHint')}</Text>
    </Stack>
  )

  const waits = waitingCount(feedCards(snapshot.tree))
  return (
    <Stack gap="md">
      <OpenCanvas />
      <Tabs label={t('cg.tabs.label')} value={tab} onChange={(v: string) => set(tabAtom, v)}>
        <Tab value="overview" label={t('cg.tabs.overview')}>{tab === 'overview' && overview}</Tab>
        <Tab value="feed" label={waits > 0 ? t('cg.tabs.feedCount', { n: waits }) : t('cg.tabs.feed')}>
          {tab === 'feed' && <FeedTab tree={snapshot.tree} today={snapshot.today} />}
        </Tab>
        <Tab value="tasks" label={t('cg.tabs.tasks')}>{tab === 'tasks' && <TasksTab tree={snapshot.tree} />}</Tab>
      </Tabs>
    </Stack>
  )
}
