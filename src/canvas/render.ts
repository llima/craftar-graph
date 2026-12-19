// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The approved Canvas mockup (2026-12-18) ported to real data.

import type { LogLine } from '../canvas-console'
import { isShellTool } from '../canvas-console'
import type { CanvasNode, Region, Look, HeaderNumbers, SubCard } from './model'
import { icon, engineName, BELL, BRANCH_SVG, LUCIDE, METRIC } from './icons'
import { mark } from './marks'

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function esc(s: unknown): string {
  return String(s).replace(/[&<>"']/g, (c) => ESCAPES[c] || c)
}

export const LABEL: Record<string, string> = {
  working: 'working',
  needs: 'needs you',
  waits: 'waits for workers',
  done: 'finished',
  paused: 'paused',
}

/** Format a number as short: 41.2M, 3.1B, etc. */
export function short(n: number): string {
  if (n >= 1e9) return (n / 1e9).toFixed(1) + 'B'
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M'
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K'
  return String(n)
}

/** Format age in short form: "9 min", "2 h", "1 d" */
export function shortAge(since: number | null, now?: number): string {
  if (since === null) return ''
  const ms = (now ?? Date.now()) - since
  if (ms < 60_000) return 'now'
  const min = Math.floor(ms / 60_000)
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} h`
  const d = Math.floor(h / 24)
  return `${d} d`
}

export function lineHtml(line: LogLine): string {
  const k = line.k
  const t = esc(line.t)
  const d = line.d ? esc(line.d) : ''
  const n = line.n ? `<i>\u00d7${line.n}</i>` : ''

  if (k === 'tool') {
    // As the mockup: a shell tool shows its command after $, any other tool its name and detail after \u25b8
    if (isShellTool(line.t)) return `<div class="ln tool run"><b>$</b><span>${d || t}</span>${n}</div>`
    return `<div class="ln tool run"><b>\u25b8</b><span><em>${t}</em>${d ? ' ' + d : ''}</span>${n}</div>`
  }
  if (k === 'say') {
    return `<div class="ln say"><b>\u2022</b><span>${t}</span></div>`
  }
  if (k === 'ask') {
    return `<div class="ln ask"><b>\u203a</b><span>${t}</span></div>`
  }
  if (k === 'err') {
    return `<div class="ln say err"><b>\u2022</b><span>${t}</span></div>`
  }
  return `<div class="ln"><b></b><span>${t}</span></div>`
}

export function cardHtml(node: CanvasNode): string {
  const c = node.card
  const look = node.look
  const stateClass = look === 'needs' ? 's-needs' : look === 'waits' ? 's-waits' : look === 'done' ? 's-done' : 's-working'
  const needsClass = look === 'needs' ? ' needs' : ''
  const workerClass = node.size === 'worker' ? ` worker e-${esc(c.engine)}` : ''
  const sizeClass = node.size === 'worker' ? ' z-worker' : node.size === 'bot' ? ' z-bot' : ' z-agent'

  const wof = node.workerOf
    ? `<div class="wof"><span>\u21b3 worker of ${esc(node.workerOf)}</span><span class="weng">${esc(engineName(c.engine))}</span></div>`
    : ''

  // Newest first: the styles draw the lines from the bottom up, and one that does not fit whole is not shown.
  const logHtml = node.log.map(lineHtml).reverse().join('')

  // Icon: avatar for bots, else engine icon (the mockup has no letter avatar)
  let iconHtml: string
  if (node.avatar) {
    iconHtml = `<img class="sicon bota" src="${esc(node.avatar)}" alt="" title="${esc(c.name)}">`
  } else {
    iconHtml = icon(c.engine)
  }

  // State label: show 'paused' for paused bots
  const stateLabel = node.paused ? LABEL.paused : (LABEL[look] || look)

  // Foot: left, ws, host, tok, age
  const foot = node.foot
  let footHtml = ''
  if (foot) {
    const footParts: string[] = []
    if (foot.left) footParts.push(`<span>${esc(foot.left)}</span>`)
    if (foot.ws) footParts.push(`<span class="ws" title="${esc(foot.ws)}">${esc(foot.ws)}</span>`)
    footParts.push(`<span class="host">${esc(foot.host)}</span>`)
    if (foot.tok !== null) footParts.push(`<span class="tok">${esc(short(foot.tok))}</span>`)
    if (foot.age !== null) footParts.push(`<span>${esc(shortAge(foot.age, Date.now()))}</span>`)
    footHtml = `<div class="nmeta">${footParts.join('')}</div>`
  }

  return `<div class="node ${stateClass}${needsClass}${workerClass}${sizeClass}" data-id="${esc(c.id)}" style="left:${node.x}px;top:${node.y}px">
${wof}<div class="ntop">${mark(node.paused ? 'idle' : look)}${iconHtml}<div class="ntitle" title="${esc(c.name)}">${esc(c.name)}</div></div>
<div class="nsub"><span class="state">${esc(stateLabel)}</span>${node.what ? `<span class="what" title="${esc(node.what)}">${esc(node.what)}</span>` : ''}</div>
<div class="nlog"><div class="nlines">${logHtml}</div></div>
${footHtml}
</div>`
}

/** A subagent's card: what it is, what it does, its state and its time. A click opens the drawer of the agent it belongs to. */
export function subCardHtml(s: SubCard, now = Date.now()): string {
  const state = s.look === 'idle' ? 'waiting' : LABEL[s.look]
  const age = shortAge(s.since, now)
  const title = [s.type, s.task, state].filter(Boolean).join(' \u00b7 ')
  return `<div class="node worker z-sub s-${s.look} e-${esc(s.engine)}" data-parent="${esc(s.parent)}" title="${esc(title)}" style="left:${s.x}px;top:${s.y}px">
<div class="ntop">${mark(s.look)}<div class="ntitle">${esc(s.type)}</div></div>
<div class="stask">${esc(s.task ?? '')}</div>
<div class="nmeta"><span>${esc(state)}</span><span class="sage">${esc(age)}</span></div>
</div>`
}

function strip(agents: [string, Look][]): string {
  const shown = agents.slice(0, 4).map(([eng, st]) => `<span class="sa" title="${esc(engineName(eng))}: ${esc(LABEL[st] || st)}">${mark(st)}${icon(eng)}</span>`).join('')
  return `<span class="strip">${shown}${agents.length > 4 ? `<span class="more">+${agents.length - 4}</span>` : ''}</span>`
}

export function projIcon(name: string, icon?: { color: string | null; src: string | null } | null): string {
  // If we have a src (image), show it
  if (icon?.src) {
    return `<span class="picon"><img src="${esc(icon.src)}" alt=""></span>`
  }
  // If we have a color but no image, show letters with that color
  if (icon?.color && /^#[0-9a-fA-F]{3,8}$/.test(icon.color)) {
    const letter = name.charAt(0).toUpperCase()
    return `<span class="picon letters" style="background:${esc(icon.color)}">${esc(letter)}</span>`
  }
  // No icon or color: return empty (name only)
  return ''
}

/**
 * How many chips of a No activity row fit whole, the first one always; the rest is said as +N. Widths are estimated from
 * the row's styles, on the wide side: a chip is its padding, bell and "no agent" (104) and its name in 12.5px monospace
 * (7.6 a letter). When a font is wider still, the name ends in an ellipsis (dock-styles.ts), never cut.
 */
function chipsThatFit(branches: string[], width: number): number {
  const GAP = 10
  const room = width - 30 - 112 // the row's padding and border, and its label
  let used = 0
  let n = 0
  for (const b of branches) {
    used += GAP + 104 + 7.6 * b.length
    const more = n + 1 < branches.length ? GAP + 30 : 0
    if (n > 0 && used + more > room) break
    n++
  }
  return n
}

export function regionHtml(region: Region): string {
  if (region.kind === 'project') {
    // Escape meta, then highlight "need you" part if present
    let metaHtml = esc(region.meta ?? '')
    // If meta contains "N need you" or "1 needs you", wrap it in attn span
    metaHtml = metaHtml.replace(/\d+ needs? you/, '<span class="attn">$&</span>')
    const iconHtml = projIcon(region.name ?? '', region.icon)
    return `<div class="region project${(region.head ?? 0) > 64 ? ' two' : ''}" data-frame="${esc(region.id)}" style="left:${region.x}px;top:${region.y}px;width:${region.w}px;height:${region.h}px">
<div class="rhead" title="${esc([region.name, region.meta].filter(Boolean).join(' \u00b7 '))}">${iconHtml}<span class="rname">${esc(region.name ?? '')}</span><span class="rmeta">${metaHtml}</span></div>
</div>`
  }

  if (region.kind === 'wt') {
    const need = region.need
    const bellHtml = BELL.replace('class="bell"', `class="bell${need ? ' on' : ''}"`)
    const runHtml = region.run ? `<span class="runtag" title="${esc(region.run)}">${esc(region.run)}</span>` : ''
    const stripHtml = region.agents && region.agents.length > 0 ? strip(region.agents) : ''
    return `<div class="wtframe${need ? ' need' : ''}" data-frame="${esc(region.id)}" style="left:${region.x}px;top:${region.y}px;width:${region.w}px;height:${region.h}px">
<div class="wthead">${bellHtml}<b class="wtb" title="${esc([region.branch, region.run].filter(Boolean).join(' \u00b7 '))}">${esc(region.branch ?? '')}</b><span class="hostchip" title="this computer">this computer</span>${runHtml}${stripHtml}</div>
</div>`
  }

  if (region.kind === 'idle') {
    const items = region.items ?? []
    const shown = items.slice(0, chipsThatFit(items.map((i) => i.branch), region.w))
    const itemsHtml = shown.map((item) => `<span class="idlec" title="${esc(item.branch)}: no agent">${BELL}<b>${esc(item.branch)}</b><i>no agent</i></span>`).join('')
    const all = esc(items.map((i) => i.branch).join(', '))
    const more = items.length > shown.length ? `<span class="idlem" title="${all}">+${items.length - shown.length}</span>` : ''
    return `<div class="idlerow" data-frame="${esc(region.id)}" style="left:${region.x}px;top:${region.y}px;width:${region.w}px;height:${region.h}px">
<span class="idlel" title="${all}">No activity \u00b7 ${items.length}</span>${itemsHtml}${more}
</div>`
  }

  if (region.kind === 'bots') {
    return `<div class="region bots" data-frame="${esc(region.id)}" style="left:${region.x}px;top:${region.y}px;width:${region.w}px;height:${region.h}px">
<div class="rhead"><span class="rname">${esc(region.name ?? 'Bots')}</span><span class="rmeta">${esc(region.meta ?? '')}</span></div>
</div>`
  }

  return ''
}

export function kpisHtml(h: HeaderNumbers): string {
  const workingKpi = `<div class="kpi"><b>${h.working}</b><span>working</span></div>`
  const waitingKpi = `<div class="kpi${h.waiting > 0 ? ' attn' : ''}"><b>${h.waiting}</b><span>waiting for you</span></div>`
  const tokensTodayKpi = h.tokensToday !== null
    ? `<div class="kpi"><b>${short(h.tokensToday)}</b><span>${h.tokensToday === 1 ? 'token' : 'tokens'} today</span></div>`
    : ''
  // Busiest window's title: <label>: <pct>% used, then when known: , runs out <runsOut>, , resets <resets>
  let busiestTitle = ''
  if (h.busiest) {
    busiestTitle = `${h.busiest.label}: ${h.busiest.pct}% used`
    if (h.busiest.runsOut) busiestTitle += `, runs out ${h.busiest.runsOut}`
    if (h.busiest.resets) busiestTitle += `, resets ${h.busiest.resets}`
  }
  const busiestKpi = h.busiest
    ? `<div class="kpi" title="${esc(busiestTitle)}"><b>${h.busiest.pct}%</b><span>${esc(h.busiest.label)}</span></div>`
    : ''

  return `<div class="kpis">${workingKpi}${waitingKpi}${tokensTodayKpi}${busiestKpi}</div>`
}

export function mstripHtml(h: HeaderNumbers): string {
  // Metric strip with total tokens and optional cost, using METRIC icons
  const totalTokensMet = `<div class="met" title="Total tokens"><span class="mic">${METRIC['total tokens']}</span><b>${short(h.totalTokens)}</b><span>total ${h.totalTokens === 1 ? 'token' : 'tokens'}</span></div>`
  const costMet = h.cost !== null
    ? `<div class="met" title="Estimated cost"><span class="mic">${METRIC['est. cost']}</span><b>${esc(h.cost)}</b><span>est. cost</span></div>`
    : ''

  return `<div class="mstrip">${totalTokensMet}${costMet}</div>`
}

export function headerHtml(h: HeaderNumbers): string {
  return kpisHtml(h) + mstripHtml(h)
}
