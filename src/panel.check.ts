// Check scenarios for `orca plugin check`: the panel on synthetic data.
// This file is ours (not ported from Swarm Graph).

import { defineCheck } from 'orca/testing'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'
import { buildTree } from './model'
import { buildDigest } from './today'

const T0 = Date.now()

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
          lastAssistantMessage: 'Which colour should the acme door have?\nprogress 40%',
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

acmeTree.agents['tX:l'].stuck = { kind: 'idle', minutes: 45 }

// Every state, many times over, in two projects
const STATES = [{ state: 'waiting', lastAssistantMessage: 'Which colour should the acme door have?' }, { state: 'working' }, { state: 'working', workingMode: 'monitoring' }, { state: 'done' }]
const crowd = (project: string) => worktree({
  worktreeId: `wt-${project}`, repo: project, path: `/home/acme/${project}`,
  agents: Array.from({ length: 24 }, (_, i) => agent({ paneKey: `${project}${i}:l`, address: `term_${project}${i}`, conversationName: `${project} ${i}`, prompt: `Build part ${i} of the acme portal and say what is left`, stateStartedAt: T0 - i * 600_000, ...STATES[i % 4] })),
})
const manyTree = buildTree({ worktrees: [crowd('acme-portal'), crowd('acme-shop')], terminals: [], dispatches: [], runs: [] })

// Names and tasks far wider than the panel, one of them a single unbroken word
const WORD = 'acme'.repeat(60)
const longTree = buildTree({
  worktrees: [worktree({ agents: [
    agent({ paneKey: 'l1:l', address: 'term_l1', conversationName: WORD, prompt: WORD, state: 'waiting', lastAssistantMessage: WORD }),
    agent({ paneKey: 'l2:l', address: 'term_l2', conversationName: 'The agent that builds every page of the acme portal '.repeat(6), prompt: `/home/acme/${WORD}` }),
  ] })],
  terminals: [], dispatches: [], runs: [],
})
longTree.agents['l2:l'].stuck = { kind: 'loop', count: 6, what: WORD }

/** A snapshot as the worker gives it, with today's digest and list. */
const snapshot = (tree: typeof acmeTree) => ({
  tree, at: T0, error: null,
  today: {
    digest: buildDigest({ tree, tokensToday: { total: 150_000, since: null }, accounts: [], since: T0 - 3_600_000 }),
    entries: [
      ...Object.values(tree.agents).slice(0, 6).map((a) => ({ kind: 'done' as const, id: a.id, at: T0 - 600_000, title: a.title, line: 'finished', agentId: a.id })),
      { kind: 'limit' as const, id: 'acme:Week', at: T0, title: 'Claude', line: 'Week: 77% used', agentId: null },
    ],
  },
})
const scenario = (answer: object) => ({ requests: { 'graph.snapshot': () => answer, 'graph.open': () => ({ ok: true }), 'graph.canvas.open': () => ({ ok: true }) } })

export default defineCheck({
  acme: scenario(snapshot(acmeTree)),
  many: scenario(snapshot(manyTree)),
  long: scenario(snapshot(longTree)),
  empty: scenario({ tree: emptyTree, at: T0, error: null }),
  error: scenario({ tree: emptyTree, at: null, error: 'Orca CLI not found' }),
})
