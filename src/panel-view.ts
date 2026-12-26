// Craftar Graph's side panel: what it draws, as markup. The Feed is the Canvas's own (canvas/views.ts); the header and
// Tasks are here. Every text value goes through esc(). This file is ours (not ported from Swarm Graph).

import type { Tree, TreeAgent } from './types'
import type { Digest, TodayEntry } from './today'
import { esc } from './canvas/render'
import { BAR, icon } from './canvas/icons'
import { pillHtml, tinted } from './canvas/autonomy-view'
import { mark } from './canvas/marks'
import { feedHtml } from './canvas/views'
import { canOpenSession, details } from './view'
import { stuckText } from './stuck'
import { feedCards, plainLine, shortAge, taskRows, type Look, type TaskRow } from './views'
import { t } from './i18n'
import { WT_GROUPS, formatBytes, groupSize, type WorktreesView, type WtGroup, type WtSize } from './worktrees-types'

export type PanelSnapshot = {
  tree: Tree
  at: number | null
  error: string | null
  today?: { digest: Digest; entries: TodayEntry[] } | null
}
export type PanelTab = 'feed' | 'tasks' | 'worktrees'
/** What the person chose, in the page's memory only. */
export type Choice = { tab: PanelTab; selected: string | null; open: Partial<Record<Look, boolean>>; worktree?: string | null; wtOpen?: Partial<Record<WtGroup, boolean>> }

/** One node above, joined to two below. The manifest's icon for the side bar is the same path. */
export const GRAPH_PATH = 'M9 3h6v6H9zM3 15h6v6H3zM15 15h6v6h-6zM12 9v3M6 15v-3h12v3'
const GRAPH = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${GRAPH_PATH}"/></svg>`
/** assets/icon.svg, inline: the page loads no file. */
const LOGO = '<svg class="logo" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="10" fill="#0A0E13"/><path d="M30 24h4v6h16v10h-4v-6H18v6h-4V30h16z" fill="#8A98A8"/><rect x="22" y="6" width="20" height="20" rx="3" fill="#E7ECF1"/><rect x="6" y="38" width="20" height="20" rx="3" fill="#E9915A"/><rect x="38" y="38" width="20" height="20" rx="3" fill="#7FB4D6"/></svg>'

const iconButton = (id: string, title: string, drawing: string): string =>
  `<button class="icon-btn" type="button" id="${id}" title="${esc(title)}" aria-label="${esc(title)}">${drawing}</button>`

/** The page around the list: it is built once, so the header and the tabs stay while the list is drawn again. */
export function shellHtml(): string {
  const tab = (id: PanelTab, label: string) => `<button class="vtab" type="button" data-tab="${id}" aria-pressed="false">${esc(label)}</button>`
  return `<main class="shell">
<header>${LOGO}<h1 title="${esc(t('cg.panel.name'))}">${esc(t('cg.panel.name'))}</h1>${iconButton('openCanvas', t('cg.action.openCanvas'), GRAPH)}${iconButton('readAgain', t('cg.action.readAgain'), BAR['Read again'])}</header>
<div class="say bad" id="fault" role="status" hidden></div>
<div class="say" id="say" role="status" hidden></div>
<nav class="tabs" aria-label="${esc(t('cg.tabs.label'))}"><div class="vtabs">${tab('feed', t('cg.tabs.feed'))}${tab('tasks', t('cg.tabs.tasks'))}${tab('worktrees', t('cg.tabs.worktrees'))}</div></nav>
<div class="list" id="list"></div>
</main>`
}

/** What an agent does, in one line: why it is held, how far it is, and its task, or the tool it runs when the task only repeats its name. */
function doing(agent: TreeAgent, row: TaskRow, withProject: boolean): string {
  const task = plainLine(agent.description ?? '')
  const what = task && task !== plainLine(agent.title) ? task : plainLine([agent.tool, agent.toolInput].filter(Boolean).join(': '))
  return [withProject ? agent.project : '', agent.stuck ? stuckText(agent.stuck) : '', row.progress === null ? '' : `${row.progress}%`, what].filter(Boolean).join(' \u00b7 ')
}

const GROUPS: Look[] = ['needs', 'working', 'waits', 'done']
/** Whether a group of Tasks is open: each is until it is closed, but for Finished. */
export const isOpen = (look: Look, open: Choice['open']): boolean => open[look] ?? look !== 'done'

/** Tasks: one card for each state, its agents as Today's entries. What belongs to the chosen one stands below its row. */
export function tasksListHtml(tree: Tree, choice: Choice, now: number): string {
  const rows = taskRows(tree)
  const many = new Set(Object.values(tree.agents).map((a) => a.project)).size > 1
  return GROUPS.map((look) => {
    const of = rows.filter((r) => r.look === look)
    if (of.length === 0) return ''
    const open = isOpen(look, choice.open)
    const head = `<button class="sec" type="button" data-group="${look}" aria-expanded="${open}">${mark(look)}${esc(t(`cg.tasks.${look}`))} <span class="${look === 'needs' ? 'n' : ''}">${of.length}</span></button>`
    if (!open) return head
    return `${head}<div class="card">${of.map((r) => {
      const agent = tree.agents[r.id], chosen = r.id === choice.selected, line = doing(agent, r, many), name = plainLine(r.agent)
      const row = `<button class="entry${tinted(agent.autonomy, look) ? ' autonomous' : ''}" type="button" data-agent="${esc(r.id)}" aria-pressed="${chosen}"><time>${esc(shortAge(r.since, now))}</time>${icon(r.engine)}<span class="txt"><span class="who" title="${esc(name)}">${esc(name)}</span>${agent.autonomy ? pillHtml(agent.autonomy) : ''}${line ? `<span class="muted${agent.stuck ? ' held' : ''}">${esc(line)}</span>` : ''}</span></button>`
      return chosen ? row + moreHtml(r.id, tree, now) : row
    }).join('')}</div>`
  }).join('')
}

