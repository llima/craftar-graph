// Git for the panel's Worktrees tab, read only (the user's ruling of 2026-12-19). This file is ours (not ported from
// Swarm Graph). Every call is one of an exact list of reads, run as an argument array with no shell, in a folder Orca
// gave or git listed for it, with no lock taken, no prompt, no transport allowed and a time limit. It never fetches,
// pulls, pushes, prunes or writes anything.

import { execFile } from 'node:child_process'
import { isAbsolute } from 'node:path'
import { findOnPath } from './orca-cli'
import { t } from './i18n'

export type GitResult = { code: number; out: string }
/** Runs one allowed read in `cwd`. Any exit code is an answer (merge-base --is-ancestor says no with 1); a git that did not run is a failure. */
export type GitRunner = (cwd: string, args: readonly string[]) => Promise<GitResult>

/** Before every call: no file monitor program, no transport, so that nothing reaches a remote, and no signature check,
 * which would start gpg from `log` when a configuration sets log.showSignature. */
export const GIT_PREFIX = ['-c', 'core.fsmonitor=false', '-c', 'protocol.allow=never', '-c', 'log.showSignature=false'] as const
export const GIT_TIMEOUT_MS = 8_000
const GIT_MAX_BUFFER = 8 * 1024 * 1024

/** A full local branch or origin's, read from git or made from its default branch; never an option, never `..`. */
const REF = /^refs\/(?:heads|remotes\/origin)\/(?!-)(?!.*\.\.)(?!.*\/\/)[A-Za-z0-9._/-]+$/

/** Each allowed read, exactly: a fixed word, or a pattern for a ref. Nothing else runs. */
const READS: readonly (readonly (string | RegExp)[])[] = [
  ['worktree', 'list', '--porcelain', '-z'],
  ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'],
  ['rev-parse', '--verify', '--quiet', /^refs\/heads\/(?:main|master)$/],
  ['remote'],
  ['status', '--porcelain=v2', '--branch', '--untracked-files=normal', '--ignore-submodules=all', '-z'],
  ['rev-list', '--count', 'HEAD', '--not', '--remotes'],
  ['merge-base', '--is-ancestor', 'HEAD', REF],
  ['log', '-1', '--format=%ct'],
]

export function gitAllowed(args: readonly string[]): boolean {
  return READS.some((shape) => shape.length === args.length && shape.every((w, i) => (typeof w === 'string' ? w === args[i] : w.test(args[i]))))
}

/** The environment of every call: no optional lock (so status writes no index), no prompt, no lazy fetch of a partial clone, and git's own words. */
export function gitEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  // No GIT_ variable of the worker's own (GIT_DIR, GIT_WORK_TREE, GIT_CONFIG_...) may point git elsewhere than the folder
  const own = Object.fromEntries(Object.entries(base).filter(([k]) => !/^GIT_/i.test(k)))
  return { ...own, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', LC_ALL: 'C' }
}

const findGit = (): string | null => findOnPath(process.platform === 'win32' ? 'git.exe' : 'git', process.env.PATH ?? '')

export function makeGitRunner(o: { allowed: (cwd: string) => boolean; find?: () => string | null; execFn?: typeof execFile }): GitRunner {
  const run = o.execFn ?? execFile
  return (cwd, args) =>
    new Promise((resolve, reject) => {
      if (!gitAllowed(args)) return reject(new Error(`git ${args[0] ?? ''} is not allowed`))
      if (!isAbsolute(cwd) || !o.allowed(cwd)) return reject(new Error('git runs only in a folder Orca gave or git listed'))
      const git = (o.find ?? findGit)()
      if (!git) return reject(new Error(t('cg.git.notFound')))
      run(git, [...GIT_PREFIX, ...args], { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: GIT_MAX_BUFFER, windowsHide: true, env: gitEnv(process.env) }, (err, stdout) => {
        const code = (err as { code?: unknown } | null)?.code
        if (!err) return resolve({ code: 0, out: String(stdout) })
        if (typeof code === 'number' && !(err as { killed?: boolean }).killed) return resolve({ code, out: String(stdout) })
        reject(err)
      })
    })
}
