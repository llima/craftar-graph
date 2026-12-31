// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/worker.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Craftar Graph worker: builds a snapshot of the tree by reading from Orca and serves it to the side panel.
// It writes nothing but what the person sends from a Canvas drawer, the text they typed (graph.chat.send) or the answer
// to a question (graph.question.answer: one Esc, then one message), and one empty Canvas file when the person presses
// Open Canvas in a workspace that holds none (graph.canvas.open). It
// runs `terminal switch` on a click. Ported from Swarm Graph, cut to what Craftar Graph needs.

import type { OrcaWorkerApi, Disposable } from 'orca/worker'
import { homedir } from 'node:os'
import type { Tree, RawWorktreeWithPR } from './types'
import { buildTree, liveTree, maskedType } from './model'
import { maskSecrets, maskedLine } from './console'
import { orcaJson } from './json-answer'
import { installCanvasConsoles, type CanvasConsoles, type LogLine } from './canvas-console'
import { findOrcaCli } from './orca-cli'
import {
  makeCliRunner,
  readWorktrees,
  readScreen,
  readTerminals,
  readDispatches,
  switchTerminal,
  ownPluginKey,
  setOwnPluginKey,
  getOwnPluginKey,
  openPanel,
  openEditor,
  checkSendText,
  isRefused, sendToTerminal,
  closeTerminal,
  sendAdmitted,
  type CliRunner,
} from './sources'
import { ALL_RUNS, readRuns, type RunCache, nodeRunFs, type RunFs } from './runs'
import { readAutonomy, nodeAutonomyFs, type AutonomyFs } from './autonomy'
import { costView, type CostView, type CostSession } from './cost'
import { parsePrice } from './price'
import { matchSessions, updateDay, todayTotal, type RawSession, type TokenDay } from './tokens'
import { collectAccounts, type Account } from './accounts'
import { recordSamples, forecastView, type SampleStore } from './forecast'
import { agyDirs, nodeSqliteOpener, readAntigravity, type AgyCache, type OpenAgyDb } from './agy'
import { detectStuck, noteAction, stuckSettings, STUCK_DEFAULTS, type StuckSettings, type TrailStep } from './stuck'
import { fileURLToPath } from 'node:url'
import { readRecord, recordOf, restore, merge, windowStart, TODAY_KEY, type TodayRecord } from './today-store'
import { newTodayMemory, noteStates, buildDigest, todayEntries, type TodayMemory, type Digest, type TodayEntry } from './today'
import { t } from './i18n'
import { readRepoIcons, readBots, readBotAvatar, fetchFavicon, newAvatarCache, newFaviconCache, httpsGet, type RepoRow, type BotRow, type AvatarCache, type FaviconCache, type HttpGet } from './canvas-extras'
import { answerQuestion, isClaude, keyOf } from './answer'
import { readForm } from './question'
import { canvasFile, localRoot } from './open-canvas'
import { orcaDataDir, readOrcaStats, type OrcaStats, type StatsCache } from './orca-stats'
import { isUnknownEngine, type ConversationSource } from './chat'
import { existsSync, realpathSync } from 'node:fs'
import { makeGitRunner, type GitRunner } from './git'
import { readWorktreesWithTargets, type SizeTarget, type WorktreesView } from './worktrees'
import { sizeOf, type WtSize } from './sizes'

/** The Canvas asks every 5 s; it counts as open until 20 s after its last request (a build choice). */
export const CANVAS_WATCH_MS = 20_000

/** Whether a Canvas asked within the last CANVAS_WATCH_MS. */
export function isCanvasOpen(lastAt: number, now: number): boolean {
  return lastAt > 0 && now - lastAt < CANVAS_WATCH_MS
}

export type Snapshot = {
  tree: Tree
  at: number | null
  error: string | null
  today?: { digest: Digest; entries: TodayEntry[] } | null
}

export type { CanvasSnapshot, CanvasExtras } from './canvas-types'
import type { CanvasSnapshot, CanvasExtras } from './canvas-types'

/** Clamps refresh interval: below 10 becomes 10, above 600 becomes 600, non-number becomes 20. */
export function clampRefresh(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 20
  const rounded = Math.round(v)
  if (rounded < 10) return 10
  if (rounded > 600) return 600
  return rounded
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => {
    const t = setTimeout(r, ms)
    ;(t as { unref?: () => void }).unref?.()
  })
}

/** An error's message on one line for a page: masked whole, then cut. */
export function shortError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  return maskedLine(m).slice(0, 200)
}

let runnerOverride: CliRunner | null = null
/** For tests: replace the CLI runner. */
export function setCliRunnerForTests(r: CliRunner | null): void {
  runnerOverride = r
}

let gitOverride: ((allowed: Set<string>) => GitRunner) | null = null
/** For tests: replace git, given the set of folders it may run in. */
export function setGitRunnerForTests(g: ((allowed: Set<string>) => GitRunner) | null): void {
  gitOverride = g
}

let currentRefreshForTests = 20
/** For tests: returns the value the worker last read through clampRefresh. */
export function currentRefreshSecondsForTests(): number {
  return currentRefreshForTests
}

