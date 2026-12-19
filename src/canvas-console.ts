// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/console.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The Canvas's console lines (spec 64 G12, §7.4, §9): the tail of each agent's conversation, read with
// `agent read --id <session> --limit 60`, local only, only while a Canvas is open, masked, kept in memory only.
// Cut from Swarm Graph to the local machine and to Craftar Graph's tree.

import { dropWrappers, maskSecrets, shortCommand, shortPath } from './console'
import type { CliRunner } from './sources'
import type { Tree, TreeAgent } from './types'

/** One console line. `tool`: a tool call; `say`: the agent wrote; `ask`: the agent was asked; `err`: an error. */
export type LogLine = { k: 'tool' | 'say' | 'ask' | 'err'; t: string; d?: string; n?: number; s?: 'bad' | 'run' }

/** One message of a conversation, already masked, for a card's drawer (slice 2). */
export type ConvMessage = { role: 'user' | 'assistant' | 'tool'; text: string; name?: string; state?: string }

export const LOG_LINES = 12

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim()
const cut = (s: string, max = 160): string => (s.length > max ? `${s.slice(0, max - 1)}\u2026` : s)

const SHELL_TOOLS = new Set(['bash', 'shell', 'exec', 'exec_command', 'run_command', 'run_terminal_cmd', 'local_shell', 'powershell'])
/** A tool that runs a command: shown as `$ ...`. */
export const isShellTool = (name: string): boolean => SHELL_TOOLS.has(name.toLowerCase())
/** `mcp__server__tool` reads as `server · tool`. */
export function toolName(name: string): string {
  const m = name.match(/^mcp__(.+?)__(.+)$/)
  return m ? `${m[1].replace(/^claude_ai_/, '')} · ${m[2]}` : name
}

/** What a tool was called on, one masked line. Empty when Orca does not know. */
export function toolDetail(name: string, input: string | null | undefined): string {
  const raw = maskSecrets(String(input ?? ''))
  return cut(isShellTool(name) ? shortCommand(raw) : shortPath(squash(raw)))
}

