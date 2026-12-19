// The Canvas's second bar: five of Orca's own statistics. A number with no data has no chip; a zero that was counted
// has one.

import type { CanvasSnapshot } from '../canvas-types'
import { formatTime } from '../views'
import { USAGE_DAYS } from '../usage-days'
import { METRIC } from './icons'
import { esc, short } from './render'

export type Chip = { icon: string; value: string; label: string; title: string }

const many = (n: number, one: string): string => (n === 1 ? one : `${one}s`)

/** Hours with their thousands marked, minutes under one hour. */
function worked(ms: number): string {
  const h = ms / 3_600_000
  return h < 1 ? `${Math.round(ms / 60_000)} min` : `${Math.round(h).toLocaleString('en-US')} h`
}

export function chipsOf(s: CanvasSnapshot): Chip[] {
  const o = s.orca
  if (!o) return []
  const out: Chip[] = []
  const read = `read at ${formatTime(o.at)}`
  const chip = (name: string, value: string, label: string, title: string) => out.push({ icon: METRIC[name], value, label, title: `${title}, ${read}` })
  const since = o.since === null ? '' : `Counted since ${new Date(o.since).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}. `
  const stats = `${since}From Orca's own statistics (orca-stats.json)`
  const usage = `${o.engines.join(', ')} in Orca's workspaces, last ${USAGE_DAYS} days. From Orca's own usage files`
  if (o.started !== null) chip('agents started', o.started.toLocaleString('en-US'), `${many(o.started, 'agent')} started`, stats)
  if (o.workedMs !== null) chip('time agents worked', worked(o.workedMs), 'worked', `Time agents worked. ${stats}`)
  if (o.prs !== null) chip('PRs created', o.prs.toLocaleString('en-US'), `${many(o.prs, 'PR')} created`, stats)
  if (o.tokens !== null) chip('total tokens', short(o.tokens), `total ${many(o.tokens, 'token')}`, `${usage}, cache included`)
  if (o.activeDays !== null) chip('active days', String(o.activeDays), `active ${many(o.activeDays, 'day')}`, usage)
  return out
}

/** The bar, or nothing at all when no number is known. */
export function stripHtml(chips: Chip[]): string {
  if (chips.length === 0) return ''
  return `<div class="mstrip">${chips.map((c) =>
    `<div class="met" title="${esc(c.title)}"><span class="mic">${c.icon}</span><b>${esc(c.value)}</b><span>${esc(c.label)}</span></div>`).join('')}</div>`
}
