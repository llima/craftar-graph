// Check scenarios for `orca plugin check`: the panel on synthetic data.
// This file is ours (not ported from Swarm Graph).

import { defineCheck } from 'orca/testing'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'
import { buildTree } from './model'

// Acme scenario: a craftar run coordinator with two agents, one waiting,
// one child Kiro agent by parentPaneKey, one agent with two subagents,
// and an agent in a second worktree.
const acmeTree = buildTree({
  worktrees: [
    worktree({
      agents: [
        agent({ paneKey: 'tC:l', address: 'term_c', taskTitle: 'Coordinate acme' }),
        agent({
          paneKey: 'tA:l',
          address: 'term_a',
          taskTitle: 'Build acme',
          state: 'waiting',
          toolName: 'Bash',
          toolInput: 'npm test',
          subagents: [
            { id: 's1', agentType: 'Explore', description: 'Read acme files', state: 'working', startedAt: 1 },
            { id: 's2', agentType: 'Search', description: 'Find imports', state: 'done', startedAt: 2 },
          ],
        }),
        agent({ paneKey: 'tK:l', address: 'term_k', agentType: 'kiro', taskTitle: 'Kiro on acme', parentPaneKey: 'tA:l' }),
      ],
    }),
    worktree({
      worktreeId: 'wt-x',
      displayName: 'feat/acme-x',
      branch: 'feat/acme-x',
      isMainWorktree: false,
      path: '/home/acme/acme-portal/.worktrees/feat/acme-x',
      agents: [agent({ paneKey: 'tX:l', address: 'term_x', taskTitle: 'Acme x' })],
    }),
  ],
  terminals: [
    terminal('term_c', 'tC', 'l'),
    terminal('term_a', 'tA', 'l'),
    terminal('term_k', 'tK', 'l'),
    terminal('term_x', 'tX', 'l'),
  ],
  dispatches: [],
  runs: [{ run: '2026-12-17-acme', coordinator: 'term_c', agents: ['term_a', 'term_x'] }],
})

// Empty scenario: no projects
const emptyTree = buildTree({
  worktrees: [],
  terminals: [],
  dispatches: [],
  runs: [],
})

export default defineCheck({
  acme: {
    requests: {
      'graph.snapshot': () => ({
        tree: acmeTree,
        at: Date.now(),
        error: null,
        direction: { path: '/home/acme/plan.md', plans: [{ file: 'plan.md', title: 'Ship acme', goal: 'Ship acme portal', items: ['Write tests', 'Fix bugs'], updatedAt: Date.now() }], error: null },
        cost: { workspaces: [{ id: 'ws:wt1', kind: 'workspace', label: 'acme portal main', project: 'acme-portal', tokens: 500000, sessions: 2, workers: 0, workspaces: ['main'], agentId: null }], tasks: [], price: null, money: {}, error: null },
        tokensToday: { total: 150000, since: Date.now() - 3600000 },
      }),
      'graph.collapsed.get': () => ({}),
      'graph.collapsed.set': () => ({ ok: true }),
    },
  },
  empty: {
    requests: {
      'graph.snapshot': () => ({ tree: emptyTree, at: Date.now(), error: null }),
      'graph.collapsed.get': () => ({}),
      'graph.collapsed.set': () => ({ ok: true }),
    },
  },
  error: {
    requests: {
      'graph.snapshot': () => ({ tree: emptyTree, at: null, error: 'Orca CLI not found' }),
      'graph.collapsed.get': () => ({}),
      'graph.collapsed.set': () => ({ ok: true }),
    },
  },
})
