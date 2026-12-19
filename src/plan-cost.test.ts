import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'
import { buildTree } from './model'
import { costView } from './cost'
import { parsePrice } from './price'

const tree = buildTree({
  worktrees: [
    worktree({ agents: [agent({ paneKey: 'tC:l', address: 'term_c', taskTitle: 'Coordinate acme' }), agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme' })] }),
    worktree({ worktreeId: 'wt-x', displayName: 'feat/acme-x', branch: 'feat/acme-x', isMainWorktree: false, linkedPR: 42, agents: [] }),
    worktree({ worktreeId: 'wt-y', displayName: 'feat/acme-y', branch: 'feat/acme-y', isMainWorktree: false, linkedPR: 42, agents: [] }),
  ],
  terminals: [terminal('term_c', 'tC', 'l'), terminal('term_a', 'tA', 'l')],
  dispatches: [],
  runs: [{ run: 'r', coordinator: 'term_c', agents: ['term_a'] }],
})
const worktrees = [
  worktree({}),
  worktree({ worktreeId: 'wt-x', displayName: 'feat/acme-x', linkedPR: 42 }),
  worktree({ worktreeId: 'wt-y', displayName: 'feat/acme-y', linkedPR: 42 }),
]

test('Cost: tokens per workspace, one row per PR, and per task with its agents', () => {
  const v = costView({
    tree, worktrees, price: null,
    sessions: [
      { sessionId: 's1', workspaceId: 'wt-main', totalTokens: 1000 },
      { sessionId: 's2', workspaceId: 'wt-x', totalTokens: 300 },
      { sessionId: 's3', workspaceId: 'wt-y', totalTokens: 200 },
    ],
    agentTokens: { 'tC:l': 100, 'tA:l': 900 },
  })
  assert.deepEqual(v.workspaces.map((w) => [w.kind, w.label, w.tokens]), [['workspace', 'acme-portal · main', 1000], ['pr', 'PR #42', 500]])
  assert.deepEqual(v.tasks.map((t) => [t.agentId, t.tokens, t.workers]), [['tC:l', 1000, 1]])
  assert.deepEqual(v.money, {})
})

test('Cost: money only with a price; no history is said, not guessed', () => {
  const price = parsePrice('3 $')
  assert.ok(price)
  const v = costView({ tree, worktrees, price, sessions: [{ sessionId: 's1', workspaceId: 'wt-main', totalTokens: 2_000_000 }], agentTokens: {} })
  assert.equal(v.money[v.workspaces[0].id], '6.00 $')
  const none = costView({ tree, worktrees, price: null, sessions: null, agentTokens: {} })
  assert.deepEqual(none.workspaces, [])
  assert.equal(none.error, 'Session history is not available')
})
