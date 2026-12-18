import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'
import { buildTree } from './model'
import { details, openTarget, viewItems } from './view'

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

test('the tree reads project, waiting, worktree, coordinator, agent, child and subagent', () => {
  const items = viewItems(tree)
  assert.equal(items.length, 1)
  const p = items[0]
  assert.equal(p.key, 'project:acme-portal')
  assert.equal(p.children![0].key, 'waiting:tA:l')
  assert.equal(p.children![0].label, 'Waiting: Build acme')
  const main = p.children!.find((c) => c.key === 'wt:wt-main')!
  const coord = main.children![0]
  assert.equal(coord.key, 'tC:l')
  const kids = coord.children!.map((c) => c.key)
  assert.deepEqual([...kids].sort(), ['tA:l', 'tX:l'])
  const a = coord.children!.find((c) => c.key === 'tA:l')!
  assert.deepEqual(a.children!.map((c) => c.key), ['tK:l', 'sub:tA:l:s1'])
  assert.match(a.description!, /waiting, Claude Code, Bash/)
  const x = coord.children!.find((c) => c.key === 'tX:l')!
  assert.match(x.description!, /in feat\/acme-x/)
  const wx = p.children!.find((c) => c.key === 'wt:wt-x')!
  assert.deepEqual(wx.children ?? [], [])
})

test('criterion 8 (panel side): what a click opens', () => {
  assert.equal(openTarget('project:acme-portal', tree), null)
  assert.equal(openTarget('wt:wt-main', tree), null)
  assert.equal(openTarget('tC:l', tree), 'tC:l')
  assert.equal(openTarget('tK:l', tree), 'tK:l')
  assert.equal(openTarget('waiting:tA:l', tree), 'tA:l')
  assert.equal(openTarget('sub:tA:l:s1', tree), 'tA:l')
  assert.equal(openTarget('nope', tree), null)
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
  assert.deepEqual(details('project:acme-portal', tree, Date.now()), [])
})

test('no dash in any label or description the view draws', () => {
  const text = JSON.stringify(viewItems(tree))
  assert.doesNotMatch(text, /[\u2013\u2014]/)
})
