// Craftar Graph Tasks and Feed views (spec 64 G21), from what is already read.

import type { Tree, TreeAgent } from '../types'
import type { Digest, TodayEntry } from '../today'
import { lookOf, type Look } from './model'
import { icon } from './icons'
import { esc, shortAge, short, LABEL } from './render'
import { mark } from './marks'
import { maskSecrets } from '../console'
import { stuckText } from '../stuck'

/**
 * Parses the progress from text: the LAST "progress N%" mark, the form Swarm Graph's Tasks view reads (the rule only: this code is written here, not copied).
 * Case insensitive, optional ** around the word, optional :, spaces, a number, optional space, %.
 * Never a bare N% without the word. Clamped to 100. Returns null when no match or no text.
 */
export function parseProgress(text: string | null | undefined): number | null {
  if (!text) return null
  // Pattern: optional **, the word progress, optional **, optional :, spaces, number, optional space, %
  const pattern = /\*{0,2}progress\*{0,2}:?\s*(\d+)\s*%/gi
  let last: number | null = null
  const matches = text.matchAll(pattern)
  for (const match of matches) {
    const n = parseInt(match[1], 10)
    last = Math.min(n, 100)
  }
  return last
}

export type TaskRow = {
  id: string
  task: string
  agent: string
  engine: string
  label: string
  progress: number | null
  branch: string
  look: Look
  since: number | null
}

/** Order for task row sorting: needs you first, then working, then waits, then done. */
const LOOK_ORDER: Record<Look, number> = { needs: 0, working: 1, waits: 2, done: 3 }

/**
 * Builds task rows for the Tasks view: one row per agent.
 * Order: needs you, then working, then waits for workers, then finished; stable inside each group (tree order).
 */
export function taskRows(tree: Tree): TaskRow[] {
  const rows: TaskRow[] = []
  const agents = Object.values(tree.agents)

  // Create rows with their tree order preserved
  const withOrder: { row: TaskRow; order: number }[] = []
  let order = 0
  for (const agent of agents) {
    const look = lookOf(agent)
    // Find the worktree for the branch
    let branch = ''
    for (const proj of tree.projects) {
      for (const wt of proj.worktrees) {
        if (wt.id === agent.worktreeId) {
          branch = wt.branch ?? wt.label
          break
        }
      }
      if (branch) break
    }
    withOrder.push({
      row: {
        id: agent.id,
        task: agent.description ?? agent.title,
        agent: agent.title,
        engine: agent.agentType.toLowerCase(),
        label: LABEL[look] || look,
        progress: parseProgress(agent.lastMessage),
        branch,
        look,
        since: agent.stateSince,
      },
      order: order++,
    })
  }

  // Sort: by look order, then by original tree order for stability
  withOrder.sort((a, b) => {
    const lookDiff = LOOK_ORDER[a.row.look] - LOOK_ORDER[b.row.look]
    if (lookDiff !== 0) return lookDiff
    return a.order - b.order
  })

  for (const { row } of withOrder) {
    rows.push(row)
  }

  return rows
}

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

export type FeedCard = {
  id: string
  type: 'waits for an answer' | 'needs a look'
  title: string
  project: string
  branch: string
  agent: string
  engine: string
  at: number | null
  why: string | null
  look: Look
}

/**
 * Builds feed cards for the Feed view: one per waiting agent (type "waits for an answer"),
 * then one per stuck agent (type "needs a look"). Nothing else.
 */
export function feedCards(tree: Tree): FeedCard[] {
  const cards: FeedCard[] = []

  // Waiting agents: state === 'waiting'
  for (const agent of Object.values(tree.agents)) {
    if (agent.state !== 'waiting') continue
    // Title: first non-empty line of masked lastMessage, else agent title
    let title = agent.title
    if (agent.lastMessage) {
      const lines = agent.lastMessage.split('\n').map((l) => l.trim()).filter((l) => l)
      if (lines.length > 0) {
        title = maskSecrets(lines[0])
      }
    }
    // Find project and branch
    let project = agent.project ?? ''
    let branch = ''
    for (const proj of tree.projects) {
      for (const wt of proj.worktrees) {
        if (wt.id === agent.worktreeId) {
          project = proj.name
          branch = wt.branch ?? wt.label
          break
        }
      }
      if (branch) break
    }
    cards.push({ id: agent.id, type: 'waits for an answer', title, project, branch, agent: agent.title, engine: agent.agentType.toLowerCase(), at: agent.stateSince ?? null, why: null, look: 'needs' })
  }

  // Stuck agents: stuck is set
  for (const agent of Object.values(tree.agents)) {
    if (!agent.stuck) continue
    // Skip if already added as waiting
    if (agent.state === 'waiting') continue
    // Title: first non-empty line of masked lastMessage, else agent title
    let title = agent.title
    if (agent.lastMessage) {
      const lines = agent.lastMessage.split('\n').map((l) => l.trim()).filter((l) => l)
      if (lines.length > 0) {
        title = maskSecrets(lines[0])
      }
    }
    // Find project and branch
    let project = agent.project ?? ''
    let branch = ''
    for (const proj of tree.projects) {
      for (const wt of proj.worktrees) {
        if (wt.id === agent.worktreeId) {
          project = proj.name
          branch = wt.branch ?? wt.label
          break
        }
      }
      if (branch) break
    }
    cards.push({ id: agent.id, type: 'needs a look', title, project, branch, agent: agent.title, engine: agent.agentType.toLowerCase(), at: agent.stateSince ?? null, why: stuckText(agent.stuck), look: lookOf(agent) })
  }

  return cards
}

function formatTime(ms: number): string {
  const d = new Date(ms)
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
}

/**
 * Renders the Feed view as the mockup's layout.
 * digest may be null (then no Digest section).
 * entries are TodayEntry[] (newest first).
 * tree is optional for looking up agent engine by id.
 * Does NOT include: c-opt (option chips), "test run" card, "deferred" card.
 */
export function feedHtml(cards: FeedCard[], digest: Digest | null, entries: TodayEntry[], tree?: Tree): string {
  const parts: string[] = []

  // Waiting for you section
  parts.push(`<div class="sec">Waiting for you <span class="n">${cards.filter((c) => c.type === 'waits for an answer').length}</span></div>`)
  for (const card of cards) {
    const typeClass = 'attn' // both card kinds need the person (the mockup's c-type attn)
    // Build the from chip: icon + agent name + "this computer"
    const fromChip = `<span class="c-from">${icon(card.engine)}<b>${esc(card.agent)}</b><span>this computer</span></span>`
    const whyHtml = card.why ? `<p class="c-note">${esc(card.why)}</p>` : ''
    parts.push(`<article class="card needs">
<header class="c-top"><span class="c-type ${typeClass}">${mark(card.look)}${esc(card.type)}</span><span class="c-where" title="${esc(card.project)} \u00b7 ${esc(card.branch)}">${esc(card.project)} \u00b7 ${esc(card.branch)}</span>${fromChip}${card.at === null ? '' : `<time class="c-at">${formatTime(card.at)}</time>`}</header>
<h3 class="c-title">${esc(card.title)}</h3>${whyHtml}
</article>`)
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
