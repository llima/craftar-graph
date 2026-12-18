import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'
import { buildTree, sourceLabel } from './model'

const empty = { terminals: [], dispatches: [], runs: [] }

test('criterion 2: a craftar run draws its coordinator with two agents under it, marked craftar run', () => {
  const t = buildTree({
    worktrees: [worktree({ agents: [
      agent({ paneKey: 'tC:lC', address: 'term_c' }),
      agent({ paneKey: 'tA:l1', address: 'term_a1' }),
      agent({ paneKey: 'tB:l2', address: 'term_a2' }),
    ] })],
    terminals: [terminal('term_c', 'tC', 'lC'), terminal('term_a1', 'tA', 'l1'), terminal('term_a2', 'tB', 'l2')],
    dispatches: [],
    runs: [{ run: '2026-12-17-acme', coordinator: 'term_c', agents: ['term_a1', 'term_a2'] }],
  })
  const c = t.agents['tC:lC']
  assert.equal(c.role, 'coordinator')
  assert.equal(c.run, '2026-12-17-acme')
  assert.deepEqual([...c.children].sort(), ['tA:l1', 'tB:l2'])
  for (const id of ['tA:l1', 'tB:l2']) {
    assert.equal(t.agents[id].parentId, 'tC:lC')
    assert.equal(sourceLabel(t.agents[id].source), 'craftar run')
  }
  assert.deepEqual(t.projects[0].worktrees[0].roots, ['tC:lC'])
})

test('criterion 3: parentPaneKey draws an agent under its parent, marked Orca', () => {
  const t = buildTree({ ...empty, worktrees: [worktree({ agents: [
    agent({ paneKey: 'tP:l1', address: 'term_p' }),
    agent({ paneKey: 'tK:l1', address: 'term_k', parentPaneKey: 'tP:l1', agentType: 'kiro' }),
  ] })] })
  assert.equal(t.agents['tK:l1'].parentId, 'tP:l1')
  assert.equal(t.agents['tK:l1'].role, 'child')
  assert.equal(sourceLabel(t.agents['tK:l1'].source), 'Orca')
})

test('criterion 4: a worker-list row with coordinatedFrom draws its worker under that coordinator', () => {
  const t = buildTree({ ...empty, worktrees: [worktree({ agents: [
    agent({ paneKey: 'tC:l1', address: 'term_coord' }),
    agent({ paneKey: 'tW:l1', address: 'term_work' }),
  ] })], dispatches: [{ dispatchId: 'd1', taskId: 'task_1', runId: 'run_1', agentTerminalHandle: 'term_work', coordinatedFrom: 'term_coord', resource: null }] })
  assert.equal(t.agents['tW:l1'].parentId, 'tC:l1')
  assert.equal(sourceLabel(t.agents['tW:l1'].source), 'Orca orchestration')
  assert.equal(t.agents['tC:l1'].role, 'coordinator')
})

test('criterion 5: subagents show their description and state under their agent', () => {
  const t = buildTree({ ...empty, worktrees: [worktree({ agents: [
    agent({ paneKey: 'tA:l1', address: 'term_a', subagents: [
      { id: 's1', agentType: 'Explore', description: 'Find the acme config loader', state: 'working', startedAt: 1 },
      { id: 's2', agentType: 'Plan', description: 'Plan the acme rollout', state: 'done', startedAt: 2 },
    ] }),
  ] })] })
  assert.deepEqual(t.agents['tA:l1'].subagents.map((s) => [s.description, s.state]),
    [['Find the acme config loader', 'working'], ['Plan the acme rollout', 'done']])
})