/** What is known of the chosen agent, and Open session when it has a terminal. */
function moreHtml(id: string, tree: Tree, now: number): string {
  const rows = details(id, tree, now).map((d) => `<dt>${esc(d.label)}</dt><dd>${esc(d.value)}</dd>`).join('')
  return `<div class="more"><dl>${rows}</dl>${canOpenSession(id, tree) ? `<button class="open" type="button" data-open="${esc(id)}">${esc(t('cg.action.openSession'))}</button>` : ''}</div>`
}

/** What stands below the tabs. */
export function listHtml(s: PanelSnapshot, choice: Choice, now: number): string {
  if (Object.keys(s.tree.agents).length === 0) return s.error ? '' : `<p class="none">${esc(t('cg.empty.noAgents'))}</p>`
  return choice.tab === 'feed' ? feedHtml(feedCards(s.tree), s.today?.digest ?? null, s.today?.entries ?? [], s.tree, (id) => canOpenSession(id, s.tree)) : tasksListHtml(s.tree, choice, now)
}

/** The Worktrees tab's state in the page: its last answer, whether a read runs, and why one failed. */
export type WorktreesState = { view: WorktreesView | null; reading: boolean; error: string | null; /** Each row's size by its key, once the worker has summed them; null while it sums; undefined when none could be. */ sizes?: Record<string, WtSize> | null }

/** A row's size, with what it counts: node_modules (what removing frees), and what it leaves out. */
function sizeLine(s: WtSize | null): string {
  if (!s) return t('cg.wt.sizing')
  const n = s.cut ? t('cg.wt.size.atLeast', { size: formatBytes(s.bytes) }) : formatBytes(s.bytes)
  return [n, ...(s.gone ? [t('cg.wt.size.gone')] : []), ...(s.nodeModules ? [t('cg.wt.size.nodeModules')] : []), ...(s.skipped ? [t('cg.wt.size.skipped')] : [])].join(', ')
}

/** Worktrees: one card for each group, most urgent first; a press on a row shows its git facts and removes nothing. */
export function worktreesHtml(w: WorktreesState, choice: Choice, now: number): string {
  if (!w.view) return w.reading ? `<p class="none">${esc(t('cg.wt.reading'))}</p>` : ''
  const v = w.view
  const head = [...v.problems.map((p) => `<p class="wnote">${esc(p)}</p>`), v.more > 0 ? `<p class="wnote">${esc(t('cg.wt.more', { n: v.more }))}</p>` : ''].join('')
  if (v.rows.length === 0) return `${head}<p class="none">${esc(t('cg.wt.none'))}</p>`
  return head + WT_GROUPS.map((g) => {
    const of = v.rows.filter((r) => r.group === g)
    if (of.length === 0) return ''
    const open = choice.wtOpen?.[g] ?? true
    const sized = v.read === undefined || w.sizes === undefined ? null : groupSize(of.map((r) => w.sizes?.[r.id] ?? null)) ?? t('cg.wt.sizing')
    const sec = `<button class="sec" type="button" data-wgroup="${g}" aria-expanded="${open}">${esc(t(`cg.wt.${g}`))} <span class="${g === 'risk' ? 'n' : ''}">${of.length}</span>${sized === null ? '' : `<span class="wsize">\u00b7 ${esc(sized)}</span>`}</button>`
    if (!open) return sec
    const note = g === 'ready' ? `<p class="wnote">${esc(t('cg.wt.stale'))}</p>` : ''
    return `${sec}${note}<div class="card">${of.map((r) => {
      const chosen = r.id === choice.worktree
      const row = `<button class="entry wt" type="button" data-wt="${esc(r.id)}" aria-pressed="${chosen}"><time>${esc(shortAge(r.since, now))}</time><span class="sicon wdot ${g}" aria-hidden="true"></span><span class="txt"><span class="who" title="${esc(r.fullPath)}">${esc(r.branch)}${r.inOrca ? '' : ` <span class="tag">${esc(t('cg.wt.notInOrca'))}</span>`}</span><span class="muted why${g === 'risk' ? ' held' : ''}">${esc(r.reason)}</span><span class="muted path">${esc(r.repo)} \u00b7 ${esc(r.path)}</span></span></button>`
      const facts = v.read === undefined || w.sizes === undefined ? r.facts : [...r.facts, { label: t('cg.wt.f.size'), value: sizeLine(w.sizes?.[r.id] ?? null) }]
      return chosen ? `${row}<div class="more"><dl>${facts.map((f) => `<dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd>`).join('')}</dl></div>` : row
    }).join('')}</div>`
  }).join('')
}
