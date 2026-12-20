// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/sources.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Orca CLI runner with an allow list: reads, three calls that only change what Orca shows and what the drawer sends on the person's click: a message, and the Esc that closes the question it answers (spec 64 G14). Cut from Swarm Graph to only the commands Craftar Graph uses.

import { execFile } from 'node:child_process'
import { isAbsolute } from 'node:path'
import type { RawWorktree, RawDispatch, RawTerminal } from './types'
import { t } from './i18n'
import { checkSendText, SEND_TEXT_MAX } from './send-text'

export { SEND_TEXT_MAX, checkSendText } from './send-text'

export type CliRunner = (args: string[], timeoutMs: number) => Promise<unknown>

// Plugin key: identifies this plugin in Orca's plugin system.
const PLUGIN_KEY_RE = /^(local|[a-z0-9-]+)\.craftar-graph$/

/** Extract the plugin key from an installed plugin path, or return the development key. */
export function ownPluginKey(workerPath: string): string {
  // Pattern: .../plugins/<publisher>.craftar-graph/<64 hex>/..., with either separator: Windows gives backslashes
  const match = workerPath.match(/[\\/]plugins[\\/]([a-z0-9-]+\.craftar-graph)[\\/][a-f0-9]{64}[\\/]/)
  if (match) return match[1]
  return 'local.craftar-graph'
}

let currentPluginKey = 'local.craftar-graph'

/** Set the current plugin key. Only accepts keys matching the craftar-graph pattern. */
export function setOwnPluginKey(key: string): void {
  if (!PLUGIN_KEY_RE.test(key)) {
    throw new Error(`invalid plugin key: ${key}`)
  }
  currentPluginKey = key
}

/** Get the current plugin key. */
export function getOwnPluginKey(): string {
  return currentPluginKey
}

/** Terminal handle pattern: term_ followed by alphanumerics, underscores and hyphens. */
const TERM_HANDLE_RE = /^term_[A-Za-z0-9_-]+$/
/** An absolute path that ends in .cgcanvas, with no control character. */
const isCanvasPath = (p: string | undefined): boolean => p !== undefined && isAbsolute(p) && p.endsWith('.cgcanvas') && !/[\u0000-\u001f\u007f]/.test(p)
/** The one key the plugin sends by itself: the Esc that closes a question. */
const ESC = '\u001b'
/** A session id: starts with a letter or digit, then letters, digits, _ . : -, at most 200. */
const SESSION_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/

/**
 * Validates that args match the allow list: all reads but terminal switch, plugin open and the two forms of terminal send. Throws if not allowed.
 * Allowed commands:
 *   worktree ps [--limit <digits>]
 *   terminal list [--limit <digits>] [--include-visual-layouts]
 *   orchestration worker-list [--full] [--limit <digits>]
 *   account list (no flags)
 *   terminal switch --terminal <handle> (handle must match pattern, nothing else)
 *   agent read --id <session> --limit <1..100> (the Canvas's console lines, spec 64 G12), local only
 *   repo list (no flags, spec 64 G19)
 *   bot list (no flags, spec 64 G17)
 *   terminal send --terminal <handle> --text <text> --enter (handle must match pattern, text validated)
 *   terminal send --terminal <handle> --text <Esc> (the one key: it closes a question, never picks an option)
 *   terminal read --terminal <handle> --screen (an open question's screen)
 *   terminal close --terminal <handle> --tab (a drawer's Close terminal, on the person's second press; never --all)
 *   plugin open <own key> --panel tree
 *   plugin open <own key> --editor <absolute path of a .cgcanvas file> (the panel's Open Canvas)
 */
