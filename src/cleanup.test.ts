import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertGitAllowed, GIT_READ } from './git'
import { checkOne, scanLocal, type ScanDeps } from './cleanup'

test('git is read only: four subcommands, no write or redirect flag', () => {
  assert.deepEqual([...GIT_READ].sort(), ['log', 'rev-list', 'rev-parse', 'status'])
  assert.doesNotThrow(() => assertGitAllowed(['status', '--porcelain=v1', '--untracked-files=normal', '--ignore-submodules=none']))
  assert.doesNotThrow(() => assertGitAllowed(['log', '-1', '--format=%s']))
  for (const args of [
    ['commit', '-m', 'x'], ['push'], ['fetch'], ['checkout', 'main'], ['reset', '--hard'], ['stash'], ['gc'], ['worktree', 'remove', 'x'],
    ['log', '--output=/tmp/x'], ['log', '-o', '/tmp/x'], ['status', '-c', 'core.fsmonitor=x'], ['rev-parse', '--git-dir=/tmp'],
    ['log', '--exec=x'], ['status', '-C', '/tmp'], [],
  ]) assert.throws(() => assertGitAllowed(args), /not allowed/, args.join(' '))
})

const now = 1_800_000_000_000
const DAY = 86_400_000
function deps(gitCalls: { cwd: string; args: string[] }[], status = ''): ScanDeps {
  return {
    run: async (args) => {
      const key = `${args[0]} ${args[1]}`
      if (key === 'worktree ps') return { worktrees: [
        { worktreeId: 'wt-old', repo: 'acme-portal', displayName: 'feat/acme-old', branch: 'feat/acme-old', isMainWorktree: false, path: '/home/acme/acme-portal/.worktrees/feat/acme-old', lastActivityAt: now - 30 * DAY, agents: [] },
        { worktreeId: 'wt-main', repo: 'acme-portal', displayName: 'main', branch: 'main', isMainWorktree: true, path: '/home/acme/acme-portal', lastActivityAt: now - 30 * DAY, agents: [] },
      ] }
      if (key === 'terminal list') return { terminals: [] }
      if (key === 'workspace cleanup') return { rows: [] }
      throw new Error(`unexpected ${args.join(' ')}`)
    },
    git: async (cwd, args) => { gitCalls.push({ cwd, args }); return args[0] === 'status' ? status : '' },
    size: () => ({ bytes: 1024, more: false }),
    exists: () => true,
    now: () => now,
  } as ScanDeps
}

test('Cleanup scans with read-only git in the path Orca gave, keeps main, and removes nothing', async () => {
  const calls: { cwd: string; args: string[] }[] = []
  const rows = await scanLocal(deps(calls), 7)
  const old = rows.find((r) => r.id === 'wt-old' || (r as { worktreeId?: string }).worktreeId === 'wt-old')!
  assert.equal(old.keep, null)
  const main = rows.find((r) => r.id === 'wt-main' || (r as { worktreeId?: string }).worktreeId === 'wt-main')!
  assert.equal(main.keep, 'main')
  for (const c of calls) {
    assert.equal(c.cwd, '/home/acme/acme-portal/.worktrees/feat/acme-old')
    assert.ok(GIT_READ.has(c.args[0]), c.args.join(' '))
  }
})

test('Cleanup keeps a workspace with uncommitted changes, and says why', async () => {
  const rows = await scanLocal(deps([], ' M src/acme.ts\n?? notes.md\n'), 7)
  const old = rows.find((r) => r.id === 'wt-old' || (r as { worktreeId?: string }).worktreeId === 'wt-old')!
  assert.equal(old.keep, 'dirty')
  assert.equal(old.detail, '2')
  void checkOne
})
