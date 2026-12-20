import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gitAllowed, type GitRunner } from './git'
import { classify, parseStatus, parseWorktreeList, readWorktreeView, type WtFacts } from './worktrees'
import { agent, worktree } from '../test-support/fixtures/acme'

/** Orca's row, of this computer unless it says otherwise. */
const wt = (o: Parameters<typeof worktree>[0] & { hostId?: string }) => ({ ...worktree(o), hostId: o.hostId ?? 'local' })
const Z = (...fields: string[]) => fields.join('\0') + '\0'
const DAY = 86_400_000
const NOW = Date.UTC(2026, 0, 20, 12)

test('git worktree list --porcelain -z: the main one, a path with a space, a detached head, a missing folder and a locked one', () => {
  const out = Z('worktree /home/acme/shop', 'HEAD 6a5b', 'branch refs/heads/main', '', 'worktree /home/acme/wt one', 'HEAD 5850', 'branch refs/heads/feat/one', '',
    'worktree /home/acme/wt-det', 'HEAD 6a5b', 'detached', '', 'worktree /home/acme/wt-pr', 'HEAD 6a5b', 'branch refs/heads/feat/pr', 'prunable gitdir file points to non-existent location', '',
    'worktree /home/acme/wt-lock', 'HEAD 6a5b', 'branch refs/heads/feat/lock', 'locked on a stick', '')
  assert.deepEqual(parseWorktreeList(out), [
    { path: '/home/acme/shop', branch: 'main', detached: false, bare: false, prunable: false, locked: false },
    { path: '/home/acme/wt one', branch: 'feat/one', detached: false, bare: false, prunable: false, locked: false },
    { path: '/home/acme/wt-det', branch: null, detached: true, bare: false, prunable: false, locked: false },
    { path: '/home/acme/wt-pr', branch: 'feat/pr', detached: false, bare: false, prunable: true, locked: false },
    { path: '/home/acme/wt-lock', branch: 'feat/lock', detached: false, bare: false, prunable: false, locked: true },
  ])
  assert.deepEqual(parseWorktreeList(Z('worktree /home/acme/shop.git', 'bare', ''))[0].bare, true)
  assert.deepEqual(parseWorktreeList(''), [])
})

test('git status --porcelain=v2 --branch -z: changed, renamed, untracked, and an upstream that is gone', () => {
  const st = parseStatus(Z('# branch.oid 5850', '# branch.head feat/one', '# branch.upstream origin/feat/one', '# branch.ab +2 -0',
    '1 .M N... 100644 100644 100644 08ae 08ae a', '2 R. N... 100644 100644 100644 1111 1111 R100 new name', 'old name', 'u UU N... 100644 100644 100644 100644 1 2 3 c', '? b', '? dir/c d'))
  assert.deepEqual(st, { upstream: 'origin/feat/one', gone: false, changed: 3, untracked: 2 })
  assert.deepEqual(parseStatus(Z('# branch.oid 6a5b', '# branch.head feat/gone', '# branch.upstream origin/feat/gone')), { upstream: 'origin/feat/gone', gone: true, changed: 0, untracked: 0 })
  assert.deepEqual(parseStatus(Z('# branch.oid 6a5b', '# branch.head (detached)')), { upstream: null, gone: false, changed: 0, untracked: 0 })
})

const facts = (over: Partial<WtFacts> = {}): WtFacts => ({
  repo: 'acme-shop', path: '/home/acme/shop/.worktrees/feat/x', branch: 'feat/x', defaultBranch: 'main', inOrca: true, isMain: false, missing: false,
  status: { upstream: 'origin/feat/x', gone: false, changed: 0, untracked: 0 }, unpushed: 0, hasRemote: true, merged: false,
  lastCommit: NOW - 10 * DAY, agents: [], unreadable: false, ...over,
})

