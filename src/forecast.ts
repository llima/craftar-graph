// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/forecast.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Forecast: the sample store is in worker memory only, never storage.
// The switch subscription hint is dropped; uses the default 15 minutes as a constant.

import type { Account, LimitWindow } from './accounts'

export type Sample = { at: number; used: number; resetsAt: number | null }
export type SampleStore = Record<string, Sample[]>

const FORECAST = {
  lookbackMs: 60 * 60_000,
  minSpanMs: 30 * 60_000,
  minSamples: 3,
  sampleEveryMs: 2 * 60_000,
  keepMs: 3 * 3600_000,
  resetJumpMs: 10 * 60_000,
}

const HINT_MINUTES = 15

export type WindowForecast = {
  label: string
  used: number
  resetsAt: number | null
  ratePerHour: number | null
  learnMin: number
  exhaustAt: number | null
  beforeReset: boolean
  hint: boolean
}

export type ForecastRow = {
  key: string
  provider: string
  label: string
  active: boolean
  windows: WindowForecast[]
  main: number
}

export type ForecastView = { rows: ForecastRow[]; hintMinutes: number; at: number }

function seriesKey(account: string, window: string): string {
  return `${account}|${window}`
}

type AccountMap = Map<string, { account: Account; windows: Map<string, Sample> }>

function current(accounts: Account[]): AccountMap {
  const out: AccountMap = new Map()
  for (const account of accounts) {
    const windows = new Map<string, Sample>()
    for (const w of account.windows) {
      const prev = windows.get(w.label)
      if (!prev || w.used > prev.used) windows.set(w.label, { at: 0, used: w.used, resetsAt: w.resetsAt })
    }
    if (windows.size > 0) out.set(account.key, { account, windows })
  }
  return out
}

export function recordSamples(store: SampleStore, accounts: Account[], now: number): { store: SampleStore; changed: boolean } {
  const next: SampleStore = {}
  let changed = false
  for (const [key, list] of Object.entries(store)) {
    const kept = list.filter((s) => now - s.at <= FORECAST.keepMs && s.at <= now)
    if (kept.length !== list.length) changed = true
    if (kept.length) next[key] = kept
  }
  for (const [account, { windows }] of current(accounts)) {
    for (const [label, w] of windows) {
      const key = seriesKey(account, label)
      const list = next[key] ?? []
      const last = list.at(-1)
      const sample: Sample = { at: now, used: w.used, resetsAt: w.resetsAt }
      const reset =
        last &&
        ((last.resetsAt !== null && sample.resetsAt !== null && Math.abs(last.resetsAt - sample.resetsAt) > FORECAST.resetJumpMs) ||
          sample.used < last.used - 1)
      if (reset) {
        next[key] = [sample]
        changed = true
        continue
      }
      if (last && now - last.at < FORECAST.sampleEveryMs && last.used === sample.used) continue
      next[key] = [...list, sample]
      changed = true
    }
  }
  return { store: next, changed }
}

function slope(samples: Sample[]): number {
  const n = samples.length
  const t0 = samples[0].at
  let sx = 0
  let sy = 0
  let sxx = 0
  let sxy = 0
  for (const s of samples) {
    const x = s.at - t0
    sx += x
    sy += s.used
    sxx += x * x
    sxy += x * s.used
  }
  const den = n * sxx - sx * sx
  return den === 0 ? 0 : (n * sxy - sx * sy) / den
}

export function forecastWindow(samples: Sample[], cur: Sample, now: number, hintMinutes: number = HINT_MINUTES): Omit<WindowForecast, 'label'> {
  const recent = samples.filter((s) => now - s.at <= FORECAST.lookbackMs)
  const span = recent.length ? recent.at(-1)!.at - recent[0].at : 0
  const base = { used: cur.used, resetsAt: cur.resetsAt }
  const resetIn = cur.resetsAt !== null ? cur.resetsAt - now : null
  if (cur.used >= 100) {
    return { ...base, ratePerHour: null, learnMin: 0, exhaustAt: now, beforeReset: true, hint: true }
  }
  if (recent.length < FORECAST.minSamples || span < FORECAST.minSpanMs) {
    return { ...base, ratePerHour: null, learnMin: Math.max(1, Math.ceil((FORECAST.minSpanMs - span) / 60_000)), exhaustAt: null, beforeReset: false, hint: false }
  }
  const rate = Math.max(0, slope(recent))
  const ratePerHour = Math.round(rate * 3600_000 * 10) / 10
  if (rate <= 0 || ratePerHour === 0) return { ...base, ratePerHour: 0, learnMin: 0, exhaustAt: null, beforeReset: false, hint: false }
  const exhaustIn = (100 - cur.used) / rate
  const beforeReset = resetIn === null || exhaustIn < resetIn
  const hint = beforeReset && (resetIn === null || resetIn - exhaustIn >= hintMinutes * 60_000)
  return { ...base, ratePerHour, learnMin: 0, exhaustAt: Math.round(now + exhaustIn), beforeReset, hint }
}

function mainWindow(list: WindowForecast[]): number {
  let best = 0
  for (let i = 1; i < list.length; i++) {
    const a = list[i]
    const b = list[best]
    const ka = a.beforeReset ? (a.exhaustAt ?? 0) : Number.MAX_SAFE_INTEGER
    const kb = b.beforeReset ? (b.exhaustAt ?? 0) : Number.MAX_SAFE_INTEGER
    if (ka < kb || (ka === kb && a.used > b.used)) best = i
  }
  return best
}

export function forecastView(store: SampleStore, accounts: Account[], now: number): ForecastView {
  const rows: ForecastRow[] = []
  for (const [account, { account: a, windows }] of current(accounts)) {
    const list: WindowForecast[] = []
    for (const [label, cur] of windows) {
      list.push({ label, ...forecastWindow(store[seriesKey(account, label)] ?? [], cur, now) })
    }
    const spending = list.some((w) => (w.ratePerHour ?? 0) > 0 || w.used >= 100)
    if (!a.active && !spending) continue
    rows.push({ key: account, provider: a.provider, label: a.label, active: a.active, windows: list, main: mainWindow(list) })
  }
  const rank = (r: ForecastRow) => {
    const w = r.windows[r.main]
    return [w.hint ? 0 : 1, w.exhaustAt ?? Number.MAX_SAFE_INTEGER, -w.used] as const
  }
  rows.sort((a, b) => {
    const x = rank(a)
    const y = rank(b)
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
  })
  return { rows, hintMinutes: HINT_MINUTES, at: now }
}
