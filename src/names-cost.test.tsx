import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

test('an agent is named by its own conversation, not by its workspace', () => {
  const t = buildTree({
    worktrees: [worktree({ agents: [
      agent({ paneKey: 'tA:l', address: 'term_a', conversationName: 'AGENT 7: acme build' }),
      agent({ paneKey: 'tB:l', address: 'term_b', conversationName: 'COORDINATOR' }),
      agent({ paneKey: 'structured-agent-session-s1:x', address: 'orca_session_id:s1', conversationName: 'main' }),
    ] })],
    terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l')], dispatches: [], runs: [],
  })
  assert.equal(t.agents['tA:l'].title, 'AGENT 7: acme build')
  assert.equal(t.agents['tB:l'].title, 'COORDINATOR')
  assert.equal(t.agents['structured-agent-session-s1:x'].title, 'acme-portal · main', 'a name equal to the workspace keeps the workspace label')
})

test('a task title still wins over the conversation name', () => {
  const t = buildTree({
    worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme', conversationName: 'AGENT 7' })] })],
    terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [],
  })
  assert.equal(t.agents['tA:l'].title, 'Build acme')
})

test('a conversation name is masked and a branch equal name is skipped', () => {
  const t = buildTree({
    worktrees: [worktree({ displayName: 'acme work', branch: 'feat/acme-x', isMainWorktree: false, agents: [
      agent({ paneKey: 'tA:l', address: 'term_a', conversationName: 'mail ops@acme.example' }),
      agent({ paneKey: 'tB:l', address: 'term_b', conversationName: 'feat/acme-x' }),
    ] })],
    terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l')], dispatches: [], runs: [],
  })
  assert.doesNotMatch(t.agents['tA:l'].title, /ops@acme\.example/)
  assert.match(t.agents['tA:l'].title, /^mail /)
  assert.notEqual(t.agents['tB:l'].title, 'feat/acme-x', 'a name equal to the branch is skipped')
})
