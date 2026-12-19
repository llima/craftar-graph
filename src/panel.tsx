// Craftar Graph panel: a components panel with two tabs, Feed and Tasks.
// This file is ours (not ported from Swarm Graph).

import {
  atom,
  read,
  set,
  plugin,
  Badge,
  Box,
  Button,
  Callout,
  Collapsible,
  EmptyState,
  KeyValue,
  List,
  ListItem,
  Row,
  Stack,
  Tab,
  Tabs,
  Text,
  type PanelContext,
} from 'orca'
import type { Tree as TreeModel, TreeAgent } from './types'
import type { Digest, TodayEntry } from './today'
import { digestPairs, todayKeys } from './today'
import { canOpenSession, details } from './view'
import { maskSecrets } from './console'
import { stuckText } from './stuck'
import { feedCards, plainLine, shortAge, taskRows, waitingCount, type FeedCard, type Look, type TaskRow } from './views'
import { t } from './i18n'

type Snapshot = {
  tree: TreeModel
  at: number | null
  error: string | null
  today?: { digest: Digest; entries: TodayEntry[] } | null
}
type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

const snapshotAtom = atom<Snapshot | null>(null)
const tabAtom = atom<string>('feed')
/** The agent chosen in Tasks, by id. */
const selectedAtom = atom<string | null>(null)
/** The groups of Tasks the person opened or closed, in panel memory only. Finished starts closed. */
const groupsAtom = atom<Partial<Record<Look, boolean>>>({})
const openingCanvasAtom = atom<boolean>(false)
const canvasNoteAtom = atom<string | null>(null)

async function loadSnapshot(opened = false): Promise<void> {
  try {
    set(snapshotAtom, (await plugin.request('graph.snapshot', { fresh: false, watching: true, ...(opened ? { opened } : {}) })) as Snapshot)
  } catch (e) {
    set(snapshotAtom, { tree: { projects: [], agents: {} }, at: null, error: maskSecrets(e instanceof Error ? e.message : String(e)) })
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

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    plugin.on('graph.changed', () => {
      void loadSnapshot()
    })
  )
  void loadSnapshot(true)
}

/** Small, above the tabs. Where it cannot work, the worker's answer names Orca's + menu. */
function OpenCanvas() {
  const note = read(canvasNoteAtom)
  return (
    <Stack gap="xs">
      <Row justify="end">
        <Button size="sm" variant="ghost" disabled={read(openingCanvasAtom)} onPress={() => void handleOpenCanvas()}>{t('cg.action.openCanvas')}</Button>
      </Row>
      {note && <Text size="sm">{note}</Text>}
    </Stack>
  )
}

const TONE: Record<Look, Tone> = { needs: 'warning', working: 'accent', waits: 'neutral', done: 'success' }
const BADGE: Record<Look, string> = { needs: t('cg.row.needs'), working: t('cg.row.working'), waits: t('cg.row.waits'), done: t('cg.row.done') }

/**
 * The one row of both tabs. First line: the state, the name and, at the right, the age. Second line: what it does.
 * Only `wraps`, a question, may take more than one line.
 */
function LineRow(props: { badge: string; tone: Tone; name: string; aside: string; line: string; wraps?: string; current?: boolean; onPress?: () => void }) {
  const { badge, tone, name, aside, line, wraps, current, onPress } = props
  return (
    <ListItem {...(onPress ? { onPress, current: current === true } : {})}>
      <Box gap="xs" width="100%" minWidth={0}>
        <Box direction="row" gap="sm" align="center" minWidth={0}>
          <Box shrink={false}><Badge tone={tone}>{badge}</Badge></Box>
          <Box grow minWidth={0}><Text weight="semibold" truncate>{name}</Text></Box>
          {aside && <Box shrink={false}><Text muted size="sm">{aside}</Text></Box>}
        </Box>
        {wraps && <Text>{wraps}</Text>}
        {line && <Text muted size="sm" truncate>{line}</Text>}
      </Box>
    </ListItem>
  )
}

/** Whether the project's name tells anything: only when the list holds more than one. */
const manyProjects = (tree: TreeModel): boolean => new Set(Object.values(tree.agents).map((a) => a.project)).size > 1

/** What an agent does, in one line: its task, or the tool it runs when the task only repeats its name; a long wait for a permission is said first. */
function doing(agent: TreeAgent | undefined, withProject: boolean): string {
  if (!agent) return ''
  const task = plainLine(agent.description ?? '')
  const what = task && task !== plainLine(agent.title) ? task : plainLine([agent.tool, agent.toolInput].filter(Boolean).join(': '))
  const held = agent.state === 'waiting' && agent.stuck ? stuckText(agent.stuck) : ''
  return [withProject ? agent.project : null, held, what].filter(Boolean).join(' \u00b7 ')
}

/** The task of an agent that finished; none once it works again, since what it does now is not what it finished. */
const finishedTask = (agent: TreeAgent | undefined, withProject: boolean): string => (agent?.state === 'done' ? doing(agent, withProject) : withProject ? agent?.project ?? '' : '')

