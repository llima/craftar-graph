import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cardOf, headerNumbers, layoutCanvas, lookOf } from './model'
import type { Tree, TreeAgent, TreeWorktree } from '../types'

function ag(id: string, over: Partial<TreeAgent> = {}): TreeAgent {
  return {
    id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
    stateSince: 1, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`, description: null, tool: null, toolInput: null,
    project: 'acme-shop', worktreeId: 'wt-a', worktreeSelector: null, worktreeLabel: 'feat/a', parentId: null, source: 'none',
    run: null, alsoClaimedBy: [], children: [], subagents: [], ...over,
  }
}
const wt = (id: string, roots: string[], branch = id): TreeWorktree => ({ id, label: branch, branch, path: `/home/acme/${id}`, isMain: false, worktreeSelector: null, roots })

function acmeTree(): Tree {
  const agents: Record<string, TreeAgent> = {
    c: ag('c', { role: 'coordinator', title: 'COORDENADOR', run: '2026-12-18-acme', children: ['a1', 'a2'], monitoring: true, updatedAt: 50 }),
    a1: ag('a1', { parentId: 'c', source: 'craftar-run', children: ['w1'], updatedAt: 40 }),
    a2: ag('a2', { parentId: 'c', source: 'craftar-run', state: 'waiting', updatedAt: 30 }),
    w1: ag('w1', { role: 'child', parentId: 'a1', source: 'orca', agentType: 'codex', handle: 'orca_session_id:w1', updatedAt: 45 }),
    b1: ag('b1', { worktreeId: 'wt-b', updatedAt: 99, project: 'acme-shop' }),
    d1: ag('d1', { worktreeId: 'wt-d', project: 'acme-api', state: 'done', updatedAt: 5 }),
  }
  return {
    projects: [
      { name: 'acme-shop', worktrees: [wt('wt-a', ['c']), wt('wt-b', ['b1']), wt('wt-idle', [])], waiting: ['a2'] },
      { name: 'acme-api', worktrees: [wt('wt-d', ['d1'])], waiting: [] },
    ],
    agents,
  }
}

test('S2: a card carries id, name, engine, state, project, branch and kind', () => {
  const t = acmeTree()
  assert.deepEqual(cardOf(t, t.agents.a1), { id: 'a1', name: 'acme a1', engine: 'claude', state: 'working', project: 'acme-shop', branch: 'wt-a', kind: 'terminal', look: 'working' })
  assert.equal(cardOf(t, t.agents.w1).kind, 'chat')
  assert.equal(cardOf(t, t.agents.w1).engine, 'codex')
})

test('a card look follows the mockup: needs you, waits for workers, working, done', () => {
  const t = acmeTree()
  assert.equal(lookOf(t.agents.a2), 'needs')
  assert.equal(lookOf(t.agents.c), 'waits')
  assert.equal(lookOf(t.agents.a1), 'working')
  assert.equal(lookOf(t.agents.d1), 'done')
})

test('frames: one per project, one tile per worktree with agents, idle worktrees folded into one row', () => {
  const l = layoutCanvas(acmeTree(), {})
  const projects = l.regions.filter((r) => r.kind === 'project')
  assert.deepEqual(projects.map((p) => p.name), ['acme-shop', 'acme-api'])
  const tiles = l.regions.filter((r) => r.kind === 'wt')
  assert.deepEqual(tiles.map((r) => r.id).sort(), ['wt-a', 'wt-b', 'wt-d'])
  const idle = l.regions.filter((r) => r.kind === 'idle')
  assert.equal(idle.length, 1)
  assert.deepEqual(idle[0].items?.map((i) => i.branch), ['wt-idle'])
  for (const r of l.regions) assert.ok(r.w > 0 && r.h > 0, r.id)
  assert.ok(l.width > 0 && l.height > 0)
})

test('tiles are ordered by attention: who needs you first, then the most recent activity', () => {
  const l = layoutCanvas(acmeTree(), {})
  const shop = l.regions.filter((r) => r.kind === 'wt' && r.project === 'acme-shop')
  // wt-a holds a waiting agent, so it comes first even though wt-b moved later
  assert.deepEqual(shop.map((r) => r.id), ['wt-a', 'wt-b'])
  assert.equal(shop[0].need, true)
  assert.equal(shop[1].need, false)
  assert.ok(shop[0].x <= shop[1].x || shop[0].y < shop[1].y)
})

test('a coordinator sits above its agents, a worker under its parent, smaller; lines link them by kind', () => {
  const l = layoutCanvas(acmeTree(), {})
  const n = Object.fromEntries(l.nodes.map((x) => [x.card.id, x]))
  assert.ok(n.c.y < n.a1.y)
  assert.ok(n.a1.y < n.w1.y)
  assert.equal(n.w1.size, 'worker')
  assert.equal(n.a1.size, 'agent')
  assert.ok(n.w1.w < n.a1.w)
  assert.equal(n.w1.workerOf, 'acme a1')
  const e = l.edges.map((x) => `${x.from}>${x.to}:${x.kind}`).sort()
  assert.deepEqual(e, ['a1>w1:link', 'c>a1:run', 'c>a2:run'])
})

test('console lines go on their card, and a card with none gets an empty list', () => {
  const l = layoutCanvas(acmeTree(), { a1: [{ k: 'say', t: 'acme ok' }] })
  const n = Object.fromEntries(l.nodes.map((x) => [x.card.id, x]))
  assert.deepEqual(n.a1.log, [{ k: 'say', t: 'acme ok' }])
  assert.deepEqual(n.b1.log, [])
})

test('B7: header numbers are working, waiting, tokens today, the busiest window, total tokens and cost with a price', () => {
  const t = acmeTree()
  const h = headerNumbers({
    tree: t,
    tokensToday: { total: 41_200_000, since: 0 },
    accounts: { list: [
      { key: 'k1', provider: 'claude', label: 'Claude', active: true, plan: null, windows: [{ label: 'week', used: 58, resetsAt: null }, { label: '5h', used: 12, resetsAt: null }], note: null },
      { key: 'k2', provider: 'codex', label: 'Codex', active: true, plan: null, windows: [{ label: 'week', used: 20, resetsAt: null }], note: null },
    ], forecast: null, error: null },
    cost: { workspaces: [
      { id: 'w1', kind: 'workspace', label: 'acme', project: 'acme-shop', tokens: 2_000_000, sessions: 1, workers: 0, workspaces: [], agentId: null },
      { id: 'w2', kind: 'workspace', label: 'acme2', project: 'acme-shop', tokens: 1_000_000, sessions: 1, workers: 0, workspaces: [], agentId: null },
    ], tasks: [], price: { perMillion: 2, unit: 'USD' }, money: {}, note: null, error: null },
  })
  assert.equal(h.working, 4) // c (watching its workers), a1, w1, b1
  assert.equal(h.waiting, 1)
  assert.equal(h.tokensToday, 41_200_000)
  assert.deepEqual(h.busiest && { label: h.busiest.label, pct: h.busiest.pct }, { label: 'Claude · week', pct: 58 })
  assert.equal(h.totalTokens, 3_000_000)
  assert.equal(h.cost, '6.00 USD')
})

test('B7: no price means no cost, no accounts means no busiest window', () => {
  const h = headerNumbers({
    tree: { projects: [], agents: {} }, tokensToday: { total: null, since: null },
    accounts: { list: [], forecast: null, error: null },
    cost: { workspaces: [], tasks: [], price: null, money: {}, note: null, error: null },
  })
  assert.equal(h.busiest, null)
  assert.equal(h.cost, null)
  assert.equal(h.tokensToday, null)
  assert.equal(h.totalTokens, 0)
})
