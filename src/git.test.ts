import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GIT_PREFIX, gitAllowed, gitEnv, makeGitRunner } from './git'

const READS = [
  ['worktree', 'list', '--porcelain', '-z'],
  ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'],
  ['rev-parse', '--verify', '--quiet', 'refs/heads/main'],
  ['remote'],
  ['status', '--porcelain=v2', '--branch', '--untracked-files=normal', '--ignore-submodules=all', '-z'],
  ['rev-list', '--count', 'HEAD', '--not', '--remotes'],
  ['merge-base', '--is-ancestor', 'HEAD', 'refs/remotes/origin/main'],
  ['merge-base', '--is-ancestor', 'HEAD', 'refs/heads/release/2.0'],
  ['log', '-1', '--format=%ct'],
]

test('git runs only the reads of the Worktrees tab, each with exactly its arguments', () => {
  for (const a of READS) assert.ok(gitAllowed(a), a.join(' '))
  for (const a of [
    [], ['fetch'], ['pull'], ['push'], ['gc'], ['prune'], ['commit', '-m', 'x'], ['checkout', 'main'], ['reset', '--hard'],
    ['worktree', 'remove', '/x'], ['worktree', 'prune'], ['worktree', 'add', '/x'], ['worktree', 'list'], ['worktree', 'list', '--porcelain', '-z', '-v'],
    ['branch', '-D', 'x'], ['update-ref', 'refs/heads/x', 'HEAD'], ['config', 'core.x', 'y'], ['remote', 'add', 'o', 'u'], ['remote', 'prune', 'origin'],
    ['status', '--porcelain=v2', '--branch', '--untracked-files=normal', '--ignore-submodules=all', '-z', '--output=/tmp/x'], ['status', '--porcelain=v2', '--branch', '--untracked-files=normal', '-z'],
    ['log', '-1', '--format=%ct', '--output=/tmp/x'], ['log', '-1', '--format=%s'],
    ['-c', 'core.pager=sh', 'log'], ['-C', '/x', 'status'], ['--git-dir=/x', 'status'],
    ['merge-base', '--is-ancestor', 'HEAD', '--output=/x'], ['merge-base', '--is-ancestor', 'HEAD', 'refs/heads/-x'],
    ['merge-base', '--is-ancestor', 'HEAD', 'refs/heads/a..b'], ['merge-base', '--is-ancestor', 'HEAD', 'main'],
    ['merge-base', '--is-ancestor', 'HEAD', 'refs/remotes/other/main'], ['rev-parse', '--verify', '--quiet', 'refs/tags/v1'],
    ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/x'],
  ]) assert.equal(gitAllowed(a), false, a.join(' '))
})

test('every call turns off the file monitor and every transport, takes no lock, never prompts, and speaks C', () => {
  assert.deepEqual([...GIT_PREFIX], ['-c', 'core.fsmonitor=false', '-c', 'protocol.allow=never', '-c', 'log.showSignature=false'])
  const env = gitEnv({ PATH: '/usr/bin', LANG: 'pt_BR.UTF-8', GIT_DIR: '/elsewhere', GIT_WORK_TREE: '/elsewhere', GIT_CONFIG_COUNT: '1', GIT_INDEX_FILE: '/x' })
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_CONFIG_COUNT', 'GIT_INDEX_FILE']) assert.equal(env[k], undefined, k)
  assert.equal(env.GIT_OPTIONAL_LOCKS, '0')
  assert.equal(env.GIT_TERMINAL_PROMPT, '0')
  assert.equal(env.GIT_NO_LAZY_FETCH, '1')
  assert.equal(env.LC_ALL, 'C')
  assert.equal(env.PATH, '/usr/bin')
})

type Call = { file: string; args: string[]; opts: { cwd?: string; timeout?: number; shell?: unknown; env?: Record<string, string | undefined> } }
function fakeExec(calls: Call[], answer: (args: string[]) => { code: number; out: string } | Error) {
  return ((file: string, args: string[], opts: Call['opts'], cb: (e: unknown, out: string) => void) => {
    calls.push({ file, args, opts })
    const a = answer(args)
    if (a instanceof Error) cb(a, '')
    else cb(a.code === 0 ? null : Object.assign(new Error('exit'), { code: a.code }), a.out)
  }) as never
}

test('the runner refuses a write, and a folder it was not given, before any child starts', async () => {
  const calls: Call[] = []
  const git = makeGitRunner({ allowed: (p) => p === '/home/acme/shop', find: () => '/usr/bin/git', execFn: fakeExec(calls, () => ({ code: 0, out: '' })) })
  await assert.rejects(git('/home/acme/shop', ['worktree', 'remove', '/home/acme/shop']))
  await assert.rejects(git('/home/acme/shop', ['fetch']))
  await assert.rejects(git('/home/acme/other', ['log', '-1', '--format=%ct']))
  await assert.rejects(git('shop', ['log', '-1', '--format=%ct']))
  assert.equal(calls.length, 0)
})

test('the runner starts git itself, with an argument array, a time limit and the folder as its directory, and gives the exit code', async () => {
  const calls: Call[] = []
  const git = makeGitRunner({ allowed: () => true, find: () => '/usr/bin/git', execFn: fakeExec(calls, (a) => (a.includes('merge-base') ? { code: 1, out: '' } : { code: 0, out: '1700000000\n' })) })
  assert.deepEqual(await git('/home/acme/shop', ['log', '-1', '--format=%ct']), { code: 0, out: '1700000000\n' })
  assert.deepEqual(await git('/home/acme/shop', ['merge-base', '--is-ancestor', 'HEAD', 'refs/heads/main']), { code: 1, out: '' })
  const [c] = calls
  assert.equal(c.file, '/usr/bin/git')
  assert.deepEqual(c.args, [...GIT_PREFIX, 'log', '-1', '--format=%ct'])
  assert.equal(c.opts.cwd, '/home/acme/shop')
  assert.ok(c.opts.timeout && c.opts.timeout <= 10_000)
  assert.equal(c.opts.shell, undefined)
  assert.equal(c.opts.env?.GIT_OPTIONAL_LOCKS, '0')
})

test('a git that did not run, or ran out of time, is a failure, not an answer', async () => {
  const git = makeGitRunner({ allowed: () => true, find: () => '/usr/bin/git', execFn: fakeExec([], () => Object.assign(new Error('killed'), { killed: true, code: null })) })
  await assert.rejects(git('/home/acme/shop', ['log', '-1', '--format=%ct']))
  const none = makeGitRunner({ allowed: () => true, find: () => null })
  await assert.rejects(none('/home/acme/shop', ['log', '-1', '--format=%ct']))
})
