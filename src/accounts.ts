// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/collect.ts, src/forecast.ts and parseLimits of src/sources.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Account and limit reading: fingerprint, parseLimits, collectAccounts. Addresses dropped.
// No organization name, email, account id or subject ever leaves this file.

import { createHash } from 'node:crypto'
import { t } from './i18n'
import { maskedLine } from './console'

export type LimitWindow = { label: string; used: number; resetsAt: number | null }
export type Account = { key: string; provider: string; label: string; active: boolean; plan: string | null; windows: LimitWindow[]; note: string | null }

const PROVIDER_LABEL: Record<string, string> = {
  claude: 'Claude',
  codex: 'Codex',
  antigravity: 'Antigravity',
  gemini: 'Gemini',
  opencodeGo: 'OpenCode Go',
  kimi: 'Kimi',
  minimax: 'MiniMax',
  grok: 'Grok',
  cursor: 'Cursor',
  copilot: 'Copilot',
  zcode: 'ZCode',
  muse: 'Muse',
  deepseek: 'DeepSeek',
}

export function fingerprint(provider: string, identity: string): string {
  return createHash('sha256').update(`craftar-graph|${provider}|${identity.trim().toLowerCase()}`).digest('hex').slice(0, 12)
}

function clean(v: unknown): string | null {
  if (typeof v !== 'string' || !v.trim() || v.includes('@')) return null
  return maskedLine(v) || null
}

type RawWindow = { usedPercent?: number; windowMinutes?: number; resetsAt?: number } | null | undefined

function windowLabel(key: string, w: NonNullable<RawWindow>): string {
  const m = w.windowMinutes ?? 0
  if (key === 'session') return t('cg.account.window.session')
  if (key === 'fableWeekly') return t('cg.account.window.fableWeek')
  if (m === 10080) return t('cg.account.window.week')
  if (m === 43200 || key === 'monthly') return t('cg.account.window.month')
  if (m > 0 && m % 60 === 0) return `${m / 60}h`
  return key
}

export type SubLimit = { provider: string; label: string; plan: string | null; windows: LimitWindow[]; at: number | null }

export function parseLimits(result: unknown): SubLimit[] {
  const rl = (result as { rateLimits?: Record<string, unknown> } | null)?.rateLimits
  if (!rl || typeof rl !== 'object') return []
  const out: SubLimit[] = []
  for (const [key, raw] of Object.entries(rl)) {
    const v = raw as { provider?: unknown; status?: unknown; planType?: unknown; updatedAt?: unknown } & Record<string, RawWindow>
    if (!v || typeof v !== 'object' || v.status !== 'ok' || typeof v.provider !== 'string') continue
    const windows: LimitWindow[] = []
    for (const wk of ['session', 'weekly', 'fableWeekly', 'monthly']) {
      const w = v[wk]
      if (!w || typeof w !== 'object' || typeof w.usedPercent !== 'number') continue
      windows.push({ label: windowLabel(wk, w), used: Math.max(0, Math.min(100, Math.round(w.usedPercent))), resetsAt: w.resetsAt ? Number(w.resetsAt) : null })
    }
    if (windows.length === 0) continue
    out.push({
      provider: key,
      label: PROVIDER_LABEL[key] ?? key,
      plan: clean(v.planType),
      windows,
      at: typeof v.updatedAt === 'number' && v.updatedAt > 0 ? v.updatedAt : null,
    })
  }
  return out
}

type RawAcc = { id?: unknown; email?: unknown; organizationName?: unknown; organizationUuid?: unknown; planType?: unknown; home?: unknown }
type RawProv = { accounts?: RawAcc[]; activeAccountId?: unknown; systemDefault?: { hasAuth?: unknown; providerAccountId?: unknown } | null; systemDefaultEmail?: unknown }
type RawInactive = { accountId?: unknown; rateLimits?: unknown }
type RawList = {
  claude?: RawProv
  codex?: RawProv
  antigravity?: { currentAccount?: { subject?: unknown; identityKnown?: unknown } | null; accounts?: RawAcc[]; activeAccountId?: unknown } | null
  rateLimits?: Record<string, unknown> & { inactiveClaudeAccounts?: RawInactive[]; inactiveCodexAccounts?: RawInactive[] }
  inactiveClaudeAccounts?: RawInactive[]
  inactiveCodexAccounts?: RawInactive[]
}

function windowsOf(provider: string, rl: unknown): { windows: LimitWindow[]; plan: string | null; note: string | null } {
  if (!rl || typeof rl !== 'object') return { windows: [], plan: null, note: null }
  const v = rl as { status?: unknown; error?: unknown; provider?: unknown }
  const fixed = { ...v, provider: v.provider ?? provider, status: v.status ?? (v.error ? 'error' : 'ok') }
  const lim: SubLimit | undefined = parseLimits({ rateLimits: { [provider]: fixed } })[0]
  const plan = (rl as { planType?: unknown }).planType
  return { windows: lim?.windows ?? [], plan: lim?.plan ?? clean(plan), note: lim ? null : clean(v.error) }
}

