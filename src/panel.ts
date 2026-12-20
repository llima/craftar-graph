// Craftar Graph's side panel (ui: html): Orca builds a page around this module and only imports it, with `orca` already
// global, so the panel starts here. It asks the worker for its snapshot, draws it, and passes on the person's clicks.
// It reaches no network and stores nothing. This file is ours (not ported from Swarm Graph).

import { canvasErrorText } from './canvas/app-text'
import { keepPhase } from './canvas/marks'
import { PANEL_CSS } from './panel-styles'
import { isOpen, listHtml, shellHtml, worktreesHtml, type Choice, type PanelSnapshot, type PanelTab, type WorktreesState } from './panel-view'
import type { WtGroup } from './worktrees-types'
import { feedCards, lookOf, waitingCount, type Look } from './views'
import { t } from './i18n'

const style = document.createElement('style')
style.textContent = PANEL_CSS
document.head.appendChild(style)
document.body.innerHTML = shellHtml()

const $ = (id: string) => document.getElementById(id) as HTMLElement
const list = $('list'), say = $('say'), fault = $('fault'), openCanvas = $('openCanvas') as HTMLButtonElement, readAgain = $('readAgain') as HTMLButtonElement
const tabs = [...document.querySelectorAll<HTMLButtonElement>('[data-tab]')]

const choice: Choice = { tab: 'feed', selected: null, open: {} }
/** Where each tab was scrolled to. */
const scrolled: Record<PanelTab, number> = { feed: 0, tasks: 0, worktrees: 0 }
/** The Worktrees tab: read with git only when it opens or on Read again there, and kept in this page only. */
const wt: WorktreesState = { view: null, reading: false, error: null, sizes: null }
let snapshot: PanelSnapshot | null = null
let readError: string | null = null
let canvasNote: string | null = null
let drawn = ''
/** How many reads were asked for, and which one is drawn: an older one never takes its place. */
let asked = 0, shown = 0

/** A button of the list, by what it is for: the one drawn in the place of another answers to the same. */
function find(what: DOMStringMap): HTMLElement | null {
  for (const k of ['agent', 'group', 'open', 'wt', 'wgroup']) if (what[k]) return list.querySelector<HTMLElement>(`[data-${k}="${CSS.escape(what[k]!)}"]`)
  return null
}

function draw(): void {
  for (const [line, text] of [[fault, choice.tab === 'worktrees' ? wt.error : readError ?? canvasErrorText(snapshot?.error)], [say, canvasNote]] as const) {
    line.textContent = text ?? ''
    line.hidden = !text
  }
  const waits = snapshot ? waitingCount(feedCards(snapshot.tree)) : 0
  for (const b of tabs) {
    const on = b.dataset.tab === choice.tab
    b.classList.toggle('on', on)
    b.setAttribute('aria-pressed', String(on))
    if (b.dataset.tab !== 'feed') continue
    b.textContent = waits > 0 ? `${t('cg.tabs.feed')} ` : t('cg.tabs.feed')
    if (waits > 0) b.appendChild(document.createElement('i')).textContent = String(waits)
  }
  const onWorktrees = choice.tab === 'worktrees'
  if (!snapshot && !onWorktrees) return
  const html = onWorktrees ? worktreesHtml(wt, choice, Date.now()) : listHtml(snapshot!, choice, Date.now())
  if (html === drawn) return
  const at = document.activeElement as HTMLElement | null
  const focused = at && list.contains(at) ? { ...at.dataset } : null, top = list.scrollTop
  list.innerHTML = drawn = html
  list.scrollTop = top
  if (focused) {
    const moved = snapshot?.tree.agents[focused.agent ?? focused.open ?? '']
    // A row in a group that is closed; a Feed card that went has no place left, and the focus stays where the page leaves it
    const to = find(focused) ?? (moved ? find({ group: lookOf(moved) }) : null)
    to?.focus({ preventScroll: true })
  }
  keepPhase()
}

async function load(how: { fresh?: boolean; opened?: boolean } = {}): Promise<void> {
  const mine = ++asked
  try {
    const answer = (await orca.plugin.request('graph.snapshot', { fresh: how.fresh === true, watching: true, ...(how.opened ? { opened: true } : {}) })) as PanelSnapshot
    if (mine < shown) return
    shown = mine
    snapshot = answer
    readError = null
  } catch (e) {
    if (mine < shown) return
    readError = canvasErrorText(e)
  }
  draw()
}

/** Runs `work` with its button off, so that a second press starts nothing, and gives the button its focus back. */
async function once(button: HTMLButtonElement, work: () => Promise<void>): Promise<void> {
  if (button.disabled) return
  const held = document.activeElement === button
  button.disabled = true
  try { await work() } finally {
    button.disabled = false
    // Only with the page still in focus: the person may be typing in the Canvas or a terminal by now.
    if (held && document.hasFocus() && (!document.activeElement || document.activeElement === document.body)) button.focus()
  }
}