/** The first meaningful line of a message, without Markdown marks. */
export function sayLine(text: string | null | undefined): string {
  for (const raw of maskSecrets(String(text ?? '')).split(/\r?\n/)) {
    const l = squash(raw.replace(/^[\s>#*\-\u2022|]+/, '').replace(/\*\*|__|`/g, ''))
    if (l.length > 1 && !/^[-=:| ]+$/.test(l)) return cut(shortPath(l))
  }
  return ''
}

/** One action seen in `worktree ps`: the tool, what it was called on, when. */
export type SeenAction = { tool: string; input: string; at: number }
export type RawEntry = { kind?: string; role?: string; text?: string; name?: string; state?: string; tools?: { name?: string }[] | null }

const family = (name: string): string => (isShellTool(name) ? 'shell' : name.toLowerCase().replace(/[^a-z0-9]/g, ''))
/** Service replies that say nothing about the work. */
const NOISE = /^\s*(?:NO_REPLY|\(no content\)|\[Request interrupted.*)\s*$/i

/**
 * The last lines of the console. `entries`: the tail of the conversation (`agent read`: names of tools without their
 * arguments); `seen`: actions caught live in `worktree ps` (with the arguments, but not every one of them); the two are
 * matched from the end by the kind of tool. Actions newer than the reading go last.
 */
export function buildLog(entries: RawEntry[], seen: SeenAction[], readAt: number, max = LOG_LINES): LogLine[] {
  const lines: LogLine[] = []
  const tool = (name: string, state?: string): void => {
    lines.push({ k: 'tool', t: name, ...(state === 'failed' ? { s: 'bad' as const } : state === 'running' ? { s: 'run' as const } : {}) })
  }
  for (const e of entries) {
    if (e.kind === 'tool' && e.name) tool(e.name, e.state)
    else if (e.kind === 'message' || e.kind === 'error') {
      const text = String(e.text ?? '')
      if (text && !NOISE.test(text)) {
        const line = e.role === 'user' ? promptLine(text) : sayLine(text)
        if (line) lines.push({ k: e.kind === 'error' ? 'err' : e.role === 'user' ? 'ask' : 'say', t: line })
      }
      for (const x of e.tools ?? []) if (x?.name) tool(x.name)
    }
  }
  const before = seen.filter((x) => x.at <= readAt)
  let j = before.length - 1
  for (let i = lines.length - 1; i >= 0 && j >= 0; i--) {
    const l = lines[i]
    if (l.k !== 'tool' || family(l.t) !== family(before[j].tool)) continue
    const d = toolDetail(before[j].tool, before[j].input)
    if (d) l.d = d
    j -= 1
  }
  // Nothing in the conversation matched (no transcript, or other tool names): the live actions speak for themselves.
  const rest = lines.some((l) => l.k === 'tool') ? seen.filter((x) => x.at > readAt) : seen
  for (const x of rest) {
    const d = toolDetail(x.tool, x.input)
    lines.push({ k: 'tool', t: x.tool, ...(d ? { d } : {}) })
  }
  return foldLines(lines).slice(-max)
}

/** Equal neighbours become one line with a counter. */
export function foldLines(lines: LogLine[]): LogLine[] {
  const out: LogLine[] = []
  for (const l of lines) {
    const p = out[out.length - 1]
    if (p && p.k === 'tool' && l.k === 'tool' && p.t === l.t && (p.d ?? '') === (l.d ?? '') && (p.s === l.s || !p.s)) {
      p.n = (p.n ?? 1) + 1
      if (l.s) p.s = l.s
      continue
    }
    if (p && p.k === l.k && l.k !== 'tool' && p.t === l.t) continue
    out.push({ ...l })
  }
  return out.map((l) => (l.k === 'tool' ? { ...l, t: maskSecrets(toolName(l.t)) } : l))
}

/**
 * What an agent was asked, in one line: the task out of a dispatched prompt, the subject out of an Orca letter.
 * Empty for Orca's own notes that say nothing about the work ("You have 1 orchestration message...").
 */
export function promptLine(text: string | null | undefined): string {
  const s = dropWrappers(text)
  const i = s.indexOf('=== TASK ===')
  if (i >= 0) return sayLine(s.slice(i + '=== TASK ==='.length))
  if (/^\s*(?:You have \d+ orchestration messages?\b|You are working inside Orca, a multi-agent IDE)/.test(s)) return ''
  if (/^\s*[\u2500\u2014-]+\s*From:/.test(s)) return sayLine(s.match(/(?:^|\n)Subject:\s*(.+)/)?.[1])
  return sayLine(s)
}

/** The conversation as a drawer shows it: every text masked, nothing but role, text, tool name and state. */
export function toMessages(entries: RawEntry[]): ConvMessage[] {
  const out: ConvMessage[] = []
  for (const e of entries) {
    if (e.kind === 'tool' && e.name) {
      out.push({ role: 'tool', text: '', name: maskSecrets(toolName(e.name)), ...(e.state ? { state: String(e.state) } : {}) })
    } else if (e.kind === 'message' || e.kind === 'error') {
      const text = String(e.text ?? '')
      // A person's message without the tags put around pasted text; what an agent wrote stays as it is.
      const shown = e.role === 'user' ? dropWrappers(text).trim() : text
      if (shown && !NOISE.test(text)) out.push({ role: e.role === 'user' ? 'user' : 'assistant', text: shortPath(maskSecrets(shown)) })
      for (const x of e.tools ?? []) if (x?.name) out.push({ role: 'tool', text: '', name: maskSecrets(toolName(x.name)) })
    }
  }
  return out
}

// ---------- in the worker ----------

export const CONSOLE_TIMING = {
  /** Sessions read in one pass and at once; a pass runs this often while a Canvas is open. */
  perPass: 8,
  atOnce: 3,
  passMs: 15_000,
  /** The pause while there are sessions not read even once. */
  firstMs: 1_500,
  /** The same session is not read again sooner. */
  rereadMs: 25_000,
  limit: 60,
  keepSeen: 40,
}

export type CanvasConsolesCtx = {
  run: CliRunner
  tree: () => Tree | null
  /** True only while a Canvas asked for its snapshot recently; the panel never counts. */
  watching: () => boolean
  now?: () => number
  /** false in tests: no timer, passes run only when called. */
  timers?: boolean
}

export type CanvasConsoles = {
  /** Note the live action of each agent of a new tree. */
  observe(tree: Tree, at: number): void
  /** The console lines of every agent of the tree, by agent id. */
  logs(tree: Tree): Record<string, LogLine[]>
  pass(): Promise<number>
  wake(): void
  conversationOf(sessionId: string): { at: number; messages: ConvMessage[] } | null
  prioritize(sessionId: string): void
  dispose(): void
}

type Read = { entries: RawEntry[]; at: number; updatedAt: number | null; ok: boolean }

export function installCanvasConsoles(ctx: CanvasConsolesCtx): CanvasConsoles {
  const now = ctx.now ?? Date.now
  const seen = new Map<string, SeenAction[]>()
  const read = new Map<string, Read>() // by session id
  let first: string | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let busy = false
  let disposed = false

  function observe(tree: Tree, at: number): void {
    const ids = new Set(Object.keys(tree.agents))
    for (const id of seen.keys()) if (!ids.has(id)) seen.delete(id)
    const sessions = new Set(Object.values(tree.agents).map((a) => a.orcaSessionId).filter((s): s is string => !!s))
    for (const s of read.keys()) if (!sessions.has(s)) read.delete(s)
    for (const a of Object.values(tree.agents)) {
      if (!a.tool) continue
      const list = seen.get(a.id) ?? []
      const last = list[list.length - 1]
      if (!last || last.tool !== a.tool || last.input !== (a.toolInput ?? '')) {
        seen.set(a.id, [...list, { tool: a.tool, input: a.toolInput ?? '', at }].slice(-CONSOLE_TIMING.keepSeen))
      }
    }
  }

  function logs(tree: Tree): Record<string, LogLine[]> {
    const out: Record<string, LogLine[]> = {}
    for (const a of Object.values(tree.agents)) {
      const r = a.orcaSessionId ? read.get(a.orcaSessionId) : undefined
      const acts = seen.get(a.id) ?? []
      out[a.id] = r?.entries.length ? buildLog(r.entries, acts, r.at) : buildLog([], acts, 0)
    }
    return out
  }

  /** Who to read now: the prioritized session, then never read, then those that moved since; live before done. */
  function queue(tree: Tree, t: number): TreeAgent[] {
    const due = Object.values(tree.agents)
      .filter((a) => !!a.orcaSessionId)
      .filter((a) => {
        const r = read.get(a.orcaSessionId as string)
        if (!r) return true
        if (t - r.at < CONSOLE_TIMING.rereadMs) return false
        return a.orcaSessionId === first || r.updatedAt !== a.updatedAt
      })
      .sort((a, b) =>
        Number(b.orcaSessionId === first) - Number(a.orcaSessionId === first) ||
        Number(a.state === 'done') - Number(b.state === 'done') ||
        Number(read.has(a.orcaSessionId as string)) - Number(read.has(b.orcaSessionId as string)) ||
        (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    const seenSessions = new Set<string>()
    return due.filter((a) => !seenSessions.has(a.orcaSessionId as string) && !!seenSessions.add(a.orcaSessionId as string)).slice(0, CONSOLE_TIMING.perPass)
  }

  async function pass(): Promise<number> {
    const tree = ctx.tree()
    if (busy || disposed || !tree || !ctx.watching()) return 0
    busy = true
    try {
      const todo = queue(tree, now())
      const next = [...todo]
      await Promise.all(
        Array.from({ length: CONSOLE_TIMING.atOnce }, async () => {
          for (let a = next.shift(); a && !disposed; a = next.shift()) {
            const session = a.orcaSessionId as string
            const at = now()
            if (first === session) first = null
            try {
              const raw = (await ctx.run(['agent', 'read', '--id', session, '--limit', String(CONSOLE_TIMING.limit)], 10_000)) as { entries?: RawEntry[] } | null
              read.set(session, { entries: (raw?.entries ?? []).filter((e) => e && typeof e === 'object'), at, updatedAt: a.updatedAt, ok: true })
            } catch {
              // No transcript (some terminal agents have none): the live actions stay.
              read.set(session, { entries: read.get(session)?.entries ?? [], at, updatedAt: a.updatedAt, ok: false })
            }
          }
        })
      )
      return todo.length
    } finally {
      busy = false
    }
  }

  function schedule(ms: number): void {
    if (disposed || ctx.timers === false) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(async () => {
      timer = null
      if (ctx.watching()) await pass().catch(() => 0)
      const tree = ctx.tree()
      const unread = tree ? Object.values(tree.agents).some((a) => a.orcaSessionId && !read.has(a.orcaSessionId)) : false
      if (ctx.watching()) schedule(unread ? CONSOLE_TIMING.firstMs : CONSOLE_TIMING.passMs)
    }, ms)
    ;(timer as { unref?: () => void }).unref?.()
  }

  return {
    observe,
    logs,
    pass,
    /** A Canvas has just asked: do not wait for the next pass. Without a Canvas nothing is scheduled. */
    wake: () => {
      if (ctx.watching() && !timer) schedule(200)
    },
    conversationOf(sessionId: string) {
      const r = read.get(sessionId)
      return r ? { at: r.at, messages: toMessages(r.entries) } : null
    },
    prioritize(sessionId: string) {
      first = sessionId
      if (ctx.watching() && !timer) schedule(200)
    },
    dispose(): void {
      disposed = true
      if (timer) clearTimeout(timer)
      seen.clear()
      read.clear()
    },
  }
}