function managedKey(provider: string, a: RawAcc): string {
  const identity = typeof a.email === 'string' && a.email ? a.email : typeof a.organizationUuid === 'string' ? `org:${a.organizationUuid}` : `id:${a.id}`
  return fingerprint(provider, identity)
}

function providerLabel(provider: string): string {
  return PROVIDER_LABEL[provider] ?? provider.charAt(0).toUpperCase() + provider.slice(1)
}

function accountLabel(provider: string, key: string, plan: string | null): string {
  // Keys that are not 12 hex chars: <provider>-system, <provider>-current, antigravity-current
  // Give label "<Provider> system" or "<Provider> current", never "<Provider> <provider>-"
  const isHex12 = /^[0-9a-f]{12}$/.test(key)
  let short: string
  if (!isHex12) {
    // Parse suffix from special keys like "claude-system", "antigravity-current"
    if (key.endsWith('-system')) short = 'system'
    else if (key.endsWith('-current')) short = 'current'
    else short = key.slice(0, 6) // fallback
  } else {
    short = key.slice(0, 6)
  }
  const base = `${providerLabel(provider)} ${short}`
  return plan ? `${base}, ${plan}` : base
}

export function collectAccounts(raw: unknown): Account[] {
  const r = (raw ?? {}) as RawList
  const rl = r.rateLimits ?? {}
  const inactive = (list: RawInactive[] | undefined) => new Map((list ?? []).filter((a) => typeof a.accountId === 'string').map((a) => [a.accountId as string, a.rateLimits]))
  const inactiveClaude = inactive(r.inactiveClaudeAccounts ?? rl.inactiveClaudeAccounts)
  const inactiveCodex = inactive(r.inactiveCodexAccounts ?? rl.inactiveCodexAccounts)
  const out: Account[] = []

  const managed = (provider: string, p: RawProv | undefined, others: Map<string, unknown>) => {
    const active = typeof p?.activeAccountId === 'string' ? p.activeAccountId : null
    ;(p?.accounts ?? []).forEach((a) => {
      if (typeof a.id !== 'string' || !a.id) return
      const isActive = a.id === active
      const lim = windowsOf(provider, isActive ? rl[provider] : others.get(a.id))
      const plan = clean(a.planType) ?? lim.plan
      const key = managedKey(provider, a)
      out.push({ key, provider, label: accountLabel(provider, key, plan), active: isActive, plan, windows: lim.windows, note: lim.note })
    })
    const sys = p?.systemDefault
    if (sys?.hasAuth === true) {
      const id = typeof sys.providerAccountId === 'string' && sys.providerAccountId ? sys.providerAccountId : null
      const lim = windowsOf(provider, active ? undefined : rl[provider])
      const key = id ? fingerprint(provider, `acct:${id}`) : `${provider}-system`
      out.push({
        key,
        provider,
        label: accountLabel(provider, key, lim.plan),
        active: !active,
        plan: lim.plan,
        windows: lim.windows,
        note: lim.note,
      })
    }
  }

  managed('claude', r.claude, inactiveClaude)
  // System Claude login (outside Orca's managed accounts)
  if (!(typeof r.claude?.activeAccountId === 'string' && r.claude.activeAccountId) && rl.claude && typeof rl.claude === 'object') {
    const lim = windowsOf('claude', rl.claude)
    if (lim.plan || lim.windows.length > 0) {
      const email = typeof r.claude?.systemDefaultEmail === 'string' && r.claude.systemDefaultEmail ? r.claude.systemDefaultEmail : null
      const key = email ? fingerprint('claude', email) : 'claude-system'
      out.push({ key, provider: 'claude', label: accountLabel('claude', key, lim.plan), active: true, plan: lim.plan, windows: lim.windows, note: lim.note })
    }
  }

  managed('codex', r.codex, inactiveCodex)

  // Antigravity
  const ag = r.antigravity
  const agLim = windowsOf('antigravity', rl.antigravity)
  if (ag && (agLim.windows.length > 0 || ag.currentAccount)) {
    const subject = typeof ag.currentAccount?.subject === 'string' && ag.currentAccount.subject ? ag.currentAccount.subject : null
    const key = subject ? fingerprint('antigravity', subject) : 'antigravity-current'
    out.push({
      key,
      provider: 'antigravity',
      label: accountLabel('antigravity', key, agLim.plan),
      active: true,
      plan: agLim.plan,
      windows: agLim.windows,
      note: agLim.note,
    })
  }

  return out
}
