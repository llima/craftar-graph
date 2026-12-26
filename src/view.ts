// Craftar Graph panel view: pure functions to transform the tree model into view items.
// This file is ours (not ported from Swarm Graph).

import type { Tree } from './types'
import { sourceLabel } from './model'
import { stuckText } from './stuck'
import { t } from './i18n'

/** Format a reset timestamp as a local time (HH:MM under a day, M/D otherwise). */
export function formatResetTime(resetsAt: number | null, now: number): string {
  if (!resetsAt) return ''
  const ms = resetsAt - now
  if (ms <= 0) return t('ab.now')
  const d = new Date(resetsAt)
  const h = Math.floor(ms / 3600_000)
  if (h < 24) {
    const hours = String(d.getHours()).padStart(2, '0')
    const mins = String(d.getMinutes()).padStart(2, '0')
    return `${hours}:${mins}`
  }
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/** Whether Open session can bring this agent forward: it has a terminal. A chat has none. */
export const canOpenSession = (id: string, tree: Tree): boolean => tree.agents[id]?.handle?.startsWith('term_') === true

/** What is known of one agent, as label and value. */
export function details(id: string, tree: Tree, now: number): { label: string; value: string }[] {
  const agent = tree.agents[id]
  if (!agent) return []

  const rows: { label: string; value: string }[] = []

  // Description: agent.description ?? agent.title (spec 7.2)
  const descriptionValue = agent.description ?? agent.title
  rows.push({ label: t('cg.detail.description'), value: descriptionValue })

  // Task: agent.title when different from description (spec 7.2)
  if (agent.description && agent.title !== agent.description) {
    rows.push({ label: t('cg.detail.task'), value: agent.title })
  }

  // State with time since
  if (agent.stateSince) {
    const mins = Math.floor((now - agent.stateSince) / 60000)
    rows.push({ label: t('cg.detail.state'), value: t('cg.state.since', { state: agent.state, m: mins }) })
  } else {
    rows.push({ label: t('cg.detail.state'), value: agent.state })
  }

  // Link: source label with run name and alsoClaimedBy
  let linkValue: string
  if (agent.role === 'coordinator' && !agent.parentId) {
    // Coordinator with no parent: count children
    const childCount = agent.children.length
    linkValue = t('cg.link.coordinates', { n: childCount })
  } else {
    linkValue = sourceLabel(agent.source)
    if (agent.run) {
      linkValue += ` (${agent.run})`
    }
    if (agent.alsoClaimedBy.length > 0) {
      linkValue += `, ${t('cg.link.alsoClaimedBy', { runs: agent.alsoClaimedBy.join(', ') })}`
    }
  }
  rows.push({ label: t('cg.detail.link'), value: linkValue })

  // Stuck
  if (agent.stuck) rows.push({ label: t('cg.detail.stuck'), value: stuckText(agent.stuck) })

  // Worktree
  rows.push({ label: t('cg.detail.worktree'), value: agent.worktreeLabel })

  // Tool
  if (agent.tool && agent.toolInput) {
    rows.push({ label: t('cg.detail.tool'), value: `${agent.tool}: ${agent.toolInput}` })
  } else if (agent.tool) {
    rows.push({ label: t('cg.detail.tool'), value: agent.tool })
  }

  // What its owner lets it do alone
  const a = agent.autonomy
  if (a) {
    rows.push({ label: t('cg.detail.autonomy'), value: t(a.ended ? 'cg.auto.endedValue' : 'cg.auto.mayValue', { what: a.may }) })
    if (a.asks) rows.push({ label: t('cg.auto.asks'), value: a.asks })
    rows.push({ label: t('cg.auto.until'), value: a.until })
  }

  return rows
}
