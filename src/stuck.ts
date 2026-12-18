// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/stuck.ts and stuckText
// of src/addonb-strings.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The stuck mark, cut to the signals `worktree ps` already gives: no activity, a permission request waiting, and
// going in circles (the same action again and again across refreshes, kept in worker memory only).
// Errors and compactions are left out: they need `agent read`, which is not on the allow list.
// Nothing is written to agents and nothing wakes them.

import type { TreeAgent } from './types'

export type StuckKind = 'permission' | 'idle' | 'loop'
/** Why an agent is stuck: one reason, with its minutes or its repeated action. */
export type StuckWhy = { kind: 'permission' | 'idle'; minutes: number } | { kind: 'loop'; count: number; what: string }

export type StuckSettings = {
  /** Listed as working, with no activity for longer than this. */
  idleMin: number
  /** Waiting on a permission request for longer than this. */
  permissionMin: number
  /** The same action this many times in a row: going in circles. */
  loopRepeats: number
}

export const STUCK_DEFAULTS: StuckSettings = { idleMin: 30, permissionMin: 10, loopRepeats: 4 }

/** The plugin's setting keys (orca-plugin.json). */
export const STUCK_KEYS = {
  idleMin: 'stuckIdleMinutes',
  permissionMin: 'stuckPermissionMinutes',
  loopRepeats: 'stuckLoopRepeats',
} as const

const LIMITS: Record<keyof StuckSettings, [number, number]> = {
  idleMin: [5, 600],
  permissionMin: [1, 600],
  loopRepeats: [3, 20],
}

export function stuckSettings(raw: Record<string, unknown> | null | undefined): StuckSettings {
  const out: StuckSettings = { ...STUCK_DEFAULTS }
  if (!raw) return out
  for (const k of Object.keys(LIMITS) as (keyof StuckSettings)[]) {
    const v = raw[STUCK_KEYS[k]]
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], Math.round(v)))
  }
  return out
}

// ---------- the trail of actions across `worktree ps` snapshots ----------

export type TrailStep = { sig: string; what: string; at: number }
/** How long and how many steps a trail keeps, as Swarm Graph. */
export const TRAIL = { ms: 2 * 3_600_000, max: 40 }

const short = (t: string, n = 60): string => {
  const s = t.replace(/\s+/g, ' ').trim()
  return s.length > n ? `${s.slice(0, n - 1)}…` : s
}

/** An action's signature: the tool and its input, as `worktree ps` shows them (the input already masked). */
export function actionSig(a: { tool: string | null; toolInput: string | null }): { sig: string; what: string } | null {
  if (!a.tool) return null
  const input = (a.toolInput ?? '').replace(/\s+/g, ' ').trim()
  return { sig: `${a.tool}\u0000${input}`, what: short(input ? `${a.tool}: ${input}` : a.tool) }
}

/** Going in circles: in the last 2N actions, at most two different ones, one of them N times or more. */
export function trailLoop(trail: TrailStep[], repeats: number): { count: number; what: string } | null {
  const win = trail.slice(-repeats * 2)
  if (win.length < repeats) return null
  const counts = new Map<string, { count: number; what: string }>()
  for (const st of win) {
    const c = counts.get(st.sig) ?? { count: 0, what: st.what }
    c.count += 1
    counts.set(st.sig, c)
  }
  if (counts.size > 2) return null
  const top = [...counts.values()].sort((x, y) => y.count - x.count)[0]
  return top.count >= repeats ? top : null
}

/** Appends a working agent's current action to its trail when it changed; returns the trail. */
export function noteAction(trails: Map<string, { steps: TrailStep[]; last: string | null }>, a: TreeAgent, now: number): TrailStep[] {
  const sig = a.state === 'working' ? actionSig(a) : null
  let t = trails.get(a.id)
  if (sig && t?.last !== sig.sig) {
    if (!t) trails.set(a.id, (t = { steps: [], last: null }))
    t.steps.push({ sig: sig.sig, what: sig.what, at: now })
    t.steps = t.steps.filter((x) => now - x.at < TRAIL.ms).slice(-TRAIL.max)
    t.last = sig.sig
  }
  return t?.steps ?? []
}

const MIN = 60_000

export function detectStuck(a: TreeAgent, now: number, s: StuckSettings, trail: TrailStep[] = []): StuckWhy | null {
  if (a.state === 'waiting') {
    // A permission request: waiting with a tool call. The agent already shows as waiting; this adds the reason.
    if (a.tool && a.stateSince !== null && now - a.stateSince >= s.permissionMin * MIN) {
      return { kind: 'permission', minutes: Math.floor((now - a.stateSince) / MIN) }
    }
    return null
  }
  if (a.state !== 'working') return null
  // A coordinator watching its workers checks in a loop: that is its job, not being stuck.
  if (!a.monitoring) {
    const loop = trailLoop(trail, s.loopRepeats)
    if (loop) return { kind: 'loop', count: loop.count, what: loop.what }
  }
  if (!a.monitoring && a.updatedAt !== null && now - a.updatedAt >= s.idleMin * MIN) {
    return { kind: 'idle', minutes: Math.floor((now - a.updatedAt) / MIN) }
  }
  return null
}

function minutes(m: number): string {
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`
}

/** The stuck reason in one line. */
export function stuckText(why: StuckWhy): string {
  if (why.kind === 'loop') return `going in circles: the same thing ${why.count} ${why.count === 1 ? 'time' : 'times'}${why.what ? `: ${why.what}` : ''}`
  return why.kind === 'permission'
    ? `waiting on a permission request for ${minutes(why.minutes)}`
    : `no activity for ${minutes(why.minutes)}`
}
