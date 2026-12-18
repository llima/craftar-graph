// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/cleanup.ts (realGit), MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Read only git for Cleanup only: status, log, rev-list, rev-parse.

import { execFile } from 'node:child_process'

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

export const realGit: GitRunner = (cwd, args) =>
  new Promise((resolve, reject) => {
    assertGitAllowed(args)
    execFile(
      'git',
      ['-C', cwd, ...args],
      { timeout: 8_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' } },
      (err, stdout) => (err ? reject(err) : resolve(String(stdout)))
    )
  })
