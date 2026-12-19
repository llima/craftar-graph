import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildDigest, digestPairs, newTodayMemory, noteStates, todayEntries } from './today'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

const now = 1_800_000_000_000
const tree = (state: string) => buildTree({
  worktrees: [worktree({ agents: [
    agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme', state }),
    agent({ paneKey: 'tB:l', address: 'term_b', taskTitle: 'Ask acme', state: 'waiting' }),
  ] })],
  terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l')], dispatches: [], runs: [],
})

test('Today: waiting, stuck, finished since start, cleanup and tight limits, newest first', () => {
  const since = now - 3_600_000
  const mem = newTodayMemory(since)
  noteStates(mem, tree('working'), now - 600_000)
  // Create tree with done agent that has stateStartedAt since the start
  const t = buildTree({
    worktrees: [worktree({ agents: [
      agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme', state: 'done', stateStartedAt: since + 60_000 }),
      agent({ paneKey: 'tB:l', address: 'term_b', taskTitle: 'Ask acme', state: 'waiting' }),
    ] })],
    terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l')], dispatches: [], runs: [],
  })
  noteStates(mem, t, now)
  t.agents['tB:l'].stuck = { kind: 'permission', minutes: 12 }
  const accounts = [{ key: '8a1b2c3d4e5f', provider: 'claude', label: 'Claude 8a1b2c, max_5x', active: true, plan: 'max_5x', note: null,
    windows: [{ label: 'Session', used: 36, resetsAt: null }, { label: 'Week', used: 82, resetsAt: null }] }]
  const cleanup = [{ id: 'wt-old', project: 'acme-portal', name: 'feat/acme-old', keep: null, lastActive: now - 30 * 86_400_000 }] as never
  const e = todayEntries({ tree: t, mem, cleanup, accounts, now })
  const kinds = e.map((x) => `${x.kind}:${x.agentId ?? x.id}`)
  assert.ok(kinds.includes('done:tA:l'), kinds.join(' '))
  assert.ok(kinds.includes('waiting:tB:l'), kinds.join(' '))
  assert.ok(kinds.includes('cleanup:wt-old'), kinds.join(' '))
  assert.ok(e.some((x) => x.kind === 'limit' && /Week: 82% used/.test(x.line)))
  assert.ok(!e.some((x) => x.kind === 'limit' && /Session/.test(x.line)))
  assert.match(e.find((x) => x.kind === 'waiting')!.line, /permission request/)
  for (let i = 1; i < e.length; i++) assert.ok(e[i - 1].at >= e[i].at)
  const d = buildDigest({ tree: t, tokensToday: { total: 12_345, since: null }, accounts, since: mem.since })
  assert.deepEqual(d.workers, { working: 0, waiting: 1, done: 1 })
  assert.deepEqual(d.tightest, { label: 'Claude 8a1b2c, max_5x Week', used: 82 })
  assert.deepEqual(d.tokens, { spent: 12_345, partial: false })
  assert.deepEqual(digestPairs({ ...d, since: new Date(2025, 2, 31, 8, 5).getTime() }).map((p) => `${p.label}: ${p.value}`), ['Working: 0', 'Waiting: 1', 'Finished since 08:05: 1', 'Tokens today: 12.3k', 'Tightest limit: Claude 8a1b2c, max_5x Week 82%'])
})

test('a cleanup Today entry carries its masked row', () => {
  const t = buildTree({ worktrees: [worktree({ agents: [] })], terminals: [], dispatches: [], runs: [] })
  const e = todayEntries({ tree: t, mem: newTodayMemory(0), accounts: [], now: 1_800_000_000_000,
    cleanup: [{ id: 'wt-old', worktreeId: 'wt-old', project: 'acme-portal', name: 'feat/acme-old ops@acme.example', keep: null, lastActive: 1_800_000_000_000 - 20 * 86_400_000, merge: 'merged', outcome: 'done for ops@acme.example' }] as never })
  const c = e.find((x) => x.kind === 'cleanup') as unknown as { row: { name: string; idleDays: number; outcome: string } }
  assert.equal(c.row.idleDays, 20)
  assert.ok(!JSON.stringify(c).includes('ops@acme.example'))
})
