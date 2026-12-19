import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildTree, liveTree } from './model'
import { agent, worktree } from '../test-support/fixtures/acme'
import type { RawWorktree } from './types'

const build = (worktrees: RawWorktree[]) => buildTree({ worktrees, terminals: [], dispatches: [], runs: [] })
const live = worktree({ worktreeId: 'wt-a', repo: 'acme-shop', agents: [agent({ paneKey: 'tA:l', address: 'term_a' })] })
const idle = (id: string, over: Partial<RawWorktree> = {}) => worktree({ worktreeId: id, repo: 'acme-shop', displayName: `feat/${id}`, branch: `feat/${id}`, isMainWorktree: false, ...over })

test('a worktree with no live agent is in the tree, flagged; an agent whose terminal is gone does not count', () => {
  const t = build([live, idle('i1'), idle('i2', { agents: [agent({ paneKey: 'tZ:l', hasLivePty: false })] }), idle('i3', { repo: 'acme-api' })])
  assert.deepEqual(t.projects.map((p) => [p.name, p.worktrees.map((w) => [w.id, w.idle ?? false])]), [
    ['acme-api', [['i3', true]]],
    ['acme-shop', [['wt-a', false], ['i1', true], ['i2', true]]],
  ])
  assert.ok(!('idle' in t.projects[1].worktrees[0]))
  assert.deepEqual(Object.keys(t.agents), ['tA:l'])
  assert.deepEqual(t.projects[1].worktrees[1].roots, [])
})

test('archived worktrees, a bot\'s and one with no id are left out', () => {
  const t = build([live, { ...idle('x1'), isArchived: true }, idle('x2', { bot: 'Acme Desk' }), idle('x3', { botHome: true }), { ...idle('x4'), worktreeId: undefined }])
  assert.deepEqual(t.projects.flatMap((p) => p.worktrees.map((w) => w.id)), ['wt-a'])
})

test('an idle worktree\'s texts are masked', () => {
  const t = build([idle('i1', { repo: 'acme ops@acme.example', displayName: 'fix ops@acme.example', branch: 'fix/ops@acme.example' })])
  assert.equal(t.projects.length, 1)
  assert.ok(!JSON.stringify([t.projects[0].name, t.projects[0].worktrees[0].label, t.projects[0].worktrees[0].branch]).includes('ops@acme.example'))
})

test('liveTree is the tree as it was before: no idle worktree, no project left empty, a worktree drawn elsewhere kept', () => {
  const kid = worktree({ worktreeId: 'wt-k', repo: 'acme-shop', branch: 'feat/k', displayName: 'feat/k', isMainWorktree: false, agents: [agent({ paneKey: 'tK:l', address: 'term_k', parentPaneKey: 'tA:l' })] })
  const full = build([live, kid, idle('i1'), idle('i3', { repo: 'acme-api' })])
  assert.deepEqual(liveTree(full), build([live, kid]))
  assert.deepEqual(liveTree(full).projects.map((p) => p.worktrees.map((w) => w.id)), [['wt-a', 'wt-k']])
  assert.equal(full.projects.length, 2, 'the full tree is not changed')
})
