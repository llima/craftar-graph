// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// What the Canvas's left dock shows, read only: Accounts, Groups and Tokens (spec 64 §7.4, §8), from
// what the worker already read. Strings of HTML: every text passes esc().

import type { CanvasSnapshot } from '../canvas-types'
import type { CostItem } from '../cost'
import { formatResetTime } from '../view'
import { t } from '../i18n'
import { BOTS_ICON, icon } from './icons'
import { mark } from './marks'
import { runsOutOf, type layoutCanvas, type Region, type Unframed } from './model'
import { esc, projIcon, short } from './render'

export const none = (text: string): string => `<p class="dk-none">${esc(text)}</p>`
const heading = (text: string): string => `<h3 class="dk-h">${esc(text)}</h3>`

export function accountsHtml(a: CanvasSnapshot['accounts'], now: number): string {
  const error = a.error ? none(a.error) : ''
  if (a.list.length === 0) return error || none(t('cg.empty.noAccounts'))
  return error + heading('This computer') + a.list.map((acc) => {
    const windows = acc.windows.map((w) => {
      const out = runsOutOf(a.forecast, acc.key, w.label)
      const reset = formatResetTime(w.resetsAt, now)
      const known = [out ? `runs out ${out}` : '', reset ? `resets ${reset}` : ''].filter(Boolean).join(', ')
      return `<div class="dk-w"><span>${esc(w.label)}</span><span class="bar2"><i style="width:${Number(w.used)}%"></i></span><b>${Number(w.used)}%</b>${known ? `<small>${esc(known)}</small>` : ''}</div>`
    }).join('')
    const state = acc.active ? t('cg.account.active') : t('cg.account.inactive')
    const note = acc.note ? `<small class="muted">${esc(acc.note)}</small>` : ''
    return `<section class="dk-s"><div class="dk-a">${icon(acc.provider.toLowerCase())}<b>${esc(acc.label)}</b><span class="muted">${esc(state)}</span></div>${windows}${note}</section>`
  }).join('')
}

