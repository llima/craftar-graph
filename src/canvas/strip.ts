// The Canvas's second bar: limits, agents, what is active, tokens, Orca's statistics, in that order. A number with no
// data has no chip; a zero that was counted has one.

import type { CanvasSnapshot } from '../canvas-types'
import { formatTime } from '../views'
import { USAGE_DAYS } from '../usage-days'
import { BAR, METRIC } from './icons'
import { headerOf } from './model'
import { esc, short } from './render'

export type Chip = { group: 'limits' | 'agents' | 'active' | 'tokens' | 'orca'; icon: string; value: string; label: string; title: string }

const many = (n: number, one: string, more = `${one}s`): string => (n === 1 ? one : more)
const LIMITS = BAR['Accounts by computer'], AGENT = METRIC['agents started'], PLACE = BAR['Groups'], CLOCK = METRIC['time agents worked']

/** Hours with their thousands marked, minutes under one hour. */
function worked(ms: number): string {
  const h = ms / 3_600_000
  return h < 1 ? `${Math.round(ms / 60_000)} min` : `${Math.round(h).toLocaleString('en-US')} h`
}

function limitChips(s: CanvasSnapshot, read: string): Chip[] {
  const tight = headerOf(s).busiest
  if (!tight) return []
  const from = `From the account limits Orca gives, ${read}`
  const out: Chip[] = []
  const chip = (icon: string, value: string, label: string, title: string) => out.push({ group: 'limits', icon, value, label, title: `${title}. ${from}` })
  if (tight.resets) chip(CLOCK, tight.resets, 'until the reset', `${tight.label}, the tightest limit, resets in ${tight.resets}`)
  if (tight.runsOut) chip(CLOCK, tight.runsOut, 'runs out at this pace', `${tight.label}, the tightest limit, runs out ${tight.runsOut} at the pace of the last hour`)
  let shown = false // the tightest one is in the bar above
  for (const a of s.accounts.list) {
    for (const w of a.windows) {
      const label = `${a.label} \u00b7 ${w.label}`
      if (!shown && label === tight.label && w.used === tight.pct) { shown = true; continue }
      if (w.used > 0) chip(LIMITS, `${w.used}%`, label, `${label}: ${w.used}% used`)
    }
  }
  return out
}

function agentChips(s: CanvasSnapshot, read: string): Chip[] {
  const out: Chip[] = []
  const chip = (group: Chip['group'], icon: string, n: number, label: string, title: string) => out.push({ group, icon, value: String(n), label, title: `${title}. From Orca's workspace list, ${read}` })
  const agents = Object.values(s.tree.agents)
  const d = s.today?.digest
  if (d) {
    chip('agents', AGENT, d.workers.done, `finished since ${formatTime(d.since)}`, `Agents that finished since the plugin started at ${formatTime(d.since)}`)
    chip('agents', AGENT, d.stuck, 'stuck', 'Agents with no activity or going in circles')
  }
  if (s.at === null) return out
  const subs = agents.reduce((n, a) => n + a.subagents.filter((x) => x.state === 'working').length, 0)
  chip('agents', AGENT, subs, `${many(subs, 'subagent')} working`, 'Subagents at work now')
  // A live worktree is one with an agent, as the panel counts; a bot's home is not one
  const live = s.tree.projects.map((p) => p.worktrees.filter((w) => !w.idle && !w.bot).length).filter((n) => n > 0)
  const trees = live.reduce((a, b) => a + b, 0)
  chip('active', PLACE, live.length, `live ${many(live.length, 'project')}`, 'Projects with an agent')
  chip('active', PLACE, trees, `live ${many(trees, 'worktree')}`, 'Worktrees with an agent')
  chip('active', PLACE, agents.length, many(agents.length, 'agent'), 'Agents in the list, finished ones too')
  return out
}

function tokenChips(s: CanvasSnapshot, read: string): Chip[] {
  const out: Chip[] = []
  const { totalTokens, cost } = headerOf(s)
  const top = s.cost.workspaces.filter((w) => w.kind === 'workspace').reduce<CanvasSnapshot['cost']['workspaces'][number] | null>((a, b) => (a && a.tokens >= b.tokens ? a : b), null)
  if (top && top.tokens > 0) {
    const share = Math.round((100 * top.tokens) / totalTokens)
    out.push({ group: 'tokens', icon: METRIC['total tokens'], value: short(top.tokens), label: `${top.label}, ${share}%`, title: `The workspace with most tokens: ${top.label}, ${share}% of the ${short(totalTokens)} in the sessions this plugin reads (Tokens pane), ${read}` })
  }
  if (cost !== null) out.push({ group: 'tokens', icon: METRIC['est. cost'], value: cost, label: 'est. cost', title: `Those ${short(totalTokens)} tokens at your own price, ${read}` })
  return out
}

function orcaChips(s: CanvasSnapshot): Chip[] {
  const o = s.orca
  if (!o) return []
  const out: Chip[] = []
  const read = `read at ${formatTime(o.at)}`
  const chip = (name: string, value: string, label: string, title: string) => out.push({ group: 'orca', icon: METRIC[name], value, label, title: `${title}, ${read}` })
  const stats = 'From Orca\'s own statistics (orca-stats.json)'
  const usage = `${o.engines.join(', ')} in Orca's workspaces, last ${USAGE_DAYS} days. From Orca's own usage files`
  if (o.started !== null) chip('agents started', o.started.toLocaleString('en-US'), `${many(o.started, 'agent')} started`, stats)
  if (o.workedMs !== null) chip('time agents worked', worked(o.workedMs), 'agents worked', stats)
  if (o.prs !== null) chip('PRs created', o.prs.toLocaleString('en-US'), `${many(o.prs, 'PR')} created`, stats)
  if (o.tokens !== null) chip('total tokens', short(o.tokens), `total ${many(o.tokens, 'token')}`, `${usage}, cache included`)
  if (o.activeDays !== null) chip('active days', String(o.activeDays), `active ${many(o.activeDays, 'day')}`, usage)
  if (o.cacheShare !== null) chip('cache share', `${Math.round(o.cacheShare * 100)}%`, 'cache share', `Input that came from or went to the cache: ${usage}`)
  if (o.since !== null) chip('active days', new Date(o.since).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), 'tracking since', stats)
  return out
}

export function chipsOf(s: CanvasSnapshot): Chip[] {
  const read = s.at === null ? 'not read yet' : `read at ${formatTime(s.at)}`
  return [...limitChips(s, read), ...agentChips(s, read), ...tokenChips(s, read), ...orcaChips(s)]
}

export function stripHtml(chips: Chip[]): string {
  return `<div class="mstrip">${chips.map((c, i) =>
    `<div class="met${i > 0 && chips[i - 1].group !== c.group ? ' first' : ''}" data-group="${c.group}" title="${esc(c.title)}"><span class="mic">${c.icon}</span><b>${esc(c.value)}</b><span>${esc(c.label)}</span></div>`).join('')}</div>`
}
