import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CanvasSnapshot } from '../canvas-types'
import { buildTree } from '../model'
import { costView } from '../cost'
import { agent, worktree } from '../../test-support/fixtures/acme'
import { chipsOf, stripHtml } from './strip'
import { tokensHtml } from './dock-views'

const H = 3_600_000
const SINCE = new Date(2026, 11, 19, 9, 12).getTime(), AT = new Date(2026, 11, 19, 15, 50).getTime()
const tree = buildTree({ worktrees: [
  worktree({ agents: [agent({ paneKey: 'a:l', taskTitle: 'Build acme', subagents: [{ id: 's', agentType: 'Explore', description: 'x', state: 'working', startedAt: 1 }, { id: 't', agentType: 'Explore', description: 'y', state: 'done', startedAt: 1 }] }), agent({ paneKey: 'b:l', taskTitle: 'Test acme' })] }),
  worktree({ worktreeId: 'w2', displayName: 'feat/old', branch: 'feat/old', isMainWorktree: false, path: '/home/acme/old' }),
], terminals: [], dispatches: [], runs: [] })
const cost = (tokens: number[], price: object | null = null) => ({ top: tokens.length > 0 ? { label: `acme ${tokens.indexOf(Math.max(...tokens))}`, tokens: Math.max(...tokens) } : null, workspaces: tokens.map((n, i) => ({ id: `w${i}`, kind: 'workspace', label: `acme ${i}`, project: 'acme', tokens: n, sessions: 1, workers: 0, workspaces: [], agentId: null })), tasks: [], price, money: {}, note: null, error: null })
const account = (key: string, label: string, windows: object[]) => ({ key, provider: 'claude', label, active: true, plan: null, note: null, windows })
// Every number here is made up
const ORCA = { started: 1_234, workedMs: 2345 * H, prs: 6, since: new Date(2020, 0, 2).getTime(), tokens: 7_800_000, activeDays: 9, cacheShare: 0.5, engines: ['Claude', 'Codex'], at: AT }
const snap = (over: object = {}): CanvasSnapshot => ({
  tree, at: AT, error: null, tokensToday: { total: null, since: null },
  accounts: { list: [account('k1', 'Claude', [{ label: 'Week', used: 77, resetsAt: Date.now() + 50 * H + 60_000 }, { label: '5h', used: 11, resetsAt: null }]), account('k2', 'Codex', [{ label: 'Week', used: 22, resetsAt: null }, { label: '5h', used: 0, resetsAt: null }])],
    forecast: { rows: [{ key: 'k1', windows: [{ label: 'Week', exhaustAt: Date.now() + 9 * H, beforeReset: true }] }] }, error: null },
  cost: cost([600_000_000, 1_000_000_000, 400_000_000]), logs: {}, extras: { bots: [], projects: {}, tokens: {} }, orca: ORCA,
  today: { digest: { since: SINCE, workers: { working: 2, waiting: 0, done: 3 }, stuck: 0, tokens: { spent: null, partial: false }, tightest: null }, entries: [] }, ...over,
}) as unknown as CanvasSnapshot
const seen = (s: CanvasSnapshot) => chipsOf(s).map((c) => `${c.group}: ${c.value} ${c.label}`)

test('every number, in the order limits, agents, what is active, tokens, Orca\'s statistics', () => {
  assert.deepEqual(seen(snap()), [
    'limits: 2 d 2 h to reset',
    'limits: in ~9 h runs out',
    'limits: 11% Claude \u00b7 5h',
    'limits: 22% Codex \u00b7 Week',
    'agents: 3 finished',
    'agents: 0 stuck',
    'agents: 1 subagent',
    'active: 1 live project',
    'active: 1 worktree',
    'active: 2 agents',
    'tokens: 1.0B acme 1, 50%',
    'orca: 1,234 agents started',
    'orca: 2,345 h worked',
    'orca: 6 PRs created',
    'orca: 7.8M total tokens',
    'orca: 9 active days',
    'orca: 50% cache share',
  ])
})

