// Craftar Graph's side panel (ui: html): Orca builds a page around this module and only imports it, with `orca` already
// global, so the panel starts here. It asks the worker for its snapshot, draws it, and passes on the person's clicks.
// It reaches no network and stores nothing. This file is ours (not ported from Swarm Graph).

import { canvasErrorText } from './canvas/app-text'
import { keepPhase } from './canvas/marks'
import { PANEL_CSS } from './panel-styles'
import { isOpen, listHtml, shellHtml, type Choice, type PanelSnapshot, type PanelTab } from './panel-view'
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
const scrolled: Record<PanelTab, number> = { feed: 0, tasks: 0 }
let snapshot: PanelSnapshot | null = null
let readError: string | null = null
let canvasNote: string | null = null
let drawn = ''
/** How many reads were asked for, and which one is drawn: an older one never takes its place. */
let asked = 0, shown = 0

/** A button of the list, by what it is for: the one drawn in the place of another answers to the same. */
function find(what: DOMStringMap): HTMLElement | null {
  for (const k of ['agent', 'group', 'open']) if (what[k]) return list.querySelector<HTMLElement>(`[data-${k}="${CSS.escape(what[k]!)}"]`)
  return null
}

function draw(): void {
  for (const [line, text] of [[fault, readError ?? canvasErrorText(snapshot?.error)], [say, canvasNote]] as const) {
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
  if (!snapshot) return
  const html = listHtml(snapshot, choice, Date.now())
  if (html === drawn) return
  const at = document.activeElement as HTMLElement | null
  const focused = at && list.contains(at) ? { ...at.dataset } : null, top = list.scrollTop
  list.innerHTML = drawn = html
  list.scrollTop = top
  if (focused) {
    const moved = snapshot.tree.agents[focused.agent ?? focused.open ?? '']
    const to = find(focused) ?? (moved ? find({ group: lookOf(moved) }) : null) // a row in a group that is closed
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
readAgain.onclick = () => void once(readAgain, () => load({ fresh: true }))

for (const b of tabs) b.onclick = () => {
  scrolled[choice.tab] = list.scrollTop
  choice.tab = b.dataset.tab as PanelTab
  draw()
  list.scrollTop = scrolled[choice.tab]
}

list.addEventListener('click', (e) => {
  const at = (e.target as HTMLElement).closest<HTMLElement>('[data-agent], [data-group], [data-open]')
  if (!at) return
  const { agent, group, open } = at.dataset
  if (open) return void orca.plugin.request('graph.open', { id: open }).catch(() => {})
  if (agent) choice.selected = agent
  if (group) choice.open[group as Look] = !isOpen(group as Look, choice.open)
  draw()
})

orca.plugin.on('graph.changed', () => void load())
void load({ opened: true })
