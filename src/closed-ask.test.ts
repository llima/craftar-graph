import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agent, worktree } from '../test-support/fixtures/acme'
import { MANY, ONE } from '../test-support/fixtures/question'
import { feedCards } from './canvas/views'
import { groupRows } from './canvas/dock-views'
import { cardOf, layoutCanvas } from './canvas/model'
import { buildTree } from './model'
import { buildDigest, newTodayMemory, noteStates } from './today'
import type { RawAgent, Tree } from './types'

const treeOf = (...agents: RawAgent[]): Tree => buildTree({ worktrees: [worktree({ agents })], terminals: [], dispatches: [], runs: [] })
const idle = (observedAt: number): RawAgent => ({ ...ONE.agent, programStatus: { state: 'idle', observedAt } })
const stateOf = (a: RawAgent) => Object.values(treeOf(a).agents)[0].state

test('an agent back at its prompt after a closed question needs nobody, in every place that shows the mark', () => {
  const tree = treeOf(idle(2000)), a = tree.agents['tA:l']
  assert.equal(a.state, 'done')
  assert.equal(cardOf(tree, a).look, 'done')
  assert.deepEqual(tree.projects[0].waiting, [])
  const extras = { bots: [], projects: {}, tokens: {} }
  assert.deepEqual(groupRows(layoutCanvas(tree, {}, extras)).map((r) => r.needs), [[]])
  assert.equal(feedCards(tree).length, 0)
  assert.equal(stateOf({ ...idle(2000), toolName: 'Bash', toolInput: 'touch acme.txt' }), 'done', 'a closed permission request too')
})

test('what is open, older, unsaid or another engine\'s still needs you', () => {
  for (const [what, a] of [
    ['open', ONE.agent],
    ['idle seen before it began to wait', idle(999)],
    ['no status', { ...ONE.agent, programStatus: null }],
    ['no time', { ...ONE.agent, programStatus: { state: 'idle' } }],
    ['another engine', { ...idle(2000), agentType: 'codex' }],
  ] as [string, RawAgent][]) assert.equal(stateOf(a), 'waiting', what)
})

test('a closed question is not noted as a finish', () => {
  const mem = newTodayMemory(0)
  noteStates(mem, treeOf(ONE.agent), 1)
  noteStates(mem, treeOf(idle(2000)), 2)
  assert.equal(mem.finished.size, 0)
  const digest = (a: RawAgent) => buildDigest({ tree: treeOf(a), tokensToday: null, accounts: [], since: 0 }).workers.done
  assert.deepEqual([digest(idle(2000)), digest({ ...ONE.agent, state: 'done', programStatus: null })], [0, 1])
})

test('an open question travels with the card, masked; nothing else does', () => {
  const secret = { ...MANY.agent, paneKey: 'tB:l', programStatus: { ...MANY.agent.programStatus, message: 'answer: Mail ops@acme.example? (Yes · No)' } }
  const tree = treeOf(secret, agent({ paneKey: 'tC:l' }))
  const asks = cardOf(tree, tree.agents['tB:l']).asks
  assert.match(asks ?? '', /^Mail .*\(Yes · No\)$/)
  assert.ok(!asks?.includes('ops@acme.example'))
  assert.equal(cardOf(tree, tree.agents['tB:l']).askedAt, secret.stateStartedAt)
  assert.equal(cardOf(tree, tree.agents['tC:l']).asks, undefined)
})
