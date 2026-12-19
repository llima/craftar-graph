import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CanvasSnapshot } from '../canvas-types'
import { buildTree } from '../model'
import { agent, worktree } from '../../test-support/fixtures/acme'
import { chipsOf, stripHtml } from './strip'
import { tokensHtml } from './dock-views'

const H = 3_600_000
const SINCE = new Date(2025, 2, 31, 8, 5).getTime(), AT = new Date(2025, 2, 31, 10, 20).getTime()
const tree = buildTree({ worktrees: [worktree({ agents: [agent({ paneKey: 'a:l', taskTitle: 'Build acme' })] })], terminals: [], dispatches: [], runs: [] })
const cost = (tokens: number[], price: object | null = null) => ({ workspaces: tokens.map((n, i) => ({ id: `w${i}`, kind: 'workspace', label: `acme ${i}`, project: 'acme', tokens: n, sessions: 1, workers: 0, workspaces: [], agentId: null })), tasks: [], price, money: {}, note: null, error: null })
// Every number here is made up
const ORCA = { started: 1_234, workedMs: 2345 * H, prs: 6, since: new Date(2020, 0, 2).getTime(), tokens: 7_800_000, activeDays: 9, engines: ['Claude', 'Codex'], at: AT }
const NONE = { started: null, workedMs: null, prs: null, since: null, tokens: null, activeDays: null, engines: [], at: AT }
// Limits, agents, a price and tokens are all known, so that a chip of theirs would show
const snap = (over: object = {}): CanvasSnapshot => ({
  tree, at: AT, error: null, tokensToday: { total: 5_000, since: SINCE },
  accounts: { list: [{ key: 'k1', provider: 'claude', label: 'Claude', active: true, plan: null, note: null, windows: [{ label: 'Week', used: 77, resetsAt: Date.now() + 50 * H }, { label: '5h', used: 11, resetsAt: null }] }], forecast: null, error: null },
  cost: cost([600_000_000, 1_400_000_000], { perMillion: 1, unit: 'USD' }), logs: {}, extras: { bots: [], projects: {}, tokens: {} }, orca: ORCA,
  today: { digest: { since: SINCE, workers: { working: 2, waiting: 0, done: 3 }, stuck: 0, tokens: { spent: null, partial: false }, tightest: null }, entries: [] }, ...over,
}) as unknown as CanvasSnapshot
const seen = (s: CanvasSnapshot) => chipsOf(s).map((c) => `${c.value} ${c.label}`)

test('the second bar has five numbers of Orca, in this order, and no other', () => {
  assert.deepEqual(seen(snap()), ['1,234 agents started', '2,345 h worked', '6 PRs created', '7.8M total tokens', '9 active days'])
})

test('a number with no data has no chip, and one that was counted as 0 has one', () => {
  assert.deepEqual(seen(snap({ orca: { ...NONE, prs: 6 } })), ['6 PRs created'])
  assert.deepEqual(seen(snap({ orca: { ...NONE, started: 0 } })), ['0 agents started'])
  assert.deepEqual(seen(snap({ orca: { ...NONE, prs: 1, workedMs: 5 * 60_000 } })), ['5 min worked', '1 PR created'])
})

test('with none of the five there is no bar at all, whatever else is known', () => {
  for (const orca of [null, undefined, NONE]) assert.equal(stripHtml(chipsOf(snap({ orca }))), '')
  const one = stripHtml(chipsOf(snap({ orca: { ...NONE, prs: 6 } })))
  assert.ok(one.startsWith('<div class="mstrip">') && one.endsWith('</div>'), one)
})

test('the Tokens pane says what it counts, with its own sum', () => {
  const pane = tokensHtml(cost([600_000_000, 1_400_000_000]) as never, { total: null, since: null })
  assert.match(pane, /newest 200 sessions, of the workspaces it still lists/)
  assert.match(pane, /These sessions together<\/span><b>2\.0B<\/b>/)
})

test('each tooltip names its source, the time of the read and what the number covers', () => {
  const chips = chipsOf(snap()), title = (label: string) => chips.find((c) => c.label === label)!.title
  for (const c of chips) assert.match(c.title, /read at 10:20$/, c.label)
  for (const l of ['agents started', 'worked', 'PRs created']) assert.match(title(l), /Counted since Jan 2, 2020\. From Orca's own statistics \(orca-stats\.json\)/, l)
  for (const l of ['total tokens', 'active days']) assert.match(title(l), /^Claude, Codex in Orca's workspaces, last 30 days\. From Orca's own usage files/, l)
})

test('what a chip says is text, never markup', () => {
  const html = stripHtml(chipsOf(snap({ orca: { ...ORCA, engines: ['<img src=x onerror=alert(1)>'] } })))
  assert.ok(html.includes('&lt;img') && !html.includes('<img src=x'), html)
})
