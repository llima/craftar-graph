import { afterEach, mockHost, mount, mountWorker, test, type TestPanel } from 'orca/testing'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as main from './worker'
import * as panel from './panel'
import { realGit } from './git'
import { buildTree } from './model'
import { stuckText } from './stuck'
import { todayEntries, newTodayMemory } from './today'
import { readDirection } from './direction'
import { t } from './i18n'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
let view: TestPanel | undefined
afterEach(() => view?.unmount())

const T = buildTree({
  worktrees: [worktree({ repo: 'acme-portal', agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme' })] })],
  terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [],
})
function host(extra: Record<string, unknown> = {}) {
  return mockHost({ requests: {
    'graph.snapshot': () => ({ tree: T, at: 1, error: null, ...extra }),
    'graph.collapsed.get': () => ({}),
    'graph.collapsed.set': () => ({ ok: true }),
    'graph.cleanup.scan': () => ({ rows: [], at: 1, error: null }),
    'graph.open': () => ({ ok: true }),
  } as never })
}

test('the Antigravity unreadable sentence is drawn in Cost', async () => {
  view = await mount(panel, { host: host({ cost: { workspaces: [], tasks: [], price: null, money: {}, error: null, note: 'An Antigravity conversation could not be read' }, tokensToday: { total: null, since: null } }) })
  assert.ok(view.find({ text: /An Antigravity conversation could not be read/ }))
})

test('a project collapses and stays collapsed', async () => {
  view = await mount(panel, { host: host() })
  const tree = view.find({ label: 'Agents' })!
  assert.ok(view.find({ text: /Build acme/ }))
  // Verify project is in expanded initially
  assert.ok(view.expandedOf(tree).includes('project:acme-portal'))
  await view.collapse(tree, 'project:acme-portal')
  // After collapse, project should not be in expanded
  assert.ok(!view.expandedOf(tree).includes('project:acme-portal'))
})

test('choosing a Today workspace entry shows that workspace and runs nothing', async () => {
  const opened: string[] = []
  const h = mockHost({ requests: {
    'graph.snapshot': () => ({ tree: T, at: 1, error: null, today: { digest: { since: 1, workers: { working: 1, waiting: 0, done: 0 }, stuck: 0, tokens: { spent: null, partial: false }, tightest: null },
      entries: [{ kind: 'cleanup', id: 'wt-old', at: 1, title: 'feat/acme-old', line: 'ready to remove', agentId: null, worktreeKey: 'wt:wt-old' }] } }),
    'graph.collapsed.get': () => ({ 'section:cleanup': false }),
    'graph.collapsed.set': () => ({ ok: true }),
    'graph.cleanup.scan': () => ({ rows: [{ id: 'wt-old', worktreeId: 'wt-old', project: 'acme-portal', name: 'feat/acme-old', keep: null, lastActive: Date.now() - 20 * 86_400_000, merge: 'merged', outcome: null }], at: 1, error: null }),
    'graph.open': (i: unknown) => { opened.push(String((i as { id: string }).id)); return { ok: true } },
  } as never })
  view = await mount(panel, { host: h })
  await view.press({ text: /ready to remove/ })
  assert.ok(view.find({ text: /Idle/ }), 'the workspace details show')
  assert.deepEqual(opened, [])
})

test('stuck minutes read in hours past sixty; Today keeps four limits; Direction says a fixed sentence', () => {
  assert.equal(stuckText({ kind: 'idle', minutes: 90 }), 'no activity for 1 h 30 min')
  const windows = [80, 81, 82, 83, 84, 85].map((used, i) => ({ label: `W${i}`, used, resetsAt: null }))
  const e = todayEntries({ tree: T, mem: newTodayMemory(0), cleanup: null, accounts: [{ key: '8a1b2c3d4e5f', provider: 'claude', label: 'Claude 8a1b2c', active: true, plan: null, note: null, windows }], now: 1 })
  assert.equal(e.filter((x) => x.kind === 'limit').length, 4)
  const d = readDirection(join(mkdtempSync(join(tmpdir(), 'cg-')), 'missing', 'plan.md'))
  assert.equal(d.error, t('cg.direction.notFound'))
})

// The model sorts runs by code point order and processes them, so the last run name by code point order wins.
// 'A' (65) < 'a' (97), so 'Acme-b' < 'acme-a'; the agent gets the run that sorts LAST: 'acme-a'.
test('runs sort by code point: an upper case name sorts before a lower case one', () => {
  const t = buildTree({
    worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a' }), agent({ paneKey: 'tB:l', address: 'term_b' })] })],
    terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l')], dispatches: [],
    runs: [{ run: 'acme-a', coordinator: 'term_a', agents: ['term_b'] }, { run: 'Acme-b', coordinator: 'term_a', agents: ['term_b'] }] as never,
  })
  assert.equal(t.agents['tB:l'].run, 'acme-a')
})

test('git reaches the child with no locks, no prompt, a timeout and fsmonitor off, in a scratch repository', async () => {
  const repo = mkdtempSync(join(tmpdir(), 'cg-git-'))
  execFileSync('git', ['init', '-q', repo])
  writeFileSync(join(repo, 'a.txt'), 'acme\n')
  const seen: { file: string; args: string[]; opts: { timeout?: number; env?: Record<string, string | undefined> } }[] = []
  const exec = ((file: string, args: string[], opts: never, cb: (e: Error | null, out: string) => void) => {
    seen.push({ file, args, opts }); cb(null, '?? a.txt\n')
  }) as never
  const out = await realGit(repo, ['status', '--porcelain=v1'], exec)
  assert.equal(out, '?? a.txt\n')
  assert.ok(seen[0].file.startsWith('/'), seen[0].file)
  assert.deepEqual(seen[0].args.slice(0, 4), ['-c', 'core.fsmonitor=false', '-C', repo])
  assert.equal(seen[0].opts.env?.GIT_OPTIONAL_LOCKS, '0')
  assert.equal(seen[0].opts.env?.GIT_TERMINAL_PROMPT, '0')
  assert.ok((seen[0].opts.timeout ?? 0) > 0 && (seen[0].opts.timeout ?? 0) <= 10_000)
  const real = await realGit(repo, ['status', '--porcelain=v1'])
  assert.match(real, /a\.txt/)
})

test('the cleanup request returns the stub candidate with no error', async () => {
  main.setCliRunnerForTests(async (args) => {
    const key = `${args[0]} ${args[1]}`
    if (key === 'worktree ps') return { worktrees: [worktree({ worktreeId: 'wt-old', isMainWorktree: false, branch: 'feat/acme-old', displayName: 'feat/acme-old', path: tmpdir(), lastActivityAt: Date.now() - 30 * 86_400_000, agents: [] } as never)] }
    if (key === 'terminal list') return { terminals: [] }
    if (key === 'workspace cleanup') return { rows: [] }
    return {}
  })
  const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 20, cleanupIdleDays: 7 } }) })
  const c = (await w.request('graph.cleanup.scan', {})) as { rows: { id?: string; worktreeId?: string }[]; error: string | null }
  assert.equal(c.error, null)
  assert.ok(c.rows.some((r) => (r.worktreeId ?? r.id) === 'wt-old'), JSON.stringify(c.rows).slice(0, 300))
  await w.deactivate()
})
