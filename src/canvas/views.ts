// Craftar Graph Tasks and Feed views (spec 64 G21), from what is already read.

import type { Tree } from '../types'
import type { Digest, TodayEntry } from '../today'
import { formatTime, shortAge, waitingCount, type FeedCard, type TaskRow } from '../views'
import { icon } from './icons'
import { esc, short } from './render'
import { mark } from './marks'
import { t } from '../i18n'

export { feedCards, parseProgress, taskRows, waitingCount, type FeedCard, type TaskRow } from '../views'

/**
 * Renders the Tasks view as the mockup's table.
 */
export function tasksHtml(rows: TaskRow[], now: number): string {
  const thead = '<thead><tr><th>Task</th><th>Agent</th><th>State</th><th>Progress</th><th>Branch</th><th>Since</th></tr></thead>'
  const tbody = rows.map((r) => {
    const cls = r.look === 'needs' ? 'needs' : `s-${r.look}`
    // When progress is null, the bar is empty (no width style) and no number text
    const hasProgress = r.progress !== null
    const barHtml = hasProgress
      ? `<span class="bar2"><i style="width:${r.progress}%"></i></span><span class="muted">${r.progress}%</span>`
      : `<span class="bar2"></span>`
    return `<tr class="${cls}"><td>${esc(r.task)}</td><td class="ag">${icon(r.engine)}${esc(r.agent)}</td><td><span class="st">${mark(r.look)}${esc(r.label)}</span></td><td>${barHtml}</td><td class="muted">${esc(r.branch)}</td><td class="muted">${esc(shortAge(r.since, now))}</td></tr>`
  }).join('')
  return `<table class="tasks">${thead}<tbody>${tbody}</tbody></table>`
}

/**
 * Renders the Feed view as the mockup's layout.
 * digest may be null (then no Digest section).
 * entries are TodayEntry[] (newest first).
 * tree is optional for looking up agent engine by id.
 * Does NOT include: c-opt (option chips), "test run" card, "deferred" card.
 */
/** opens: given by the side panel only, true for a card whose agent has a terminal that a press opens (graph.open). */
export function feedHtml(cards: FeedCard[], digest: Digest | null, entries: TodayEntry[], tree?: Tree, opens?: (id: string) => boolean): string {
  const parts: string[] = []

  // Waiting for you section
  parts.push(`<div class="sec">Waiting for you <span class="n">${waitingCount(cards)}</span></div>`)
  for (const card of cards) {
    const typeClass = 'attn' // both card kinds need the person (the mockup's c-type attn)
    // Build the from chip: icon + agent name + "this computer"
    const fromChip = `<span class="c-from">${icon(card.engine)}<b>${esc(card.agent)}</b><span>this computer</span></span>`
    const whyHtml = card.why ? `<p class="c-note">${esc(card.why)}</p>` : ''
    const go = opens?.(card.id)
    const open = go ? ` go" data-open="${esc(card.id)}" role="button" tabindex="0" title="${esc(t('cg.feed.openTitle'))}` : ''
    // A chat's handle is its session's; a terminal agent with no handle yet gets no line at all
    const chat = tree?.agents[card.id]?.handle?.startsWith('orca_session_id:') === true
    const foot = go === undefined ? '' : go ? `<p class="c-go">${esc(t('cg.feed.openTerminal'))}</p>` : chat ? `<p class="c-go off">${esc(t('cg.feed.chatOnly'))}</p>` : ''
    parts.push(`<article class="card needs${open}">
<header class="c-top"><span class="c-type ${typeClass}">${mark(card.look)}${esc(card.type)}</span><span class="c-where" title="${esc(card.project)} \u00b7 ${esc(card.branch)}">${esc(card.project)} \u00b7 ${esc(card.branch)}</span>${fromChip}${card.at === null ? '' : `<time class="c-at">${formatTime(card.at)}</time>`}</header>
<h3 class="c-title">${esc(card.title)}</h3>${whyHtml}${foot}</article>`)
  }

  // Digest section (when given)
  if (digest) {
    const since = new Date(digest.since)
    const sinceStr = String(since.getHours()).padStart(2, '0') + ':' + String(since.getMinutes()).padStart(2, '0')

    // Build "Waiting for you" list: one <li> per card of type "waits for an answer"
    const waitingCards = cards.filter((c) => c.type === 'waits for an answer')
    const waitingList = waitingCards.length > 0
      ? waitingCards.map((c) => `<li>${esc(c.agent)}<span class="w attn">${esc(c.type)}</span></li>`).join('')
      : '<li class="muted">none</li>'

    // Build "Broken or stuck" list: one <li> per card of type "needs a look"
    const stuckCards = cards.filter((c) => c.type === 'needs a look')
    const stuckList = stuckCards.length > 0
      ? stuckCards.map((c) => `<li>${esc(c.agent)}<span class="w attn">${esc(c.type)}</span></li>`).join('')
      : '<li class="muted">none</li>'

    parts.push(`<div class="sec">Digest</div>`)
    parts.push(`<article class="card">
<header class="c-top"><span class="c-type">digest</span><span>since ${sinceStr}</span><time class="c-at">${formatTime(Date.now())}</time></header>
<div class="dg">
<div><h5>Workers</h5><ul><li>${digest.workers.working} working</li><li>${digest.workers.done} finished</li></ul></div>
<div><h5>Waiting for you</h5><ul>${waitingList}</ul></div>
<div><h5>Broken or stuck</h5><ul>${stuckList}</ul></div>
<div><h5>Tokens and limits</h5><ul>${digest.tokens.spent !== null ? `<li>${short(digest.tokens.spent)} today</li>` : ''}${digest.tightest ? `<li>tightest ${esc(digest.tightest.label)} ${digest.tightest.used}%</li>` : ''}</ul></div>
</div>
</article>`)
  }

  // Today section (entries, newest first)
  if (entries.length > 0) {
    parts.push(`<div class="sec">Today</div>`)
    parts.push(`<div class="card">`)
    // Sort newest first (entries should already be sorted, but ensure)
    const sorted = [...entries].sort((a, b) => b.at - a.at)
    for (const e of sorted) {
      // The entry's agent's engine while it is in the tree; else none, which draws the neutral mark
      let engine = ''
      if (tree && e.agentId && tree.agents[e.agentId]) {
        engine = tree.agents[e.agentId].agentType.toLowerCase()
      }
      parts.push(`<div class="entry"><time>${formatTime(e.at)}</time>${icon(engine)}<div><span class="who">${esc(e.title)}</span><span class="muted">${esc(e.line)}</span></div></div>`)
    }
    parts.push(`</div>`)
  }

  return parts.join('\n')
}