export function assertAllowed(args: string[]): void {
  if (args.length === 0) {
    throw new Error('command not allowed: (empty)')
  }

  const head = `${args[0]} ${args[1] ?? ''}`

  // worktree ps [--limit <digits>]
  if (args[0] === 'worktree' && args[1] === 'ps') {
    const rest = args.slice(2)
    checkOptionalFlags(rest, { '--limit': 'digits' }, new Set())
    return
  }

  // terminal list [--limit <digits>] [--include-visual-layouts]
  if (args[0] === 'terminal' && args[1] === 'list') {
    const rest = args.slice(2)
    checkOptionalFlags(rest, { '--limit': 'digits' }, new Set(['--include-visual-layouts']))
    return
  }

  // orchestration worker-list [--full] [--limit <digits>]
  if (args[0] === 'orchestration' && args[1] === 'worker-list') {
    const rest = args.slice(2)
    checkOptionalFlags(rest, { '--limit': 'digits' }, new Set(['--full']))
    return
  }

  // account list (no flags)
  if (args[0] === 'account' && args[1] === 'list' && args.length === 2) {
    return
  }

  // terminal switch --terminal <handle>
  if (args[0] === 'terminal' && args[1] === 'switch') {
    if (args.length !== 4 || args[2] !== '--terminal') {
      throw new Error(`command not allowed: ${head}`)
    }
    const handle = args[3]
    if (!TERM_HANDLE_RE.test(handle)) {
      throw new Error(`command not allowed: ${head}`)
    }
    return
  }

  // agent read --id <session> --limit <1..100> (the Canvas's console lines, spec 64 G12), local only
  if (args[0] === 'agent' && args[1] === 'read') {
    if (args.length !== 6 || args[2] !== '--id' || args[4] !== '--limit') {
      throw new Error(`command not allowed: ${head}`)
    }
    const id = args[3]
    const limit = args[5]
    if (!SESSION_ID_RE.test(id) || !/^\d{1,3}$/.test(limit) || Number(limit) < 1 || Number(limit) > 100) {
      throw new Error(`command not allowed: ${head}`)
    }
    return
  }

  // repo list (no flags, spec 64 G19)
  if (args[0] === 'repo' && args[1] === 'list' && args.length === 2) {
    return
  }

  // bot list (no flags, spec 64 G17)
  if (args[0] === 'bot' && args[1] === 'list' && args.length === 2) {
    return
  }

  // plugin open <own key> --panel tree, or --editor <absolute path of a .cgcanvas file>
  if (args[0] === 'plugin' && args[1] === 'open') {
    const shows = (args[3] === '--panel' && args[4] === 'tree') || (args[3] === '--editor' && isCanvasPath(args[4]))
    if (args.length !== 5 || args[2] !== currentPluginKey || !shows) {
      throw new Error(`command not allowed: ${head}`)
    }
    return
  }

  // terminal read --terminal <handle> --screen
  if (args[0] === 'terminal' && args[1] === 'read') {
    if (args.length !== 5 || args[2] !== '--terminal' || !TERM_HANDLE_RE.test(args[3]) || args[4] !== '--screen') {
      throw new Error(`command not allowed: ${head}`)
    }
    return
  }

  // terminal close --terminal <handle> --tab: one terminal and its tab, never --worktree or --all
  if (args[0] === 'terminal' && args[1] === 'close') {
    if (args.length !== 5 || args[2] !== '--terminal' || !TERM_HANDLE_RE.test(args[3]) || args[4] !== '--tab') {
      throw new Error(`command not allowed: ${head}`)
    }
    return
  }

  // terminal send --terminal <handle> --text <Esc>
  if (args.length === 6 && args[0] === 'terminal' && args[1] === 'send' && args[2] === '--terminal' && TERM_HANDLE_RE.test(args[3]) && args[4] === '--text' && args[5] === ESC) {
    return
  }

  // agent send is not admitted: replying in a chat waits until its --id form is measured in Orca (user's ruling,
  // 2026-12-18); only terminal send.

  // terminal send --terminal <handle> --text <text> --enter
  if (args[0] === 'terminal' && args[1] === 'send') {
    if (args.length !== 7 || args[2] !== '--terminal' || args[4] !== '--text' || args[6] !== '--enter') {
      throw new Error(`command not allowed: ${head}`)
    }
    const handle = args[3]
    if (!TERM_HANDLE_RE.test(handle)) {
      throw new Error(`command not allowed: ${head}`)
    }
    const text = args[5]
    const reason = checkSendText(text)
    if (reason !== null) {
      throw new Error(`command not allowed: ${head}`)
    }
    return
  }

  throw new Error(`command not allowed: ${head}`)
}