test('a number with no data has no chip and is never a 0', () => {
  const none = { accounts: { list: [], forecast: null, error: null }, cost: cost([]), today: null, at: null, orca: null }
  assert.deepEqual(seen(snap(none)), [])
  assert.deepEqual(seen(snap({ ...none, orca: undefined })), [])
  assert.deepEqual(seen(snap({ ...none, orca: { ...ORCA, started: null, workedMs: null, since: null, tokens: null, activeDays: null, cacheShare: null, engines: [] } })), ['orca: 6 PRs created'])
})

test('one account with one window: its reset only, and the window itself stays in the bar above', () => {
  const s = snap({ accounts: { list: [account('k', 'Claude', [{ label: 'Week', used: 77, resetsAt: Date.now() + 5 * H + 60_000 }])], forecast: null, error: null } })
  assert.deepEqual(seen(s).filter((x) => x.startsWith('limits')), ['limits: 5 h to reset'])
})

test('only Orca\'s own count is called total tokens; the plugin\'s stays in the Tokens pane, which says what it counts', () => {
  assert.equal(seen(snap()).filter((x) => /total token/.test(x)).length, 1)
  assert.equal(seen(snap({ orca: null })).filter((x) => /total token/.test(x)).length, 0)
  const pane = tokensHtml(cost([600_000_000, 1_000_000_000, 400_000_000]) as never, { total: null, since: null })
  assert.match(pane, /newest 200 sessions, of the workspaces it still lists/)
  assert.match(pane, /These sessions together<\/span><b>2\.0B<\/b>/)
})

test('each tooltip names its source and the time of the read; Orca\'s usage names the period and the engines', () => {
  for (const c of chipsOf(snap({ cost: cost([1000], { perMillion: 1, unit: 'USD' }) }))) assert.match(c.title, /read at 15:50/, c.label)
  const total = chipsOf(snap()).find((c) => c.label === 'total tokens')!
  assert.match(total.title, /^Claude, Codex in Orca's workspaces, last 30 days\. From Orca's own usage files/)
})

test('a label is text, never markup', () => {
  const evil = '<img src=x onerror=alert(1)>'
  const s = snap({ cost: { ...cost([5]), top: { label: evil, tokens: 5 } }, accounts: { list: [account('k', evil, [{ label: evil, used: 9, resetsAt: Date.now() + 5 * H }, { label: evil, used: 5, resetsAt: null }])], forecast: null, error: null } })
  assert.ok(!stripHtml(chipsOf(s)).includes('<img src=x'))
})

test('what left the bar for want of room is in the tooltips: since when the plugin and Orca count', () => {
  const title = (label: string) => chipsOf(snap()).find((c) => c.label === label)!.title
  assert.match(title('finished'), /since the plugin started at 09:12/)
  for (const l of ['agents started', 'worked', 'PRs created']) assert.match(title(l), /Counted since Jan 2, 2020/, l)
  assert.match(title('runs out'), /at the pace of the last hour/)
  assert.match(title('subagent'), /at work now/)
})

test('the workspace with most tokens is a workspace, also when its tokens stand under its pull request, and never Antigravity', () => {
  const trees = [worktree({ worktreeId: 'big', displayName: 'feat/big', branch: 'feat/big', isMainWorktree: false, linkedPR: 7 } as never), worktree({ worktreeId: 'small', displayName: 'feat/small', branch: 'feat/small', isMainWorktree: false })]
  const view = (...s: [string, string | null, number][]) => costView({ tree, worktrees: trees as never, price: null, agentTokens: {}, sessions: s.map(([sessionId, workspaceId, totalTokens]) => ({ sessionId, workspaceId, totalTokens })) })
  const chip = (c: ReturnType<typeof view>) => seen(snap({ cost: c })).filter((x) => x.startsWith('tokens'))
  const all = view(['a', 'big', 6_000_000], ['b', 'small', 1_000_000], ['agy:c', null, 13_000_000])
  assert.equal(chip(all).length, 1)
  assert.match(chip(all)[0], /^tokens: 6\.0M feat\/big.*, 30%$/)
  assert.deepEqual(chip(view(['agy:c', null, 9_000_000])), [])
})