test('criterion 6: an agent with no recorded link sits under its worktree, marked no recorded link', () => {
  const t = buildTree({ ...empty, worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l1', address: 'term_a' })] })] })
  assert.equal(t.agents['tA:l1'].parentId, null)
  assert.equal(sourceLabel(t.agents['tA:l1'].source), 'no recorded link')
  assert.deepEqual(t.projects[0].worktrees[0].roots, ['tA:l1'])
})

test('the first source in order wins: parentPaneKey over orchestration over a craftar run', () => {
  const t = buildTree({
    worktrees: [worktree({ agents: [
      agent({ paneKey: 'tP:l1', address: 'term_p' }),
      agent({ paneKey: 'tC:l1', address: 'term_c' }),
      agent({ paneKey: 'tX:l1', address: 'term_x', parentPaneKey: 'tP:l1' }),
    ] })],
    terminals: [terminal('term_c', 'tC', 'l1'), terminal('term_x', 'tX', 'l1')],
    dispatches: [{ dispatchId: 'd', taskId: 't', runId: 'r', agentTerminalHandle: 'term_x', coordinatedFrom: 'term_c', resource: null }],
    runs: [{ run: 'r1', coordinator: 'term_c', agents: ['term_x'] }],
  })
  assert.equal(t.agents['tX:l1'].parentId, 'tP:l1')
  assert.equal(t.agents['tX:l1'].source, 'orca')
})

test('a pane claimed by two runs goes under the run that sorts last; the other is named', () => {
  const t = buildTree({
    worktrees: [worktree({ agents: [
      agent({ paneKey: 'tC1:l', address: 'term_c1' }), agent({ paneKey: 'tC2:l', address: 'term_c2' }),
      agent({ paneKey: 'tA:l', address: 'term_a' }),
    ] })],
    terminals: [terminal('term_c1', 'tC1', 'l'), terminal('term_c2', 'tC2', 'l'), terminal('term_a', 'tA', 'l')],
    dispatches: [],
    runs: [
      { run: '2026-12-01-acme', coordinator: 'term_c1', agents: ['term_a'] },
      { run: '2026-12-17-acme', coordinator: 'term_c2', agents: ['term_a'] },
    ],
  })
  assert.equal(t.agents['tA:l'].parentId, 'tC2:l')
  assert.equal(t.agents['tA:l'].run, '2026-12-17-acme')
  assert.deepEqual(t.agents['tA:l'].alsoClaimedBy, ['2026-12-01-acme'])
})

test('a stale handle, a run without coordinator and a dead terminal give no node and no edge', () => {
  const t = buildTree({
    worktrees: [worktree({ agents: [
      agent({ paneKey: 'tA:l', address: 'term_a' }),
      agent({ paneKey: 'tD:l', address: 'term_dead', hasLivePty: false }),
    ] })],
    terminals: [terminal('term_a', 'tA', 'l')],
    dispatches: [],
    runs: [
      { run: 'r-stale', coordinator: 'term_gone', agents: ['term_a'] },
      { run: 'r-nocoord', coordinator: null, agents: ['term_a'] },
    ],
  })
  assert.equal(t.agents['tD:l'], undefined)
  assert.equal(t.agents['tA:l'].parentId, null)
  assert.equal(t.agents['tA:l'].source, 'none')
})

test('an agent in another worktree is drawn under its coordinator, not as a root of its own worktree', () => {
  const t = buildTree({
    worktrees: [
      worktree({ agents: [agent({ paneKey: 'tC:l', address: 'term_c' })] }),
      worktree({ worktreeId: 'wt-x', displayName: 'feat/acme-x', branch: 'feat/acme-x', isMainWorktree: false, path: '/home/acme/acme-portal/.worktrees/feat/acme-x', agents: [agent({ paneKey: 'tA:l', address: 'term_a' })] }),
    ],
    terminals: [terminal('term_c', 'tC', 'l'), terminal('term_a', 'tA', 'l')],
    dispatches: [],
    runs: [{ run: 'r', coordinator: 'term_c', agents: ['term_a'] }],
  })
  const wts = t.projects[0].worktrees
  assert.deepEqual(wts.map((w) => w.roots), [['tC:l'], []])
  assert.equal(t.agents['tA:l'].worktreeLabel, 'feat/acme-x')
})

test('waiting agents are listed at the top of their project, coordinators first', () => {
  const t = buildTree({
    worktrees: [worktree({ agents: [
      agent({ paneKey: 'tA:l', address: 'term_a', state: 'waiting', stateStartedAt: 1 }),
      agent({ paneKey: 'tC:l', address: 'term_c', state: 'blocked', stateStartedAt: 5 }),
    ] })],
    terminals: [terminal('term_c', 'tC', 'l'), terminal('term_a', 'tA', 'l')],
    dispatches: [],
    runs: [{ run: 'r', coordinator: 'term_c', agents: ['term_a'] }],
  })
  assert.deepEqual(t.projects[0].waiting, ['tC:l', 'tA:l'])
})

test('criterion 10 (model side): no token or e-mail address of the data reaches a text', () => {
  const t = buildTree({ ...empty, worktrees: [worktree({ agents: [agent({
    paneKey: 'tA:l', address: 'term_a',
    taskTitle: 'Deploy acme with key sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA for dev@acme.example',
    prompt: 'use ghp_A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8',
    toolName: 'Bash', toolInput: 'curl -H "Authorization: Bearer abcdefghijklmnopqrstuvwxyz0123456789" https://acme.example',
    subagents: [{ id: 's', agentType: 'Explore', description: 'mail ops@acme.example', state: 'working', startedAt: 1 }],
  })] })] })
  const text = JSON.stringify(t)
  for (const secret of ['sk-ant-api03-AAAA', 'ghp_A1b2', 'dev@acme.example', 'ops@acme.example', 'abcdefghijklmnopqrstuvwxyz0123456789']) {
    assert.ok(!text.includes(secret), secret)
  }
})

test('a dispatched worker linked by parentPaneKey is marked Orca orchestration and its parent a coordinator', () => {
  // Measured on a live Orca: coordinatedFrom holds a paired peer's home label, never a local handle, so a
  // local dispatch reaches the tree through parentPaneKey; worker-list still names the worker's terminal.
  const t = buildTree({ ...empty, worktrees: [worktree({ agents: [
    agent({ paneKey: 'tC:l1', address: 'term_coord' }),
    agent({ paneKey: 'tW:l1', address: 'term_work', parentPaneKey: 'tC:l1', agentType: 'kiro' }),
    agent({ paneKey: 'tR:l1', address: 'term_res', parentPaneKey: 'tC:l1', agentType: 'kiro' }),
  ] })], dispatches: [
    { dispatchId: 'd1', taskId: 'task_1', runId: 'run_1', agentTerminalHandle: 'term_work', coordinatedFrom: null, resource: null },
    { dispatchId: 'd2', taskId: 'task_2', runId: 'run_1', agentTerminalHandle: null, coordinatedFrom: null, resource: { endpointIncarnation: null, terminalHandle: 'term_res' } },
  ] })
  for (const id of ['tW:l1', 'tR:l1']) {
    assert.equal(t.agents[id].parentId, 'tC:l1')
    assert.equal(sourceLabel(t.agents[id].source), 'Orca orchestration')
    assert.equal(t.agents[id].role, 'agent')
  }
  assert.equal(t.agents['tC:l1'].role, 'coordinator')
  assert.deepEqual([...t.agents['tC:l1'].children].sort(), ['tR:l1', 'tW:l1'])
})

test('a parentPaneKey child stays Orca when worker-list does not name it, or names it with coordinatedFrom', () => {
  const t = buildTree({ ...empty, worktrees: [worktree({ agents: [
    agent({ paneKey: 'tC:l1', address: 'term_coord' }),
    agent({ paneKey: 'tN:l1', address: 'term_none', parentPaneKey: 'tC:l1' }),
    agent({ paneKey: 'tQ:l1', address: 'term_peer', parentPaneKey: 'tC:l1' }),
  ] })], dispatches: [
    { dispatchId: 'd1', taskId: 'task_1', runId: 'run_1', agentTerminalHandle: 'term_peer', coordinatedFrom: 'acme-peer', resource: null },
  ] })
  for (const id of ['tN:l1', 'tQ:l1']) {
    assert.equal(t.agents[id].parentId, 'tC:l1')
    assert.equal(sourceLabel(t.agents[id].source), 'Orca')
    assert.equal(t.agents[id].role, 'child')
  }
  assert.equal(t.agents['tC:l1'].role, 'agent')
})
