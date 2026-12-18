// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The approved Canvas mockup (2026-12-18) ported to real data.

import type { LogLine } from '../canvas-console'
import type { CanvasNode, Region, Look, HeaderNumbers } from './model'
import { icon, engineName, BELL, BRANCH_SVG, LUCIDE } from './icons'

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function esc(s: unknown): string {
  return String(s).replace(/[&<>"']/g, (c) => ESCAPES[c] || c)
}

const LABEL: Record<string, string> = {
  working: 'working',
  needs: 'needs you',
  waits: 'waits for workers',
  done: 'finished',
}

/** Format a number as short: 41.2M, 3.1B, etc. */
function short(n: number): string {
  if (n >= 1e9) return (n / 1e9).toFixed(1) + 'B'
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M'
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K'
  return String(n)
}

export function lineHtml(line: LogLine): string {
  const k = line.k
  const t = esc(line.t)
  const d = line.d ? esc(line.d) : ''
  const n = line.n ? `<i>\u00d7${line.n}</i>` : ''

  if (k === 'tool') {
    // Shell tools (Bash) get $, other tools get >
    const isShell = /^bash$/i.test(line.t)
    const sym = isShell ? '$' : '&gt;'
    const detail = d ? ' ' + d : ''
    return `<div class="ln tool"><b>${sym}</b><span>${isShell ? t : `<em>${t}</em>${detail}`}</span>${n}</div>`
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
  const sizeClass = node.size === 'worker' ? ' z-worker' : ' z-agent'

  const wof = node.workerOf
    ? `<div class="wof"><span>\u21b3 worker of ${esc(node.workerOf)}</span><span class="weng">${esc(engineName(c.engine))}</span></div>`
    : ''

  const subsHtml = node.subagents.length > 0
    ? `<div class="subs" title="Subagents this agent started (Task, Explore)">${node.subagents.map((sub) => {
        const subState = sub.state === 'done' ? 's-done' : 's-working'
        const subLabel = sub.state === 'done' ? 'done' : 'working'
        return `<div class="sub ${subState}"><span class="mark"></span><b>${esc(sub.agentType)}</b><span class="sw">${esc(sub.description ?? '')}</span><i>${subLabel}</i></div>`
      }).join('')}</div>`
    : ''

  const logHtml = node.log.map(lineHtml).join('')

  return `<div class="node ${stateClass}${needsClass}${workerClass}${sizeClass}" data-id="${esc(c.id)}" style="left:${node.x}px;top:${node.y}px">
${wof}<div class="ntop">${icon(c.engine)}<div class="ntitle" title="${esc(c.name)}">${esc(c.name)}</div></div>
<div class="nsub"><span class="mark"></span><span class="state">${esc(LABEL[look] || look)}</span>${node.what ? `<span class="what" title="${esc(node.what)}">${esc(node.what)}</span>` : ''}</div>
${subsHtml}<div class="nlog">${logHtml}</div>
</div>`
}

const SG: Record<string, string> = {
  working: '<svg class="sg" viewBox="0 0 24 24" fill="none" stroke="#e5b93c" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>',
  done: '<svg class="sg" viewBox="0 0 24 24" fill="none" stroke="#35b46a" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/></svg>',
  waits: '<svg class="sg" viewBox="0 0 24 24" fill="none" stroke="#e5b93c" stroke-width="2.4" stroke-dasharray="2.5 3"><circle cx="12" cy="12" r="9"/></svg>',
  needs: '<svg class="sg" viewBox="0 0 24 24" fill="none" stroke="#f08a24" stroke-width="2.4" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/><path d="M12 8v3M12 13.5v.01" stroke-linecap="round"/></svg>',
}
SG.watching = SG.working
SG.online = SG.waits

function strip(agents: [string, Look][]): string {
  const shown = agents.slice(0, 4).map(([eng, st]) => `<span class="sa" title="${esc(engineName(eng))}: ${esc(LABEL[st] || st)}">${SG[st] || SG.waits}${icon(eng)}</span>`).join('')
  return `<span class="strip">${shown}${agents.length > 4 ? `<span class="more">+${agents.length - 4}</span>` : ''}</span>`
}

function projIcon(name: string): string {
  // Use first two letters as the icon
  const letters = name.slice(0, 2).toUpperCase()
  // Pick a color based on the name hash
  const hash = name.split('').reduce((h, c) => ((h << 5) - h + c.charCodeAt(0)) | 0, 0)
  const colors = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4']
  const color = colors[Math.abs(hash) % colors.length]
  return `<span class="picon letters" style="background:${color}">${esc(letters)}</span>`
}

export function regionHtml(region: Region): string {
  if (region.kind === 'project') {
    // Escape meta, then highlight "need you" part if present
    let metaHtml = esc(region.meta ?? '')
    // If meta contains "N need you", wrap it in attn span
    metaHtml = metaHtml.replace(/(\d+) need you/, '<span class="attn">$1 need you</span>')
    return `<div class="region project" data-frame="${esc(region.id)}" style="left:${region.x}px;top:${region.y}px;width:${region.w}px;height:${region.h}px">
<div class="rhead">${projIcon(region.name ?? '')}<span class="rname">${esc(region.name ?? '')}</span><span class="rmeta">${metaHtml}</span></div>
</div>`
  }

  if (region.kind === 'wt') {
    const need = region.need
    const bellHtml = BELL.replace('class="bell"', `class="bell${need ? ' on' : ''}"`)
    const runHtml = region.run ? `<span class="runtag">${esc(region.run)}</span>` : ''
    const stripHtml = region.agents && region.agents.length > 0 ? strip(region.agents) : ''
    return `<div class="wtframe${need ? ' need' : ''}" data-frame="${esc(region.id)}" style="left:${region.x}px;top:${region.y}px;width:${region.w}px;height:${region.h}px">
<div class="wthead">${bellHtml}<b class="wtb">${esc(region.branch ?? '')}</b><span class="hostchip">this computer</span>${runHtml}${stripHtml}</div>
</div>`
  }

  if (region.kind === 'idle') {
    const items = region.items ?? []
    const itemsHtml = items.map((item) => `<span class="idlec" title="${esc(item.branch)}">${BELL}<b>${esc(item.branch)}</b></span>`).join('')
    return `<div class="idlerow" data-frame="${esc(region.id)}" style="left:${region.x}px;top:${region.y}px;width:${region.w}px;height:${region.h}px">
<span class="idlel">No activity \u00b7 ${items.length}</span>${itemsHtml}
</div>`
  }

  return ''
}

export function headerHtml(h: HeaderNumbers): string {
  const workingKpi = `<div class="kpi"><b>${h.working}</b><span>working</span></div>`
  const waitingKpi = `<div class="kpi${h.waiting > 0 ? ' attn' : ''}"><b>${h.waiting}</b><span>waiting for you</span></div>`
  const tokensTodayKpi = h.tokensToday !== null
    ? `<div class="kpi"><b>${short(h.tokensToday)}</b><span>tokens today</span></div>`
    : ''
  const busiestKpi = h.busiest
    ? `<div class="kpi" title="${esc(h.busiest.label)}"><b>${h.busiest.pct}%</b><span>${esc(h.busiest.label)}</span></div>`
    : ''

  const kpis = `<div class="kpis">${workingKpi}${waitingKpi}${tokensTodayKpi}${busiestKpi}</div>`

  // Metric strip with total tokens and optional cost
  const totalTokensMet = `<div class="met" title="Total tokens"><span class="mic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/></svg></span><b>${short(h.totalTokens)}</b><span>total tokens</span></div>`
  const costMet = h.cost !== null
    ? `<div class="met" title="Estimated cost"><span class="mic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="14" r="6"/><path d="M14.5 4.5A6 6 0 0 1 15 16"/><path d="M9 11v6M7.5 12.5h2.5a1 1 0 0 1 0 2H8a1 1 0 0 0 0 2h2.5"/></svg></span><b>${esc(h.cost)}</b><span>est. cost</span></div>`
    : ''

  const mstrip = `<div class="mstrip">${totalTokensMet}${costMet}</div>`

  return kpis + mstrip
}
