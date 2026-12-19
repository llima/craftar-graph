import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'
import { buildTree } from './model'
import { canOpenSession, details } from './view'

const tree = buildTree({
  worktrees: [
    worktree({ agents: [
      agent({ paneKey: 'tC:l', address: 'term_c', taskTitle: 'Coordinate acme' }),
      agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme', state: 'waiting', toolName: 'Bash', toolInput: 'npm test',
        subagents: [{ id: 's1', agentType: 'Explore', description: 'Read acme', state: 'working', startedAt: 1 }] }),
      agent({ paneKey: 'tK:l', address: 'term_k', agentType: 'kiro', taskTitle: 'Kiro on acme', parentPaneKey: 'tA:l' }),
    ] }),
    worktree({ worktreeId: 'wt-x', displayName: 'feat/acme-x', branch: 'feat/acme-x', isMainWorktree: false, path: '/home/acme/acme-portal/.worktrees/feat/acme-x',
      agents: [agent({ paneKey: 'tX:l', address: 'term_x', taskTitle: 'Acme x' })] }),
  ],
  terminals: [terminal('term_c', 'tC', 'l'), terminal('term_a', 'tA', 'l'), terminal('term_x', 'tX', 'l')],
  dispatches: [],
  runs: [{ run: '2026-12-17-acme', coordinator: 'term_c', agents: ['term_a', 'term_x'] }],
})

test('an item tells its description, state, link source and worktree', () => {
  const rows = Object.fromEntries(details('tA:l', tree, Date.now()).map((r) => [r.label, r.value]))
  assert.equal(rows.Description, 'Build acme')
  assert.match(rows.State, /^waiting/)
  assert.equal(rows.Link, 'craftar run (2026-12-17-acme)')
  assert.equal(rows.Worktree, 'acme-portal · main')
  assert.equal(rows.Tool, 'Bash: npm test')
  const k = Object.fromEntries(details('tK:l', tree, Date.now()).map((r) => [r.label, r.value]))
  assert.equal(k.Link, 'Orca')
  assert.deepEqual(details('nope', tree, Date.now()), [])
})

test('no dash in any detail, and only an agent with a terminal opens', () => {
  const text = JSON.stringify(Object.keys(tree.agents).map((id) => details(id, tree, 1)))
  assert.doesNotMatch(text, /[\u2013\u2014]/)
  assert.equal(canOpenSession('tA:l', tree), true)
  assert.equal(canOpenSession('nope', tree), false)
})