let runFsOverride: RunFs | null = null
/** For tests: replace the filesystem for run handles. */
export function setRunFsForTests(fs: RunFs | null): void {
  runFsOverride = fs
}

let autonomyFsOverride: AutonomyFs | null = null
/** For tests: replace the filesystem for the record of autonomy. */
export function setAutonomyFsForTests(fs: AutonomyFs | null): void {
  autonomyFsOverride = fs
}

let conversations: ConversationSource | null = null
/** For tests: replace the conversation source. */
export function setConversationSourceForTests(source: ConversationSource | null): void {
  conversations = source
}

let homeOverride: string | null = null
let agyOverride: { open: OpenAgyDb | null } | null = null
/** For tests: replace the sqlite opener of Antigravity's conversations. */
export function setAntigravityForTests(v: { open: OpenAgyDb | null } | null): void {
  agyOverride = v
}
/** For tests: replace the home directory. */
export function setHomeForTests(home: string | null): void {
  homeOverride = home
}

let canvasConsolesRef: CanvasConsoles | null = null
export function canvasConsolesForTests(): CanvasConsoles | null { return canvasConsolesRef }

let pollDueRef: number | null = null
/** For tests: when the periodic refresh is due, or null when none is armed. */
export function pollDueForTests(): number | null { return pollDueRef }

let faviconGetterOverride: HttpGet | null = null
/** For tests: replace the favicon getter. */
export function setFaviconGetterForTests(g: HttpGet | null): void {
  faviconGetterOverride = g
}