function clock(at: number): string {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function tokensHtml(cost: CanvasSnapshot['cost'], today: CanvasSnapshot['tokensToday']): string {
  const todayRow = today.total === null
    ? ''
    : `<div class="dk-r"><span>Today${today.since === null ? '' : `, since ${clock(today.since)}`}</span><b>${short(today.total)}</b></div>`
  const note = cost.note ? none(cost.note) : ''
  if (cost.error) return todayRow + none(cost.error) + note

  const group = (title: string, items: CostItem[]): string => items.length === 0 ? '' : heading(title) + items.map((i) => {
    const money = cost.money[i.id]
    return `<div class="dk-r"><span title="${esc(i.label)}">${esc(i.label)}</span><b>${short(i.tokens)}</b>${money ? `<small>${esc(money)}</small>` : ''}</div>`
  }).join('')
  const groups = group('Workspaces', cost.workspaces.filter((w) => w.kind === 'workspace')) +
    group('Pull requests', cost.workspaces.filter((w) => w.kind === 'pr')) +
    group('Tasks', cost.tasks)
  if (!todayRow && !groups && !note) return none(t('cg.empty.noTokenData'))
  const total = cost.workspaces.reduce((n, w) => n + w.tokens, 0)
  const totalRow = total > 0 ? `<div class="dk-r"><span>${esc(t('cg.cost.sessionsTotal'))}</span><b>${short(total)}</b></div>` : ''
  return todayRow + (groups ? none(t('cg.cost.whatCounts')) + totalRow + groups : '') + note
}

export type GroupRow = { id: string; name: string; agents: number; working: number; waits: number; needs: string[]; icon: Region['icon']; drawnIn?: { id: string; name: string }[] }

/** One row per frame the Canvas draws, Bots and then each project, then each project with no frame: `drawnIn` says where its agents are. */
export function groupRows(l: ReturnType<typeof layoutCanvas>): GroupRow[] {
  const frames = l.regions.filter((r) => r.kind === 'bots' || r.kind === 'project')
  const drawn = frames.map((r): GroupRow => {
    // But for a listed bot with no session
    const agents = l.nodes.filter((n) => n.frame === r.id && !n.card.id.startsWith('bot:'))
    return { id: r.id, name: r.name ?? '', agents: agents.length, working: agents.filter((n) => n.look === 'working').length, waits: agents.filter((n) => n.look === 'waits').length, needs: agents.filter((n) => n.look === 'needs').map((n) => n.card.name), icon: r.icon ?? null }
  })
  const row = (p: Unframed): GroupRow => ({ id: `project-${p.name}`, name: p.name, agents: p.agents, working: 0, waits: 0, needs: [], icon: p.icon, drawnIn: p.frames })
  return [...drawn, ...l.others.filter((p) => p.agents > 0).map(row), ...l.others.filter((p) => p.agents === 0).map(row)]
}

export function groupsHtml(rows: GroupRow[]): string {
  if (rows.length === 0) return none('Nothing on the Canvas')
  return rows.map((r) => {
    const name = `${r.id === 'bots' ? BOTS_ICON : projIcon(r.name, r.icon)}<b>${esc(r.name)}</b>`
    if (r.drawnIn && r.drawnIn.length === 0) return `<button class="dk-g" disabled>${name}<span class="muted">No activity</span></button>`
    const agents = `${r.agents} ${r.agents === 1 ? 'agent' : 'agents'}`
    if (r.drawnIn) {
      const where = r.drawnIn.map((f) => f.name).join(', ')
      return `<button class="dk-g" data-row="${esc(r.id)}" data-goto="${esc(r.drawnIn[0].id)}" title="Show ${esc(r.drawnIn[0].name)} on the Canvas">${name}<small>${agents}, drawn in ${esc(where)}</small></button>`
    }
    const k = r.needs.length
    const needs = k > 0 ? `<small class="attn">${mark('needs')}${k} ${k === 1 ? 'needs' : 'need'} you: ${esc(r.needs.join(', '))}</small>` : ''
    const working = r.working > 0 ? `<small class="run">${mark('working')}${r.working} working</small>` : ''
    const waits = r.waits > 0 ? `<small class="run">${mark('waits')}${r.waits} ${r.waits === 1 ? 'waits' : 'wait'} for workers</small>` : ''
    return `<button class="dk-g" data-row="${esc(r.id)}" data-goto="${esc(r.id)}" title="Show ${esc(r.name)} on the Canvas">${name}<span class="muted">${agents}</span>${needs}${working}${waits}</button>`
  }).join('')
}

/** Where the Canvas goes to show a frame whole between what the dock (left) and the drawer (right) cover. */
export function frameView(r: { x: number; y: number; w: number; h: number }, stage: { w: number; h: number }, left: number, right: number): { z: number; tx: number; ty: number } {
  let free = stage.w - left - right
  let from = left
  if (free < 240) {
    free = stage.w
    from = 0
  }
  const z = Math.max(0.15, Math.min((free - 80) / r.w, (stage.h - 120) / r.h, 1))
  return { z, tx: from + (free - r.w * z) / 2 - r.x * z, ty: 32 - r.y * z }
}

/**
 * How far what the person looks at moved between two drawings: the frame or worktree nearest the point `at`, of those in
 * both, the smallest one on a tie; null when nothing is in both.
 */
export function movedBy(before: readonly Region[], after: readonly Region[], at: { x: number; y: number }): { x: number; y: number } | null {
  const now = new Map(after.map((r) => [r.id, r]))
  const away = (r: Region): number => Math.hypot(Math.max(r.x - at.x, 0, at.x - r.x - r.w), Math.max(r.y - at.y, 0, at.y - r.y - r.h))
  const near = before.filter((r) => now.has(r.id)).sort((a, b) => away(a) - away(b) || a.w * a.h - b.w * b.h)[0]
  const to = near && now.get(near.id)
  return to ? { x: to.x - near.x, y: to.y - near.y } : null
}