test('the groups: work at risk, ready to remove, active and idle, each with its reason in plain words', () => {
  const dirty = { upstream: 'origin/feat/x', gone: false, changed: 3, untracked: 1 }
  assert.deepEqual(classify(facts({ status: dirty }), NOW), { group: 'risk', reason: '4 files not committed, idle 10 days' })
  assert.deepEqual(classify(facts({ unpushed: 2 }), NOW), { group: 'risk', reason: '2 commits on no remote, idle 10 days' })
  assert.deepEqual(classify(facts({ status: dirty, lastCommit: NOW - DAY - 1000 }), NOW), { group: 'idle', reason: '4 files not committed' })
  assert.deepEqual(classify(facts({ merged: true }), NOW), { group: 'ready', reason: 'Clean, and already in main' })
  assert.deepEqual(classify(facts({ status: { upstream: 'origin/feat/x', gone: true, changed: 0, untracked: 0 } }), NOW), { group: 'ready', reason: 'Clean, its branch is gone from the remote' })
  assert.deepEqual(classify(facts({ status: { upstream: 'origin/feat/x', gone: true, changed: 0, untracked: 0 }, unpushed: 3 }), NOW), { group: 'ready', reason: 'Clean, its branch is gone from the remote; 3 commits are on no remote' })
  assert.deepEqual(classify(facts({ missing: true, status: null, lastCommit: null }), NOW), { group: 'ready', reason: 'The folder is gone; git still lists it' })
  assert.deepEqual(classify(facts({ agents: ['Claude'], status: dirty }), NOW), { group: 'active', reason: 'Claude is in it, 4 files not committed' })
  assert.deepEqual(classify(facts({ lastCommit: NOW - 3_600_000 }), NOW), { group: 'active', reason: 'Committed in the last day' })
  assert.deepEqual(classify(facts({ lastCommit: NOW - 4 * DAY }), NOW), { group: 'idle', reason: 'Clean, nothing for 4 days' })
})

test('a worktree just cut from main is active, not ready to remove; the main checkout and its branch never are', () => {
  assert.equal(classify(facts({ merged: true, lastCommit: NOW - 60_000 }), NOW).group, 'active')
  assert.equal(classify(facts({ isMain: true, merged: true }), NOW).group, 'idle')
  assert.equal(classify(facts({ branch: 'main', merged: true }), NOW).group, 'idle')
  assert.equal(classify(facts({ isMain: true, status: { upstream: null, gone: false, changed: 2, untracked: 0 } }), NOW).group, 'risk')
  assert.equal(classify(facts({ isMain: true, missing: true, status: null }), NOW).group, 'idle')
  assert.equal(classify(facts({ merged: true, unpushed: null }), NOW).group, 'idle', 'commits not counted are not counted as none')
})

test('what git cannot say is said, never guessed: no default branch, no remote, a folder it cannot read', () => {
  assert.equal(classify(facts({ defaultBranch: null, merged: null }), NOW).group, 'idle')
  assert.deepEqual(classify(facts({ hasRemote: false, unpushed: null, merged: false }), NOW), { group: 'idle', reason: 'Clean, nothing for 10 days, no remote' })
  assert.deepEqual(classify(facts({ unreadable: true, status: null }), NOW), { group: 'idle', reason: 'git could not read it' })
})

/** A made-up computer: two repositories, one worktree Orca does not know, one whose folder is gone. */
function host(): { git: GitRunner; calls: { cwd: string; args: string[] }[]; allowed: Set<string> } {
  const calls: { cwd: string; args: string[] }[] = []
  const allowed = new Set<string>()
  const LISTS: Record<string, string> = {
    '/home/acme/shop': Z('worktree /home/acme/shop', 'HEAD a', 'branch refs/heads/main', '', 'worktree /home/acme/shop/.worktrees/feat/cart', 'HEAD b', 'branch refs/heads/feat/cart', '',
      'worktree /home/acme/hidden', 'HEAD c', 'branch refs/heads/fix/refund', '', 'worktree /home/acme/gone', 'HEAD d', 'branch refs/heads/feat/old', 'prunable gitdir file points to non-existent location', ''),
    '/home/acme/api': Z('worktree /home/acme/api', 'HEAD e', 'branch refs/heads/main', ''),
  }
  const git: GitRunner = async (cwd, args) => {
    assert.ok(gitAllowed(args), args.join(' '))
    assert.ok(allowed.has(cwd), `outside the set: ${cwd}`)
    calls.push({ cwd, args: [...args] })
    const a = args.join(' ')
    if (a.startsWith('worktree list')) return LISTS[cwd] ? { code: 0, out: LISTS[cwd] } : { code: 128, out: '' }
    if (a.startsWith('symbolic-ref')) return { code: 0, out: 'refs/remotes/origin/main\n' }
    if (a === 'remote') return { code: 0, out: 'origin\n' }
    if (a.startsWith('status')) return { code: 0, out: cwd === '/home/acme/hidden' ? Z('# branch.head fix/refund', '1 .M N... 1 1 1 a a f', '? g') : Z('# branch.head x', '# branch.upstream origin/x', '# branch.ab +0 -0') }
    if (a.startsWith('rev-list')) return { code: 0, out: '0\n' }
    if (a.startsWith('merge-base')) return { code: cwd === '/home/acme/shop/.worktrees/feat/cart' && a.endsWith('refs/remotes/origin/main') ? 0 : 1, out: '' }
    if (a.startsWith('log')) return { code: 0, out: `${Math.floor((NOW - 9 * DAY) / 1000)}\n` }
    return { code: 1, out: '' }
  }
  return { git, calls, allowed }
}