export default function activate(orca: OrcaWorkerApi): void {
  let disposed = false
  const disposables: Disposable[] = []

  // Set the plugin key from the worker path
  try {
    setOwnPluginKey(ownPluginKey(fileURLToPath(import.meta.url)))
  } catch {
    // Keep the default on error
  }

  // State
  let tree: Tree | null = null
  let treeAt: number | null = null
  let treeError: string | null = null
  let worktreesCache: RawWorktreeWithPR[] = []
  let cost: CostView = { workspaces: [], tasks: [], price: null, money: {}, note: null, error: null }
  let tokensToday: { total: number | null; since: number | null } = { total: null, since: null }
  let refreshing: Promise<void> | null = null
  let pendingRefresh = false
  let lastWatch = 0
  let lastCanvasWatch = 0
  let refreshSeconds = 20
  let craftarRuns = true
  let craftarRunsDir = ALL_RUNS
  const runCache: RunCache = new Map()
  let pricePerMillion = ''
  let cliPath: string | null = null

  // History cache
  let historyCache: RawSession[] | null = null
  let historyCacheAt = 0
  const HISTORY_CACHE_MS = 60_000
  let tokenDay: TokenDay | null = null

  // Account state: cached for 60s, raw never leaves the parsing function
  let accountList: Account[] = []
  let accountError: string | null = null
  let accountCacheAt = 0
  const ACCOUNT_CACHE_MS = 60_000
  let sampleStore: SampleStore = {}

  let stuck: StuckSettings = STUCK_DEFAULTS
  /** Antigravity: counts from its own conversation databases, in memory only. */
  const agyCache: AgyCache = new Map()
  let agyOpen: OpenAgyDb | null | undefined
  let agyError: string | null = null
  /** Each agent's recent actions, in memory only, for the going in circles signal. */
  const trails = new Map<string, { steps: TrailStep[]; last: string | null }>()
  /** Today memory: finished agents. Its entries and its start are also kept on disk, under one key (today-store.ts). */
  let todayMem: TodayMemory | null = null
  /** What was stored before this start, read once; a damaged record is dropped. */
  let stored: TodayRecord | null = null
  const reading = (async () => {
    try { stored = readRecord(await orca.storage.get(TODAY_KEY), Date.now()) } catch { stored = null }
  })()
  /** Writes Today when it changed, not more than once in TODAY_WRITE_MS. */
  const TODAY_WRITE_MS = 5_000
  let written = ''
  let lastWrite = 0
  let writeTimer: ReturnType<typeof setTimeout> | null = null
  async function writeToday(): Promise<void> {
    writeTimer = null
    const now = Date.now()
    const today = todayMem && tree ? todayEntriesNow(now) : null
    if (!todayMem || !today) return
    const rec = recordOf(todayMem.since, today, now)
    const json = JSON.stringify(rec)
    if (json === written) return
    written = json
    lastWrite = now
    try { await orca.storage.set(TODAY_KEY, rec) } catch { written = '' }
  }
  function scheduleToday(): void {
    if (writeTimer) return
    writeTimer = setTimeout(() => void writeToday(), Math.max(0, lastWrite + TODAY_WRITE_MS - Date.now()))
    ;(writeTimer as { unref?: () => void }).unref?.()
  }

  // Canvas extras state: repo icons, bots, favicons, avatars
  const faviconCache: FaviconCache = newFaviconCache()
  const avatarCache: AvatarCache = newAvatarCache()
  let lastExtrasAt = 0
  let orcaStats: OrcaStats | null = null
  const statsCache: StatsCache = new Map()
  let lastRepoRows: RepoRow[] = []
  let lastBotRows: BotRow[] = []
  let lastAgentTokens: Record<string, number> = {}

  // Each read starts several processes of Orca's CLI, so those that events ask for keep a distance: 2 s while someone
  // looks, refreshSeconds with both closed, where only Today and the stuck rule need them.
  const EVENT_QUIET_MS = 500
  const EVENT_GAP_MS = 2_000
  let eventSince: number | null = null // the first event since the last read started
  let lastReadAt = 0
  let eventTimer: ReturnType<typeof setTimeout> | null = null
  let pollTimer: ReturnType<typeof setTimeout> | null = null

  const getHome = (): string => homeOverride ?? homedir()

  async function loadSettings(): Promise<void> {
    try {
      const s = (await orca.settings.get()) as Record<string, unknown>
      refreshSeconds = clampRefresh(s.refreshSeconds)
      currentRefreshForTests = refreshSeconds
      craftarRuns = s.craftarRuns !== false
      craftarRunsDir = typeof s.craftarRunsDir === 'string' && s.craftarRunsDir.trim() ? s.craftarRunsDir.trim() : ALL_RUNS
      pricePerMillion = typeof s.pricePerMillion === 'string' ? s.pricePerMillion.trim() : ''
      cliPath = findOrcaCli(typeof s.orcaCli === 'string' ? s.orcaCli : '', process.env.PATH ?? '')
      stuck = stuckSettings(s)
    } catch {
      // Settings unavailable: defaults stand.
    }
  }

  const run: CliRunner = async (args, t) => {
    if (runnerOverride) return runnerOverride(args, t)
    return makeCliRunner(() => cliPath)(args, t)
  }

  async function doRefresh(): Promise<void> {
    // A read covers the events before it
    if (eventTimer) clearTimeout(eventTimer)
    eventTimer = null
    eventSince = null
    lastReadAt = Date.now()
    await loadSettings()
    const now = Date.now()

    // Read history (cached for 60s)
    let sessions: RawSession[] | null = null
    if (now - historyCacheAt < HISTORY_CACHE_MS && historyCache !== null) {
      sessions = historyCache
    } else {
      try {
        const result = (await orca.host.call('agent.listSessions', { limit: 200 })) as { sessions?: RawSession[] }
        sessions = result.sessions ?? []
        // Antigravity does not write its tokens to Orca's history: add the counts from its own databases.
        if (agyOpen === undefined) agyOpen = agyOverride ? agyOverride.open : await nodeSqliteOpener()
        if (agyOpen) {
          const agy = readAntigravity(agyDirs(getHome()), agyOpen, agyCache, now)
          sessions = [...sessions, ...agy.sessions]
          agyError = agy.error
        } else {
          agyError = null
        }
        historyCache = sessions
        historyCacheAt = now
      } catch (e) {
        orca.log('history: failed to read sessions')
        sessions = null
        historyCache = null
      }
    }

    // Update token day baseline
    if (sessions) {
      const { day, changed } = updateDay(tokenDay, sessions, now)
      if (changed) tokenDay = day
      tokensToday = todayTotal(day, sessions)
    } else {
      tokensToday = { total: null, since: null }
    }

    try {
      const [worktrees, terminals, dispatches] = await Promise.all([
        readWorktrees(run),
        readTerminals(run),
        readDispatches(run).catch(() => []), // Failed dispatches count as none, not as failure
      ])

      const runs = craftarRuns ? readRuns(craftarRunsDir, getHome(), runFsOverride ?? nodeRunFs, runCache) : []

      tree = buildTree({
        worktrees, terminals, dispatches, runs,
        ...(craftarRuns ? { autonomyOf: (workspace: string, name: string) => readAutonomy(workspace, name, now, autonomyFsOverride ?? nodeAutonomyFs) } : {}),
      })
      for (const a of Object.values(tree.agents)) a.stuck = detectStuck(a, now, stuck, noteAction(trails, a, now))
      for (const id of [...trails.keys()]) if (!tree.agents[id]) trails.delete(id)
      // Update Today memory: note state changes (working/waiting to done is a finish)
      if (!todayMem) {
        await reading
        todayMem = newTodayMemory(now)
        if (stored) restore(todayMem, stored)
      }
      noteStates(todayMem, tree, now)
      scheduleToday()
      consoles.observe(tree, now)
      worktreesCache = worktrees as RawWorktreeWithPR[]
      treeAt = now
      treeError = null

      // Build cost view
      const price = parsePrice(pricePerMillion)
      const costSessions: CostSession[] | null = sessions
        ? sessions.map((s) => ({ sessionId: s.sessionId, workspaceId: s.workspaceId, totalTokens: s.totalTokens }))
        : null

      // Build agent tokens from matched sessions
      const agentTokens: Record<string, number> = {}
      if (sessions && tree) {
        const matched = matchSessions(Object.values(tree.agents), sessions)
        for (const [agentId, session] of matched) {
          agentTokens[agentId] = session.totalTokens
        }
      }
      lastAgentTokens = agentTokens

      cost = costView({
        tree: tree ?? { projects: [], agents: {} },
        worktrees: worktreesCache,
        sessions: costSessions,
        agentTokens,
        price,
        note: agyError,
      })
    } catch (e) {
      // Keep last tree on error, set error message
      treeError = shortError(e)
    }

    // Read accounts (cached for 60s), raw answer never leaves the parsing function
    if (now - accountCacheAt >= ACCOUNT_CACHE_MS) {
      try {
        const raw = await run(['account', 'list'], 10_000)
        // Parse immediately, raw is not stored or logged
        accountList = collectAccounts(raw)
        accountError = null
        accountCacheAt = now
        // Update samples for forecast
        const { store, changed } = recordSamples(sampleStore, accountList, now)
        if (changed) sampleStore = store
      } catch (e) {
        accountError = shortError(e)
      }
    }

    orca.panels.post('graph.changed', {})
  }

  /** One read at a time: concurrent calls share the in-flight promise, with one more pending at most. */
  function refresh(): Promise<void> {
    if (refreshing) {
      pendingRefresh = true
      return refreshing
    }

    refreshing = doRefresh().finally(() => {
      refreshing = null
      if (pendingRefresh && !disposed) {
        pendingRefresh = false
        void refresh()
      }
    })

    return refreshing
  }

  const isCanvasWatching = (): boolean => isCanvasOpen(lastCanvasWatch, Date.now())

  const isWatching = (): boolean => (Date.now() - lastWatch < 2 * refreshSeconds * 1000) || isCanvasWatching()

  const consoles = installCanvasConsoles({ run, tree: () => tree, watching: isCanvasWatching })
  canvasConsolesRef = consoles

  function schedulePoll(): void {
    if (disposed || !isWatching()) return
    if (pollTimer) clearTimeout(pollTimer)
    pollDueRef = Date.now() + refreshSeconds * 1000
    pollTimer = setTimeout(async () => {
      pollTimer = null
      pollDueRef = null
      if (!disposed && isWatching()) {
        await refresh()
        schedulePoll()
      }
    }, refreshSeconds * 1000)
    ;(pollTimer as { unref?: () => void }).unref?.()
  }

  /** Builds the Today section from memory, used by both graph.snapshot and graph.canvas. */
  function buildTodaySection(): { digest: Digest; entries: TodayEntry[] } | undefined {
    if (!todayMem || !tree) return undefined
    const now = Date.now()
    return {
      digest: buildDigest({ tree, tokensToday, accounts: accountList, since: windowStart(todayMem.since, now) }),
      entries: todayEntriesNow(now),
    }
  }

  /** Today's entries: what the worker sees, with what was stored before it started, each once. */
  function todayEntriesNow(now: number): TodayEntry[] {
    const own = todayEntries({ tree: tree!, mem: todayMem!, accounts: accountList, now })
    return stored ? merge(own, stored.entries, now, new Set(Object.keys(tree!.agents))) : own
  }

  // Panel handlers
  disposables.push(
    orca.panels.handle('graph.snapshot', async (input) => {
      const inp = (input ?? {}) as { fresh?: boolean; watching?: boolean; opened?: boolean }
      const opens = inp.watching !== false && (inp.opened === true || !isWatching())
      if (inp.watching !== false) {
        lastWatch = Date.now()
        schedulePoll()
      }

      await readFor(inp.fresh === true, opens)

      // Build Today section from memory and what was stored of it (today-store.ts); null when there is none (undefined is not JSON to Orca)
      const today = buildTodaySection() ?? null

      return orcaJson({
        tree: tree ? liveTree(tree) : { projects: [], agents: {} },
        at: treeAt,
        error: treeError,
        today,
      } as Snapshot, orca.log, 'graph.snapshot')
    })
  )

  // A handler whose every answer goes through orcaJson, as the panel's and the Canvas's own do
  const handleJson = (name: string, answer: (input: unknown) => Promise<unknown>) =>
    orca.panels.handle(name, async (input) => orcaJson(await answer(input), orca.log, name))

  disposables.push(
    orca.panels.handle('graph.canvas', async (input) => {
      const inp = (input ?? {}) as { fresh?: boolean }
      const opens = !isWatching()
      lastCanvasWatch = Date.now()
      // The Canvas asks every 5 s: arm the periodic refresh only when none is pending, never push it back
      if (!pollTimer) schedulePoll()
      await readFor(inp.fresh === true, opens)
      consoles.wake()
      const tr = tree ?? { projects: [], agents: {} }
      const now = Date.now()

      // Read repo list and bot list once per refreshSeconds, only while the Canvas is open
      if (now - lastExtrasAt >= refreshSeconds * 1000) {
        lastExtrasAt = now
        orcaStats = await readOrcaStats(orcaDataDir(getHome(), process.platform, homeOverride === null ? process.env : {}), statsCache, now)
        // Read repo list (a failure keeps the previous rows)
        try {
          // Spec 64 §5.2: only a row matched to a drawn project is kept, even in memory
          const shown = new Set((tree?.projects ?? []).map((p) => p.name))
          lastRepoRows = (await readRepoIcons(run)).filter((r) => shown.has(maskSecrets(r.displayName)))
        } catch {
          // Keep previous rows
        }
        // Read bot list (a failure keeps the previous rows)
        try {
          lastBotRows = await readBots(run)
        } catch {
          // Keep previous rows
        }
        // Start favicon downloads for each repo whose repoIcon.source is 'favicon' (do not await)
        const getter = faviconGetterOverride ?? httpsGet
        // For every project the Canvas or its Groups pane lists, also with no live agent (the user, 2026-12-19): not one that only holds a bot
        const drawn = new Set((tree?.projects ?? []).filter((p) => p.worktrees.some((wt) => !wt.bot)).map((p) => p.name))
        for (const row of lastRepoRows) {
          if (!drawn.has(maskSecrets(row.displayName))) continue // spec 64 §5.2: only the icon of a project listed there
          if (row.repoIcon && row.repoIcon.source === 'favicon') {
            void fetchFavicon(row.repoIcon.src, getter, faviconCache)
          }
        }
      }

      // Build extras
      const bots: CanvasExtras['bots'] = lastBotRows.map((b) => ({
        id: b.id,
        name: maskSecrets(b.name),
        agent: maskedType(b.agent),
        paused: b.paused,
        chats: b.chats,
        avatar: readBotAvatar(getHome(), b.name, avatarCache),
      }))

      const projects: CanvasExtras['projects'] = {}
      const drawnNames = new Set(tr.projects.map((p) => p.name))
      for (const row of lastRepoRows) {
        const name = maskSecrets(row.displayName)
        if (!drawnNames.has(name)) continue // only the matched frame keeps the fields (spec 64 §5.2)
        let icon: string | null = null
        if (row.repoIcon) {
          if (row.repoIcon.source === 'favicon') {
            // Get from cache (may be null if not yet downloaded or failed)
            icon = faviconCache.get(row.repoIcon.src) ?? null
          } else if (row.repoIcon.src.startsWith('data:image/')) {
            // A data: image that is not a favicon
            icon = row.repoIcon.src
          }
        }
        projects[name] = { color: row.badgeColor, icon }
      }

      const extras: CanvasExtras = { bots, projects, tokens: lastAgentTokens }

      // Build Today section from memory, using the same helper as graph.snapshot
      const today = buildTodaySection() ?? null

      return orcaJson({
        tree: tr, at: treeAt, error: treeError, tokensToday,
        accounts: { list: accountList, forecast: accountList.length > 0 ? forecastView(sampleStore, accountList, Date.now()) : null, error: accountError },
        cost,
        logs: consoles.logs(tr),
        extras,
        today,
        orca: orcaStats,
      } as CanvasSnapshot, orca.log, 'graph.canvas')
    })
  )

  disposables.push(
    handleJson('graph.open', async (input) => {
      const inp = input as { id: string } | undefined
      // Find the agent in current tree; never refresh, never re-read tree
      if (!tree) {
        return { ok: false, message: t('cg.worker.noTree') }
      }

      if (!inp || typeof inp.id !== 'string') {
        return { ok: false, message: t('cg.worker.invalidInput') }
      }

      const agent = tree.agents[inp.id]
      if (!agent) {
        return { ok: false, message: t('cg.worker.agentNotFound') }
      }

      if (!agent.handle) {
        return { ok: false, message: t('cg.worker.noHandle') }
      }

      // A chat session without a terminal tab: its handle is orca_session_id:..., not term_...
      if (!agent.handle.startsWith('term_')) {
        return { ok: false, message: t('cg.worker.chatSession') }
      }

      try {
        await switchTerminal(run, agent.handle)
        return { ok: true }
      } catch (e) {
        return { ok: false, message: shortError(e) }
      }
    })
  )

  disposables.push(
    handleJson('graph.chat.read', async (input) => {
      // Validate tree is loaded
      if (!tree) {
        return { ok: false, message: t('cg.worker.noTree') }
      }

      // Validate input
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return { ok: false, message: t('cg.worker.invalidInput') }
      }
      const inp = input as Record<string, unknown>
      if (typeof inp.id !== 'string') {
        return { ok: false, message: t('cg.worker.invalidInput') }
      }
      const id = inp.id

      // Find agent in current tree only
      const agent = tree.agents[id]
      if (!agent) {
        return { ok: false, message: t('cg.worker.agentNotFound') }
      }

      // A drawer opened on another session than the card's now gets nothing of the new one
      if (inp.session !== undefined && inp.session !== (agent.orcaSessionId ?? null)) {
        return { ok: false, message: t('cg.chat.moved') }
      }
      if (!agent.orcaSessionId) {
        return { ok: false, message: t('cg.chat.noConversation') }
      }

      // What the Canvas console already read, in memory (a test may put its own source in its place)
      const source: ConversationSource = conversations ?? consoles

      // Prioritize the session once
      source.prioritize(agent.orcaSessionId)

      // Get the conversation from memory
      const conv = source.conversationOf(agent.orcaSessionId)
      if (!conv) {
        return { ok: true, at: null, messages: [] }
      }

      // Mask secrets in each message
      const messages = conv.messages.map((m) => ({
        role: m.role,
        text: maskSecrets(m.text),
        ...(m.name !== undefined ? { name: maskSecrets(m.name) } : {}),
        ...(m.state !== undefined ? { state: maskSecrets(String(m.state)) } : {}),
      }))

      return { ok: true, at: conv.at, messages }
    })
  )

  // The form of the question a terminal agent has open, read from its screen while its drawer is open. null: not a form
  // this plugin can answer, and the drawer shows the question's text only
  disposables.push(
    handleJson('graph.question.read', async (input) => {
      const inp = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
      const agent = typeof inp.id === 'string' ? tree?.agents[inp.id] : undefined
      if (!agent?.handle?.startsWith('term_') || !agent.asks || !isClaude(agent) || inp.shown !== agent.handle || inp.shownSession !== (agent.orcaSessionId ?? null)) {
        return { ok: true, form: null }
      }
      const raw = worktreesCache.flatMap((w) => w.agents ?? []).find((a) => a.paneKey === agent.id)
      try {
        const form = raw ? readForm(await readScreen(run, agent.handle), raw) : null
        if (!raw || !form) return { ok: true, form: null }
        const questions = form.questions.map((q) => ({
          header: maskSecrets(q.header),
          question: maskSecrets(q.question),
          options: q.options.map((o) => ({ label: maskSecrets(o.label), description: maskSecrets(o.description) })),
          multi: q.multi,
        }))
        return { ok: true, form: { key: keyOf(form, raw), askedAt: raw.stateStartedAt ?? null, questions } }
      } catch {
        return { ok: true, form: null }
      }
    })
  )

  // One send in flight per agent id
  const sendingTo = new Set<string>()

  disposables.push(
    handleJson('graph.question.answer', async (input) => {
      const inp = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
      const agent = typeof inp.id === 'string' ? tree?.agents[inp.id] : undefined
      if (!agent?.handle?.startsWith('term_') || !isClaude(agent)) return { ok: false, message: t('cg.chat.notRecognized') }
      // The target is the tree's; the drawer only names the one it was opened on
      if (inp.shown !== agent.handle || !('shownSession' in inp) || inp.shownSession !== (agent.orcaSessionId ?? null)) {
        return { ok: false, message: t('cg.chat.moved') }
      }
      if (sendingTo.has(agent.id)) return { ok: false, message: t('cg.chat.busy') }
      sendingTo.add(agent.id)
      try {
        const r = await answerQuestion(run, { id: agent.id, handle: agent.handle, session: agent.orcaSessionId ?? null }, inp.key, inp.answers)
        if (r.ok) return { ok: true }
        return { ok: false, message: t(r.why), ...(r.closed ? { closed: true } : {}), ...(r.unconfirmed ? { unconfirmed: true } : {}) }
      } finally {
        sendingTo.delete(agent.id)
      }
    })
  )

  // A drawer's Close terminal, on the person's second press: one terminal agent's terminal and its tab, after a fresh
  // read shows the same agent there and Orca still lists its handle (Orca answers ok for a handle already closed)
  const closingNow = new Set<string>()
  disposables.push(
    handleJson('graph.agent.close', async (input) => {
      if (!tree) return { ok: false, message: t('cg.worker.noTree') }
      if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, message: t('cg.worker.invalidInput') }
      const inp = input as Record<string, unknown>
      if (typeof inp.id !== 'string') return { ok: false, message: t('cg.worker.invalidInput') }
      const id = inp.id
      const agent = tree.agents[id]
      const handle = agent?.handle
      if (!agent || typeof handle !== 'string' || !handle.startsWith('term_')) return { ok: false, message: t('cg.close.noAgent') }
      // The target is the tree's, and only when the drawer shows that same handle and session
      if (inp.shown !== handle || !('shownSession' in inp) || inp.shownSession !== (agent.orcaSessionId ?? null)) {
        return { ok: false, message: t('cg.chat.moved') }
      }
      if (closingNow.has(id) || sendingTo.has(id)) return { ok: false, message: t('cg.close.busy') }
      closingNow.add(id)
      try {
        let fresh: Awaited<ReturnType<typeof readWorktrees>>
        let terminals: Awaited<ReturnType<typeof readTerminals>>
        try {
          fresh = await readWorktrees(run)
          terminals = await readTerminals(run)
        } catch {
          return { ok: false, message: t('cg.close.checkFailed') }
        }
        const home = fresh.find((w) => (w.agents ?? []).some((a) => a.paneKey === id))
        const there = home?.agents?.find((a) => a.paneKey === id)
        // A terminal on this computer only (where Orca lets a plugin close one elsewhere was not measured), never a bot's
        if (!home || (home.hostId ?? 'local') !== 'local' || home.bot || !there || there.hasLivePty === false || there.address !== handle || (there.orcaSessionId ?? null) !== (agent.orcaSessionId ?? null) || !terminals.some((x) => x.handle === handle)) {
          return { ok: false, message: t('cg.close.gone') }
        }
        try {
          await closeTerminal(run, handle)
        } catch (e) {
          // An answer from Orca is a refusal; none at all (a time limit, a crash) leaves it unknown
          if (typeof (e as { code?: unknown } | null)?.code !== 'string') return { ok: false, message: t('cg.close.notConfirmed') }
          return { ok: false, message: t('cg.close.refused', { why: shortError(e) }) }
        }
        void refresh()
        return { ok: true }
      } finally {
        closingNow.delete(id)
      }
    })
  )

  disposables.push(
    handleJson('graph.chat.send', async (input) => {
      // Validate tree is loaded
      if (!tree) {
        return { ok: false, message: t('cg.worker.noTree') }
      }

      // Validate input
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return { ok: false, message: t('cg.worker.invalidInput') }
      }
      const inp = input as Record<string, unknown>
      if (typeof inp.id !== 'string') {
        return { ok: false, message: t('cg.worker.invalidInput') }
      }
      const id = inp.id

      // Validate text
      const text = inp.text
      const reason = checkSendText(text)
      if (reason !== null) {
        return { ok: false, message: t(reason) }
      }

      // Find agent in current tree only (never refresh, never use handle/session from input)
      const agent = tree.agents[id]
      if (!agent || !agent.handle) {
        return { ok: false, message: t('cg.worker.agentNotFound') }
      }

      // Determine kind from handle
      const handle = agent.handle
      const isTerminal = handle.startsWith('term_')
      const isChat = handle.startsWith('orca_session_id:')

      if (!isTerminal && !isChat) {
        return { ok: false, message: t('cg.worker.agentNotFound') }
      }

      // Replying in a chat waits until agent send's --id form is measured in Orca (user's ruling, 2026-12-18)
      if (isChat) {
        return { ok: false, message: t('cg.chat.chatNotYet') }
      }

      // A terminal agent whose agentType is empty or unknown is not recognized
      if (isTerminal && isUnknownEngine(agent.agentType)) {
        return { ok: false, message: t('cg.chat.notRecognized') }
      }

      // The drawer names the handle and the Orca session it was opened on; a send that names none, or another than
      // the tree's, sends nothing.
      // The target is still the tree's, never the input's.
      if (inp.shown !== handle || !('shownSession' in inp) || inp.shownSession !== (agent.orcaSessionId ?? null)) {
        return { ok: false, message: t('cg.chat.moved') }
      }

      // One send in flight per agent id, and none while its terminal is being closed
      if (sendingTo.has(id) || closingNow.has(id)) {
        return { ok: false, message: t('cg.chat.busy') }
      }

      // A form the allow list would refuse is said before anything runs, not after as "Not confirmed"
      if (!sendAdmitted(handle, text as string)) {
        return { ok: false, message: t('cg.chat.notAdmitted') }
      }

      sendingTo.add(id)
      try {
        // Typed text with --enter reaches a shell if the agent has left its terminal since the last refresh: read
        // worktree ps again just before, and send only while the same agent is still there and recognized
        const kept = worktreesCache.flatMap((w) => w.agents ?? []).find((a) => a.paneKey === id)
        let fresh: Awaited<ReturnType<typeof readWorktrees>>
        try {
          fresh = await readWorktrees(run)
        } catch {
          return { ok: false, message: t('cg.chat.checkFailed') }
        }
        const now = fresh.flatMap((w) => w.agents ?? []).find((a) => a.paneKey === id)
        if (
          !now ||
          now.hasLivePty === false ||
          now.address !== handle ||
          (now.orcaSessionId ?? null) !== (agent.orcaSessionId ?? null) ||
          isUnknownEngine(now.agentType) ||
          now.agentType !== kept?.agentType || maskedType(now.agentType!) !== agent.agentType
        ) {
          return { ok: false, message: t('cg.chat.agentGone') }
        }
        try {
          await sendToTerminal(run, handle, text as string)
          return { ok: true }
        } catch (e) {
          // It may have arrived: the drawer holds its Send on this mark. An error Orca answers counts too: nothing says
          // whether it came before or after the text was typed
          return { ok: false, unconfirmed: true, message: t(isRefused(e) ? 'cg.chat.refused' : 'cg.chat.notConfirmed') }
        }
      } finally {
        sendingTo.delete(id)
      }
    })
  )

  // The panel's Open Canvas, the one place a file is written. A second press while one runs gets the same answer
  let openingCanvas: Promise<{ ok: boolean; message?: string }> | null = null
  async function openCanvas(): Promise<{ ok: boolean; message?: string }> {
    let file: string
    try {
      const focused = await orca.host.call('workspace.readContext')
      const root = focused ? localRoot(await readWorktrees(run), focused.workspaceId) : null
      if (!root) return { ok: false, message: t('cg.canvasOpen.noWorkspace') }
      file = canvasFile(root)
    } catch {
      return { ok: false, message: t('cg.canvasOpen.noWorkspace') }
    }
    try {
      await openEditor(run, getOwnPluginKey(), file)
      return { ok: true }
    } catch {
      return { ok: false, message: t('cg.canvasOpen.notShown') }
    }
  }
  disposables.push(
    handleJson('graph.canvas.open', () => (openingCanvas ??= openCanvas().finally(() => { openingCanvas = null })))
  )

  // The Worktrees tab: read when the person opens it or presses Read again there, never on a timer; one read at a time,
  // and its answer kept nowhere but in the panel's page. Git runs only in folders Orca gave or git listed for them.
  let readingWorktrees: Promise<WorktreesView | { error: string }> | null = null
  // The last read's folders to size, kept in memory for its sizes only: the page names a read, never a path
  let worktreeRead = 0
  let sizeTargets: { read: number; targets: SizeTarget[] } | null = null
  let sizing: { read: number; answer: Promise<unknown> } | null = null
  async function worktreesNow(): Promise<WorktreesView | { error: string }> {
    try {
      const allowed = new Set<string>()
      const git = gitOverride ? gitOverride(allowed) : makeGitRunner({ allowed: (p) => allowed.has(p) })
      const orcaRows = await readWorktrees(run)
      const real = (p: string) => { try { return realpathSync(p) } catch { return p } }
      const { view, targets } = await readWorktreesWithTargets({ git, allowed, orca: orcaRows, now: Date.now(), exists: existsSync, platform: process.platform, real })
      const read = ++worktreeRead
      sizeTargets = { read, targets }
      return { ...view, read }
    } catch {
      return { error: t('cg.wt.failed') }
    }
  }

  /** The sizes of the last read's rows, two worktrees at a time, by lstat only; asked by the page after the rows show. */
  async function sizesOf(read: number): Promise<unknown> {
    const at = sizeTargets
    if (!at || at.read !== read) return { stale: true }
    const sizes: Record<string, WtSize> = {}
    const queue = [...at.targets]
    const one = async (): Promise<void> => {
      for (let x = queue.shift(); x; x = queue.shift()) {
        if (disposed || sizeTargets?.read !== read) return
        const s = x.missing ? { bytes: 0, cut: false, nodeModules: false } : await sizeOf(x.path, { skip: x.skip })
        // Said when other worktrees inside it were left out (a main checkout's .git always is)
        sizes[x.id] = { ...s, skipped: x.skip.some((p) => !/[\\/]\.git$/.test(p)), ...(x.missing ? { gone: true } : {}) }
      }
    }
    await Promise.all([one(), one()])
    if (sizeTargets?.read !== read) return { stale: true }
    return { read, sizes }
  }
  disposables.push(
    handleJson('graph.worktrees', () => (readingWorktrees ??= worktreesNow().finally(() => { readingWorktrees = null })))
  )
  disposables.push(
    handleJson('graph.worktrees.sizes', (input) => {
      const read = (input as { read?: unknown } | null)?.read
      if (typeof read !== 'number' || !sizeTargets || sizeTargets.read !== read) return Promise.resolve({ stale: true })
      if (sizing?.read !== read) sizing = { read, answer: sizesOf(read) }
      return sizing.answer
    })
  )

  // Event handlers
  /** Arms the one read that events wait for, at the pace of now: later events never push it back. */
  function armEventRead(): void {
    if (disposed || eventSince === null) return
    const gap = isWatching() ? EVENT_GAP_MS : refreshSeconds * 1000
    if (eventTimer) clearTimeout(eventTimer)
    eventTimer = setTimeout(() => void refresh(), Math.max(0, Math.max(eventSince + EVENT_QUIET_MS, lastReadAt + gap) - Date.now()))
    ;(eventTimer as { unref?: () => void }).unref?.()
  }

  function onEvent(): void {
    if (eventSince !== null) return
    eventSince = Date.now()
    armEventRead()
  }

  /**
   * The read a view's request needs. One that opens never shows an old tree, and from then on events are read at the open
   * pace. A later one starts none, also with no tree yet: each read posts graph.changed, which makes the panel ask again.
   */
  async function readFor(fresh: boolean, opens: boolean): Promise<void> {
    if (fresh) return refresh()
    if (opens) armEventRead()
    if (lastReadAt === 0 || (opens && Date.now() - (treeAt ?? 0) > EVENT_GAP_MS)) await (refreshing ?? refresh())
    else if (!tree) await refreshing
  }

  disposables.push(orca.events.on('agent.status.changed', onEvent))
  disposables.push(orca.events.on('workspace.created', onEvent))
  disposables.push(orca.events.on('workspace.removed', onEvent))

  // Load settings at startup (for the clamped refresh interval to be known early)
  // This is synchronous from mountWorker's perspective since we schedule it immediately.
  loadSettings().catch(() => { /* ignore */ })

  // Commands
  disposables.push(
    orca.commands.register('craftar-graph.refresh', async () => {
      await refresh()
      const count = tree ? Object.keys(tree.agents).length : 0
      return t('cg.worker.refreshed', { n: count })
    })
  )

  disposables.push(
    orca.commands.register('craftar-graph.open', async () => {
      try {
        await openPanel(run, getOwnPluginKey())
        return 'opened'
      } catch {
        orca.log('open: could not open the panel')
        return undefined
      }
    })
  )

  // Dispose handler
  disposeHandlers.push(() => {
    disposed = true
    // A change not yet written is written now, so that an update or a restart loses none of Today
    if (writeTimer) { clearTimeout(writeTimer); void writeToday() }
    if (eventTimer) clearTimeout(eventTimer)
    if (pollTimer) clearTimeout(pollTimer)
    consoles.dispose()
    canvasConsolesRef = null
    for (const d of disposables) d.dispose()
  })
}

const disposeHandlers: (() => void)[] = []

export function deactivate(): void {
  while (disposeHandlers.length) disposeHandlers.pop()?.()
}