/**
 * Check that rest contains only allowed flags (each at most once).
 * flagsWithValue: flag name -> 'digits' or 'string'
 * bareFlags: flags that take no value
 */
function checkOptionalFlags(
  rest: string[],
  flagsWithValue: Record<string, 'digits' | 'string'>,
  bareFlags: Set<string>
): void {
  const seen = new Set<string>()
  let i = 0
  while (i < rest.length) {
    const flag = rest[i]

    // Check bare flags first
    if (bareFlags.has(flag)) {
      if (seen.has(flag)) {
        throw new Error(`command not allowed: duplicate flag ${flag}`)
      }
      seen.add(flag)
      i++
      continue
    }

    // Check flags with value
    if (flag in flagsWithValue) {
      if (seen.has(flag)) {
        throw new Error(`command not allowed: duplicate flag ${flag}`)
      }
      if (i + 1 >= rest.length) {
        throw new Error(`command not allowed: missing value for ${flag}`)
      }
      const value = rest[i + 1]
      const kind = flagsWithValue[flag]
      if (kind === 'digits' && !/^\d+$/.test(value)) {
        throw new Error(`command not allowed: invalid value for ${flag}`)
      }
      seen.add(flag)
      i += 2
      continue
    }

    // Unknown flag or unexpected argument
    throw new Error(`command not allowed: ${flag}`)
  }
}

/**
 * Creates a CLI runner that validates commands before running and parses JSON output.
 */
export function makeCliRunner(getPath: () => string | null): CliRunner {
  return (args, timeoutMs) =>
    new Promise((resolve, reject) => {
      assertAllowed(args)

      const path = getPath()
      if (!path) {
        reject(new Error(t('cg.cli.notFound')))
        return
      }

      execFile(
        path,
        [...args, '--json'],
        { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
        (err, stdout) => {
          let parsed: { ok?: boolean; result?: unknown; error?: { message?: string; code?: string } } | null = null
          try {
            parsed = JSON.parse(stdout)
          } catch {
            parsed = null
          }
          if (parsed && parsed.ok === true) {
            return resolve(parsed.result)
          }
          const message = parsed?.error?.message || (err ? String(err.message || err) : 'no readable answer')
          reject(Object.assign(new Error(message), { code: parsed?.error?.code }))
        }
      )
    })
}

/** Read worktrees from `orca worktree ps`. */
export async function readWorktrees(run: CliRunner): Promise<RawWorktree[]> {
  const r = (await run(['worktree', 'ps', '--limit', '500'], 10_000)) as { worktrees?: RawWorktree[] }
  return r.worktrees ?? []
}

/** Read dispatches from `orca orchestration worker-list`. */
export async function readDispatches(run: CliRunner): Promise<RawDispatch[]> {
  const r = (await run(['orchestration', 'worker-list', '--full', '--limit', '100'], 15_000)) as { workers?: RawDispatch[] }
  return (r.workers ?? []).map((w) => ({
    dispatchId: w.dispatchId,
    taskId: w.taskId,
    runId: w.runId,
    agentTerminalHandle: w.agentTerminalHandle ?? null,
    coordinatedFrom: w.coordinatedFrom ?? null,
    resource: w.resource
      ? { endpointIncarnation: w.resource.endpointIncarnation ?? null, terminalHandle: w.resource.terminalHandle ?? null }
      : null,
  }))
}

/** Read terminals from `orca terminal list`. */
export async function readTerminals(run: CliRunner): Promise<RawTerminal[]> {
  const r = (await run(['terminal', 'list', '--limit', '500', '--include-visual-layouts'], 10_000)) as {
    terminals?: { handle?: string; tabId?: string; leafId?: string; worktreeId?: string | null; title?: string; agentIdentity?: string | null; worktreePath?: string | null }[]
    visualLayouts?: unknown
  }
  const tabs = tabTitles(r.visualLayouts)
  return (r.terminals ?? [])
    .filter((t) => typeof t.handle === 'string' && typeof t.tabId === 'string' && typeof t.leafId === 'string')
    .map((t) => ({
      handle: t.handle as string,
      tabId: t.tabId as string,
      leafId: t.leafId as string,
      worktreeId: t.worktreeId ?? null,
      worktreePath: t.worktreePath ?? null,
      title: tabs.get(t.handle as string) ?? String(t.title ?? ''),
    }))
}

/** Extract tab titles from visual layouts (ported from Swarm Graph). */
export function tabTitles(layouts: unknown): Map<string, string> {
  const out = new Map<string, string>()
  const handles = (x: unknown, acc: string[]): string[] => {
    if (Array.isArray(x)) for (const y of x) handles(y, acc)
    else if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>
      if (typeof o.handle === 'string') acc.push(o.handle)
      for (const v of Object.values(o)) if (v && typeof v === 'object') handles(v, acc)
    }
    return acc
  }
  const walk = (x: unknown, depth: number): void => {
    if (depth > 30 || !x || typeof x !== 'object') return
    if (Array.isArray(x)) {
      for (const y of x) walk(y, depth + 1)
      return
    }
    const o = x as Record<string, unknown>
    if (Array.isArray(o.tabs)) {
      for (const tab of o.tabs as Record<string, unknown>[]) {
        if (!tab || typeof tab.title !== 'string') continue
        for (const h of handles(tab.panes, [])) if (!out.has(h)) out.set(h, tab.title)
      }
    }
    for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v, depth + 1)
  }
  walk(layouts, 0)
  return out
}