openCanvas.onclick = () => void once(openCanvas, async () => {
  canvasNote = null
  draw()
  try {
    const r = (await orca.plugin.request('graph.canvas.open', {})) as { ok: boolean; message?: string }
    if (!r.ok) canvasNote = r.message ?? t('cg.canvasOpen.notShown')
  } catch {
    canvasNote = t('cg.canvasOpen.notShown')
  }
  draw()
})
/** Reads the worktrees anew; an answer that comes after the person left the tab is not drawn. */
async function readWorktrees(): Promise<void> {
  if (wt.reading) return
  wt.reading = true
  wt.error = null
  draw()
  try {
    const answer = (await orca.plugin.request('graph.worktrees', {})) as WorktreesState['view'] | { error: string }
    if (choice.tab === 'worktrees') {
      if (answer && 'error' in answer) wt.error = answer.error
      else {
        wt.view = answer
        wt.sizes = null
      }
    }
  } catch (e) {
    if (choice.tab === 'worktrees') wt.error = canvasErrorText(e)
  } finally {
    wt.reading = false
  }
  draw()
  const read = wt.view?.read
  if (typeof read === 'number' && wt.sizes === null) void readSizes(read)
}

/** The rows' sizes, asked once the rows show; an answer for an older read than the one shown is dropped. */
async function readSizes(read: number): Promise<void> {
  try {
    const answer = (await orca.plugin.request('graph.worktrees.sizes', { read })) as { read?: number; sizes?: WorktreesState['sizes'] }
    if (wt.view?.read !== read) return
    if (answer?.read !== read || !answer.sizes) {
      // The worker no longer holds this read (it restarted): the rows stand without sizes
      wt.sizes = undefined
      draw()
      return
    }
    wt.sizes = answer.sizes
    draw()
  } catch {
    // The sizes are extra: the rows stand without them, and no longer say sizing
    if (wt.view?.read === read) {
      wt.sizes = undefined
      draw()
    }
  }
}

readAgain.onclick = () => void once(readAgain, () => (choice.tab === 'worktrees' ? readWorktrees() : load({ fresh: true })))

for (const b of tabs) b.onclick = () => {
  scrolled[choice.tab] = list.scrollTop
  choice.tab = b.dataset.tab as PanelTab
  draw()
  list.scrollTop = scrolled[choice.tab]
  if (choice.tab === 'worktrees') void readWorktrees()
}

/** The agents whose terminal switch is on its way: a second press waits for the first one's answer. */
const opening = new Set<string>()
/** Open session and a Feed card: the worker's terminal switch. A refusal is said under the header, and the list read again. */
async function openSession(id: string): Promise<void> {
  if (opening.has(id)) return
  opening.add(id)
  let r: { ok?: boolean; message?: string } | null
  try {
    r = (await orca.plugin.request('graph.open', { id })) as { ok?: boolean; message?: string } | null
  } catch {
    // The request itself failed: the switch may or may not have run
    r = { ok: false, message: t('cg.feed.notOpened') }
  } finally {
    opening.delete(id)
  }
  if (r?.ok) {
    if (canvasNote !== null) {
      canvasNote = null
      draw()
    }
    return
  }
  canvasNote = r?.message === t('cg.worker.agentNotFound') ? t('cg.feed.gone') : r?.message || t('cg.feed.notOpened')
  draw()
  void load({ fresh: true })
}

// Enter and Space on a Feed card; a button (Open session) already answers them with a click
list.addEventListener('keydown', (e) => {
  const k = e as KeyboardEvent
  if (!/^(?:Enter| )$/.test(k.key)) return
  const at = (k.target as HTMLElement).closest<HTMLElement>('article[data-open]')
  if (!at?.dataset.open) return
  k.preventDefault()
  // A held key repeats: only its first press opens
  if (k.repeat) return
  void openSession(at.dataset.open)
})

list.addEventListener('click', (e) => {
  const at = (e.target as HTMLElement).closest<HTMLElement>('[data-agent], [data-group], [data-open], [data-wt], [data-wgroup]')
  if (!at) return
  const { agent, group, open, wt: row, wgroup } = at.dataset
  if (row !== undefined) choice.worktree = choice.worktree === row ? null : row
  if (wgroup) choice.wtOpen = { ...choice.wtOpen, [wgroup]: !(choice.wtOpen?.[wgroup as WtGroup] ?? true) }
  if (open) {
    // The click that ends a text selection in a card is not a press on it (Open session is a button, never selected)
    const card = (e.target as HTMLElement).closest<HTMLElement>('article[data-open]')
    if (card && document.getSelection?.()?.isCollapsed === false) return
    return void openSession(open)
  }
  if (agent) choice.selected = agent
  if (group) choice.open[group as Look] = !isOpen(group as Look, choice.open)
  draw()
})

orca.plugin.on('graph.changed', () => void load())
void load({ opened: true })