/** Who waits for the person, then who looks stuck, the digest, and what else happened today. */
function FeedTab(props: { tree: TreeModel; today: Snapshot['today'] }) {
  const { tree, today } = props
  const now = Date.now(), many = manyProjects(tree)
  const cards = feedCards(tree)
  const waiting = cards.filter((c) => c.type === 'waits for an answer'), stuck = cards.filter((c) => c.type !== 'waits for an answer')
  // Who waits or is stuck stands above already
  const entries = (today?.entries ?? []).filter((e) => e.kind !== 'waiting' && e.kind !== 'stuck')
  const keys = todayKeys(entries)
  const question = (c: FeedCard): string => {
    const text = tree.agents[c.id].asks ?? c.title
    return plainLine(text) === plainLine(c.agent) ? '' : plainLine(text)
  }
  return (
    <Stack gap="md">
      <Text muted size="sm">{waiting.length > 0 ? t('cg.feed.waiting', { n: waiting.length }) : t('cg.feed.none')}</Text>
      {waiting.length > 0 && (
        <List label={t('cg.feed.waitingList')}>
          {waiting.map((c) => (
            <LineRow key={c.id} badge={BADGE.needs} tone={TONE.needs} name={plainLine(c.agent)} aside={shortAge(c.at, now)} wraps={question(c)} line={doing(tree.agents[c.id], many)} />
          ))}
        </List>
      )}
      {stuck.length > 0 && (
        <List label={t('cg.feed.stuckList')}>
          {stuck.map((c) => (
            <LineRow key={c.id} badge={t('cg.state.stuck')} tone="danger" name={plainLine(c.agent)} aside={shortAge(c.at, now)} line={[many ? c.project : '', c.why].filter(Boolean).join(' \u00b7 ')} />
          ))}
        </List>
      )}
      {today && <KeyValue items={digestPairs(today.digest)} />}
      {entries.length > 0 && <Text muted size="sm">{t('cg.section.today')}</Text>}
      {entries.length > 0 && (
        <List label={t('cg.section.today')}>
          {entries.map((e, i) => (
            <LineRow
              key={keys[i]}
              badge={e.kind === 'limit' ? t('cg.row.limit') : BADGE.done}
              tone={e.kind === 'limit' ? 'warning' : TONE.done}
              name={plainLine(e.title)}
              aside={e.kind === 'limit' ? '' : shortAge(e.at, now)}
              line={e.kind === 'limit' ? e.line : finishedTask(e.agentId ? tree.agents[e.agentId] : undefined, many)}
            />
          ))}
        </List>
      )}
    </Stack>
  )
}

const GROUPS: Look[] = ['needs', 'working', 'waits', 'done']

/** Every agent under its state. A press chooses one: its details and Open session stand below its row. */
function TasksTab(props: { tree: TreeModel }) {
  const { tree } = props
  const now = Date.now(), many = manyProjects(tree)
  const selected = read(selectedAtom), open = read(groupsAtom)
  const rows = taskRows(tree)
  const list = (of: TaskRow[], label: string) => (
    <List label={label}>
      {of.map((r) => (
        <LineRow
          key={r.id}
          badge={BADGE[r.look]}
          tone={TONE[r.look]}
          name={plainLine(r.agent)}
          aside={[r.progress === null ? '' : `${r.progress}%`, shortAge(r.since, now)].filter(Boolean).join(' \u00b7 ')}
          line={doing(tree.agents[r.id], many)}
          current={r.id === selected}
          onPress={() => set(selectedAtom, r.id)}
        />
      ))}
    </List>
  )
  return (
    <Stack gap="sm">
      {GROUPS.map((look) => {
        const of = rows.filter((r) => r.look === look)
        if (of.length === 0) return null
        const label = t(`cg.tasks.${look}`)
        // The chosen row ends its list, so that what belongs to it stands right below it
        const at = of.findIndex((r) => r.id === selected)
        const cut = at < 0 ? of.length : at + 1
        return (
          <Collapsible key={look} title={t('cg.tasks.group', { label, n: of.length })} open={open[look] ?? look !== 'done'} onChange={(v: boolean) => set(groupsAtom, { ...read(groupsAtom), [look]: v })}>
            <Stack gap="sm">
              {list(of.slice(0, cut), label)}
              {at >= 0 && <KeyValue items={details(of[at].id, tree, now)} />}
              {at >= 0 && canOpenSession(of[at].id, tree) && <Button size="sm" onPress={() => void handleOpen(of[at].id)}>{t('cg.action.openSession')}</Button>}
              {cut < of.length && list(of.slice(cut), t('cg.tasks.more', { label }))}
            </Stack>
          </Collapsible>
        )
      })}
    </Stack>
  )
}

export default function Panel() {
  const snapshot = read(snapshotAtom)
  const tab = read(tabAtom)

  if (snapshot?.error) {
    return (
      <Stack gap="sm">
        <OpenCanvas />
        <Callout tone="warning" title={t('cg.callout.snapshot')}>{snapshot.error}</Callout>
      </Stack>
    )
  }
  if (!snapshot || snapshot.tree.projects.length === 0) {
    return (
      <Stack gap="sm">
        <OpenCanvas />
        <EmptyState title={t('cg.empty.noAgents')} icon="activity" />
      </Stack>
    )
  }

  const waits = waitingCount(feedCards(snapshot.tree))
  return (
    <Stack gap="sm">
      <OpenCanvas />
      <Tabs label={t('cg.tabs.label')} value={tab} onChange={(v: string) => set(tabAtom, v)}>
        <Tab value="feed" label={waits > 0 ? t('cg.tabs.feedCount', { n: waits }) : t('cg.tabs.feed')}>
          {tab === 'feed' && <FeedTab tree={snapshot.tree} today={snapshot.today} />}
        </Tab>
        <Tab value="tasks" label={t('cg.tabs.tasks')}>{tab === 'tasks' && <TasksTab tree={snapshot.tree} />}</Tab>
      </Tabs>
    </Stack>
  )
}