/** Switch to a terminal by handle. */
export async function switchTerminal(run: CliRunner, handle: string): Promise<void> {
  await run(['terminal', 'switch', '--terminal', handle], 5_000)
}

/** Open the plugin's panel. */
export async function openPanel(run: CliRunner, key: string): Promise<void> {
  await run(['plugin', 'open', key, '--panel', 'tree'], 5_000)
}

/** Open a Canvas file in the plugin's own editor. */
export async function openEditor(run: CliRunner, key: string, file: string): Promise<void> {
  await run(['plugin', 'open', key, '--editor', file], 10_000)
}

/** The argument array of the drawer's send: terminal send with --enter to a terminal agent (the only send form). */
export function sendArgs(handle: string, text: string): string[] {
  return ['terminal', 'send', '--terminal', handle, '--text', text, '--enter']
}

/** True when the allow list admits that send, checked before anything runs. Never throws, never names the text. */
export function sendAdmitted(handle: string, text: string): boolean {
  try {
    assertAllowed(sendArgs(handle, text))
    return true
  } catch {
    return false
  }
}

/** What a terminal shows now, as Orca draws it. */
export async function readScreen(run: CliRunner, handle: string): Promise<unknown> {
  const r = (await run(['terminal', 'read', '--terminal', handle, '--screen'], 5_000)) as { terminal?: unknown } | null
  return r?.terminal ?? null
}

/** One Esc, which closes the question a terminal agent asks. One call, no retry. */
export async function closeQuestion(run: CliRunner, handle: string): Promise<void> {
  await run(['terminal', 'send', '--terminal', handle, '--text', ESC], 5_000)
}

/**
 * Orca refused a message because another prompt stands in the terminal. It looks for one before it pastes the text and
 * again before the Enter, with one code for both (read in the code of 1.4.314), so the text may stand typed there.
 */
export const isRefused = (e: unknown): boolean => (e as { code?: unknown } | null)?.code === 'agent_prompt_blocked'

/** The argument array of a drawer's Close terminal: that one terminal and its tab (measured on Orca 1.4.314: the process ends). */
export function closeArgs(handle: string): string[] {
  return ['terminal', 'close', '--terminal', handle, '--tab']
}

/** Close one terminal agent's terminal and its tab. One call, no retry, never a kill or a signal. */
export async function closeTerminal(run: CliRunner, handle: string): Promise<void> {
  await run(closeArgs(handle), 10_000)
}

/** Send a message to a terminal agent. One call, no retry. */
export async function sendToTerminal(run: CliRunner, handle: string, text: string): Promise<void> {
  await run(sendArgs(handle, text), 15_000)
}