const orcaRows = [
  wt({ path: '/home/acme/shop', repo: 'acme-shop', branch: 'refs/heads/main', isMainWorktree: true, hostId: 'local', agents: [agent({ displayName: 'Claude', updatedAt: NOW - 60_000 })] }),
  wt({ path: '/home/acme/shop/.worktrees/feat/cart', repo: 'acme-shop', branch: 'refs/heads/feat/cart', hostId: 'local', agents: [] }),
  wt({ path: '/home/acme/api', repo: 'acme-api', branch: 'refs/heads/main', isMainWorktree: true, hostId: 'local', agents: [] }),
  wt({ path: '/home/acme/far', repo: 'acme-far', hostId: 'ssh-box', agents: [] }),
]

test('every worktree of every repository Orca knows, the ones Orca does not list too, read once per repository', async () => {
  const h = host()
  const view = await readWorktreeView({ git: h.git, allowed: h.allowed, orca: orcaRows, now: NOW, exists: (p) => p !== '/home/acme/gone', platform: 'linux' })
  const by = Object.fromEntries(view.rows.map((r) => [r.fullPath, r]))
  assert.deepEqual(Object.keys(by).sort(), ['/home/acme/api', '/home/acme/gone', '/home/acme/hidden', '/home/acme/shop', '/home/acme/shop/.worktrees/feat/cart'])
  assert.equal(by['/home/acme/hidden'].inOrca, false)
  assert.equal(by['/home/acme/hidden'].repo, 'acme-shop')
  assert.equal(by['/home/acme/hidden'].group, 'risk')
  assert.equal(by['/home/acme/gone'].group, 'ready')
  assert.equal(by['/home/acme/shop/.worktrees/feat/cart'].group, 'ready')
  assert.equal(by['/home/acme/shop'].group, 'active')
  assert.equal(h.calls.filter((c) => c.args[0] === 'worktree').length, 2, 'one list per repository')
  assert.ok(!h.calls.some((c) => c.cwd === '/home/acme/gone' || c.cwd.includes('far')), 'never in a missing folder or on another host')
  assert.deepEqual(view.rows.map((r) => r.group), [...view.rows.map((r) => r.group)].sort((a, b) => ['risk', 'ready', 'active', 'idle'].indexOf(a) - ['risk', 'ready', 'active', 'idle'].indexOf(b)))
  assert.ok(by['/home/acme/hidden'].facts.some((f) => f.label === 'In Orca' && /No/.test(f.value)))
})

test('a repository whose list fails says so, and the rest still reads', async () => {
  const h = host()
  const rows = [...orcaRows, wt({ path: '/home/acme/broken', repo: 'acme-broken', hostId: 'local', agents: [] })]
  const view = await readWorktreeView({ git: h.git, allowed: h.allowed, orca: rows, now: NOW, exists: () => true, platform: 'linux' })
  assert.deepEqual(view.problems, ['acme-broken: git could not list its worktrees'])
  assert.ok(view.rows.length >= 4)
})

test('at most 200 worktrees are shown, those with work not committed first; the rest are counted', async () => {
  const many = Array.from({ length: 230 }, (_, i) => `worktree /home/acme/w${i}\0HEAD a\0branch refs/heads/feat/w${i}\0`).join('\0') + '\0'
  const allowed = new Set<string>()
  let reads = 0
  const git: GitRunner = async (cwd, args) => {
    assert.ok(allowed.has(cwd))
    if (args[0] === 'worktree') return { code: 0, out: many }
    if (args[0] === 'status') { reads++; return { code: 0, out: cwd === '/home/acme/w229' ? Z('# branch.head feat/w229', '? lost') : '' } }
    return { code: 0, out: args[0] === 'remote' ? 'origin\n' : args[0] === 'rev-list' ? '0\n' : '' }
  }
  const view = await readWorktreeView({ git, allowed, orca: [wt({ path: '/home/acme/w0', repo: 'acme', agents: [] })], now: NOW, exists: () => true, platform: 'linux' })
  assert.equal(view.rows.length, 200)
  assert.equal(view.more, 30)
  assert.equal(reads, 230, 'one status each, to rank them')
  assert.ok(view.rows.some((r) => r.fullPath === '~/w229'), 'the last one, with a file not committed, is shown')
  assert.ok(view.rows.some((r) => r.fullPath === '~/w0'), 'and the main checkout')
})

