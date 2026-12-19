import { test } from 'orca/testing'
import assert from 'node:assert/strict'
import { buildTree } from './model'
import { stuckText } from './stuck'
import { todayEntries, newTodayMemory } from './today'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

const T = buildTree({
  worktrees: [worktree({ repo: 'acme-portal', agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme' })] })],
  terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [],
})

test('stuck minutes read in hours past sixty; Today keeps four limits', () => {
  assert.equal(stuckText({ kind: 'idle', minutes: 90 }), 'no activity for 1 h 30 min')
  const windows = [80, 81, 82, 83, 84, 85].map((used, i) => ({ label: `W${i}`, used, resetsAt: null }))
  const e = todayEntries({ tree: T, mem: newTodayMemory(0), accounts: [{ key: '8a1b2c3d4e5f', provider: 'claude', label: 'Claude 8a1b2c', active: true, plan: null, note: null, windows }], now: 1 })
  assert.equal(e.filter((x) => x.kind === 'limit').length, 4)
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
