// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/stuck.ts and stuckText
// of src/addonb-strings.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The stuck mark, cut to the two signals `worktree ps` already gives: no activity, and a permission request waiting.
// Going in circles, errors and compactions are left out: they need `agent read`, which is not on the allow list.
// Nothing is written to agents and nothing wakes them.

import type { TreeAgent } from './types'

export type StuckKind = 'permission' | 'idle'
/** Why an agent is stuck: one reason, with its minutes. */
export type StuckWhy = { kind: StuckKind; minutes: number }

export type StuckSettings = {
  /** Listed as working, with no activity for longer than this. */
  idleMin: number
  /** Waiting on a permission request for longer than this. */
  permissionMin: number
}

export const STUCK_DEFAULTS: StuckSettings = { idleMin: 30, permissionMin: 10 }

/** The plugin's setting keys (orca-plugin.json). */
export const STUCK_KEYS = {
  idleMin: 'stuckIdleMinutes',
  permissionMin: 'stuckPermissionMinutes',
} as const

const LIMITS: Record<keyof StuckSettings, [number, number]> = {
  idleMin: [5, 600],
  permissionMin: [1, 600],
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

const MIN = 60_000

export function detectStuck(a: TreeAgent, now: number, s: StuckSettings): StuckWhy | null {
  if (a.state === 'waiting') {
    // A permission request: waiting with a tool call. The agent already shows as waiting; this adds the reason.
    if (a.tool && a.stateSince !== null && now - a.stateSince >= s.permissionMin * MIN) {
      return { kind: 'permission', minutes: Math.floor((now - a.stateSince) / MIN) }
    }
    return null
  }
  if (a.state !== 'working') return null
  // A coordinator watching its workers checks in a loop: that is its job, not being stuck.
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
  return why.kind === 'permission'
    ? `waiting on a permission request for ${minutes(why.minutes)}`
    : `no activity for ${minutes(why.minutes)}`
}