test('names, branches and paths are masked, and the home folder is ~', async () => {
  const allowed = new Set<string>()
  const git: GitRunner = async (_c, args) => (args[0] === 'worktree' ? { code: 0, out: Z('worktree /home/acme/shop', 'HEAD a', 'branch refs/heads/feat/ghp_abcdefghijklmnopqrstuvwxyz0123456789', '') } : { code: 0, out: '' })
  const view = await readWorktreeView({ git, allowed, orca: [wt({ path: '/home/acme/shop', repo: 'acme-shop', hostId: 'local', agents: [] })], now: NOW, exists: () => true, platform: 'linux' })
  assert.doesNotMatch(JSON.stringify(view), /ghp_abcdefghijklmnopqrstuvwxyz0123456789/)
  assert.equal(view.rows[0].path, '~/shop')
})

test('in a bare repository no worktree is the main checkout, and a main checkout given through a link is still in Orca', async () => {
  const allowed = new Set<string>()
  const git: GitRunner = async (cwd, args) => {
    assert.ok(allowed.has(cwd), cwd)
    if (args[0] === 'worktree') return { code: 0, out: Z('worktree /home/acme/shop.git', 'bare', '', 'worktree /home/acme/wt-a', 'HEAD a', 'branch refs/heads/feat/a', '', 'worktree /home/acme/real/api', 'HEAD b', 'branch refs/heads/main', '') }
    if (args[0] === 'remote') return { code: 0, out: 'origin\n' }
    if (args[0] === 'symbolic-ref') return { code: 0, out: 'refs/remotes/origin/main\n' }
    if (args[0] === 'rev-list') return { code: 0, out: '0\n' }
    if (args[0] === 'merge-base') return { code: 0, out: '' }
    if (args[0] === 'log') return { code: 0, out: `${Math.floor((NOW - 9 * DAY) / 1000)}\n` }
    return { code: 0, out: '' }
  }
  const view = await readWorktreeView({ git, allowed, orca: [wt({ path: '/home/acme/link/api', repo: 'acme-shop', agents: [agent({ displayName: 'Claude' })] })], now: NOW, exists: () => true, platform: 'linux', real: (p) => p.replace('/link/', '/real/') })
  const by = Object.fromEntries(view.rows.map((r) => [r.fullPath, r]))
  assert.equal(by['/home/acme/wt-a'].group, 'ready', 'a linked worktree of a bare repository is no main checkout')
  assert.equal(by['/home/acme/real/api'].inOrca, true)
  assert.equal(by['/home/acme/real/api'].group, 'active', 'its agent is found')
})

test('item 11: no row carries the home folder: the key is opaque and stable, the title is the path with ~', async () => {
  const allowed = new Set<string>()
  const git: GitRunner = async (_c, args) => (args[0] === 'worktree' ? { code: 0, out: Z('worktree /home/acme/shop', 'HEAD a', 'branch refs/heads/main', '', 'worktree /home/acme/shop/.worktrees/feat/a', 'HEAD b', 'branch refs/heads/feat/a', '') } : { code: 0, out: '' })
  const read = () => readWorktreeView({ git, allowed, orca: [wt({ path: '/home/acme/shop', repo: 'acme-shop', agents: [] })], now: NOW, exists: () => true, platform: 'linux' })
  const a = await read(), b = await read()
  assert.ok(!JSON.stringify(a).includes('/home/acme'), JSON.stringify(a.rows.map((r) => [r.id, r.fullPath])))
  assert.deepEqual(a.rows.map((r) => r.fullPath).sort(), ['~/shop', '~/shop/.worktrees/feat/a'])
  assert.deepEqual(a.rows.map((r) => r.id), b.rows.map((r) => r.id))
  assert.equal(new Set(a.rows.map((r) => r.id)).size, 2)
})
