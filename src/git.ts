// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/cleanup.ts (realGit), MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Read only git for Cleanup only: status, log, rev-list, rev-parse.

import { execFile } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { t } from './i18n'

export type GitRunner = (cwd: string, args: string[]) => Promise<string>

export const GIT_READ: ReadonlySet<string> = new Set(['status', 'log', 'rev-list', 'rev-parse'])

const FORBIDDEN_FLAGS = new Set(['--output', '-o', '--exec', '--upload-pack', '-c', '--git-dir', '--work-tree', '-C'])
const FORBIDDEN_PREFIXES = ['--output=', '--exec=', '--upload-pack=', '--git-dir=', '--work-tree=']

export function assertGitAllowed(args: string[]): void {
  if (args.length === 0 || !GIT_READ.has(args[0])) {
    throw new Error(`git ${args[0] ?? ''} is not allowed`)
  }
  for (const arg of args) {
    if (FORBIDDEN_FLAGS.has(arg)) {
      throw new Error(`git ${args[0]} ${arg} is not allowed`)
    }
    for (const prefix of FORBIDDEN_PREFIXES) {
      if (arg.startsWith(prefix)) {
        throw new Error(`git ${args[0]} ${arg} is not allowed`)
      }
    }
  }
}

/** Find git only from absolute PATH entries, like findOrcaCli. */
function findGit(pathEnv: string): string | null {
  const sep = process.platform === 'win32' ? ';' : ':'
  const name = process.platform === 'win32' ? 'git.exe' : 'git'
  const entries = pathEnv.split(sep)
  for (const entry of entries) {
    if (!isAbsolute(entry)) continue
    const candidate = join(entry, name)
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) {
        return candidate
      }
    } catch {
      // Skip entries we cannot stat.
    }
  }
  return null
}

const GIT_TIMEOUT = 8_000
const GIT_MAX_BUFFER = 8 * 1024 * 1024

/** Returns the git execution options the test verifies. */
export function gitExecOptions(): { timeout: number; env: Record<string, string | undefined> } {
  return {
    timeout: GIT_TIMEOUT,
    env: { GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
  }
}

type ExecFn = typeof execFile

export function realGit(cwd: string, args: string[], execFn: ExecFn = execFile): Promise<string> {
  return new Promise((resolve, reject) => {
    assertGitAllowed(args)
    const gitPath = findGit(process.env.PATH ?? '')
    if (!gitPath) {
      reject(new Error(t('cg.git.notFound')))
      return
    }
    const opts = gitExecOptions()
    execFn(
      gitPath,
      ['-c', 'core.fsmonitor=false', '-C', cwd, ...args],
      { ...opts, maxBuffer: GIT_MAX_BUFFER, windowsHide: true, env: { ...process.env, ...opts.env } },
      (err, stdout) => (err ? reject(err) : resolve(String(stdout)))
    )
  })
}
