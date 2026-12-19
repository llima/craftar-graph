import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layoutCanvas } from './model'
import { buildTree } from '../model'
import { viewItems, type ViewItem } from '../view'
import type { RawDispatch, RawTerminal, RunHandles, Tree, TreeAgent, TreeWorktree } from '../types'
import { agent, terminal, worktree } from '../../test-support/fixtures/acme'
import { by, checkDrawing, drawn } from '../../test-support/canvas-check'

// One worktree: a coordinator, its run's agents 16, 17 and 18, three workers agent 16 dispatched and one of agent 18
const CAST: [id: string, title: string, parent: string | null][] = [
  ['c', 'COORDENADOR', null], ['a16', '[AGENT 16] cart', null], ['a17', '[AGENT 17] refunds', null], ['a18', '[AGENT 18] coupons', null],
  ['x1', 'cart totals', 'a16'], ['x2', 'cart taxes', 'a16'], ['x3', 'cart tests', 'a16'], ['y1', 'coupon codes', 'a18'],
]
const RUN: RunHandles = { dir: '/acme/runs/cart', run: 'acme-cart', coordinator: null, coordinatorFile: false, agents: ['term_a16', 'term_a17', 'term_a18'] }
const ORDERS = [[0, 1, 2, 3, 4, 5, 6, 7], [7, 6, 5, 4, 3, 2, 1, 0], [3, 7, 0, 5, 1, 6, 2, 4], [4, 3, 5, 2, 6, 1, 7, 0], [2, 0, 6, 3, 7, 1, 4, 5]]
const real = (order: number[], runs: RunHandles[]): Tree => {
  const cast = order.map((i) => CAST[i])
  return buildTree({
    runs,
    dispatches: cast.filter(([, , p]) => p).map(([id]): RawDispatch => ({ dispatchId: `d-${id}`, taskId: `t-${id}`, runId: 'r', agentTerminalHandle: `term_${id}`, coordinatedFrom: null, resource: null })),
    terminals: cast.map(([id, title]): RawTerminal => ({ ...terminal(`term_${id}`, id, 'l'), title })),
    worktrees: [worktree({ agents: cast.map(([id, title, p]) => agent({ paneKey: `${id}:l`, address: `term_${id}`, taskTitle: title, parentPaneKey: p && `${p}:l`, agentType: p ? 'codex' : 'claude' })) })],
  })
}
const at = (t: Tree) => Object.fromEntries(Object.entries(by(layoutCanvas(t, {}))).map(([id, n]) => [id.replace(':l', ''), n]))
const middle = (n: { x: number; w: number }) => n.x + n.w / 2

test('a run and its dispatches in one worktree are one tree: the coordinator, its agents, and the workers of each', () => {
  const t = real(ORDERS[0], [RUN]), n = at(t)
  assert.deepEqual([t.agents['a16:l'].source, t.agents['x1:l'].source, t.agents['a18:l'].role], ['craftar-run', 'orchestration', 'coordinator'], 'the case is the real one')
  checkDrawing(t, layoutCanvas(t, {}))
  assert.equal(new Set([n.a16.y, n.a17.y, n.a18.y]).size, 1)
  assert.equal(new Set([n.x1.y, n.x2.y, n.x3.y, n.y1.y]).size, 1)
  assert.ok(n.c.y < n.a16.y && n.a16.y < n.x1.y)
  assert.ok(n.a16.x < n.a17.x && n.a17.x < n.a18.x, 'in the order of their names')
  assert.ok([n.x1, n.x2, n.x3].every((x) => x.x + x.w <= n.a17.x), 'the workers of 16 stand under 16 alone')
  assert.equal(middle(n.y1), middle(n.a18))
  assert.deepEqual([n.c, n.a16, n.a17, n.a18, n.x1, n.y1].map((x) => [x.size, x.workerOf]),
    [['agent', null], ['agent', null], ['agent', null], ['agent', null], ['worker', '[AGENT 16] cart'], ['worker', '[AGENT 18] coupons']])
})

test('with no run linked, 16 and 18 stand side by side over their own workers, and the coordinator is a column', () => {
  const t = real(ORDERS[0], []), n = at(t)
  checkDrawing(t, layoutCanvas(t, {}))
  assert.equal(new Set([n.c.y, n.a16.y, n.a17.y, n.a18.y]).size, 1)
  assert.ok(n.a16.x < n.a18.x && n.a18.x < n.c.x && n.a18.x < n.a17.x, 'the one with the most agents below it first')
  assert.ok([n.x1, n.x2, n.x3].every((x) => x.y > n.a16.y && x.x + x.w <= n.a18.x))
  assert.equal(middle(n.y1), middle(n.a18))
})

test('the drawing does not depend on the order worktree ps lists the agents in', () => {
  for (const runs of [[RUN], []]) {
    const first = drawn(layoutCanvas(real(ORDERS[0], runs), {}))
    for (const order of ORDERS) assert.deepEqual(drawn(layoutCanvas(real(order, runs), {})), first, `${runs.length} ${order}`)
  }
})

test('the panel lists the same tree: the coordinator, its agents below it, and the workers below theirs', () => {
  const under = (items: ViewItem[]): unknown[] => items.map((i) => [i.label, under(i.children ?? [])])
  for (const order of ORDERS) {
    const text = JSON.stringify(under(viewItems(real(order, [RUN]))))
    const places = ['COORDENADOR', '[AGENT 16] cart', 'cart taxes', 'cart tests', 'cart totals', '[AGENT 17] refunds', '[AGENT 18] coupons', 'coupon codes'].map((x) => text.indexOf(x))
    assert.deepEqual(places, [...places].sort((a, b) => a - b), text)
    assert.ok(places.every((p) => p >= 0))
  }
})

const ag = (id: string, over: Partial<TreeAgent> = {}): TreeAgent => ({
  id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
  stateSince: 1, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`, description: null, tool: null, toolInput: null,
  project: 'acme-shop', worktreeId: 'w', worktreeSelector: null, worktreeLabel: 'main', parentId: null, source: 'none',
  run: null, alsoClaimedBy: [], children: [], subagents: [], lastMessage: null, ...over,
})
const sent = (id: string, parentId: string, over: Partial<TreeAgent> = {}) => ag(id, { source: 'orchestration', parentId, ...over })
const ofRun = (id: string, parentId: string, over: Partial<TreeAgent> = {}) => ag(id, { source: 'craftar-run', run: 'acme-run', parentId, ...over })
const wt = (id: string, bot: string | null = null): TreeWorktree => ({ id, label: id, branch: id, path: null, isMain: false, worktreeSelector: null, roots: [], bot })
const tree = (worktrees: TreeWorktree[], ...agents: TreeAgent[]): Tree => ({ projects: [{ name: 'acme-shop', worktrees, waiting: [] }], agents: Object.fromEntries(agents.map((a) => [a.id, a])) })
const eight = Array.from({ length: 8 }, (_, i) => `k${i + 1}`)
const perRow = (cards: { y: number }[]) => [...cards.reduce((m, c) => m.set(c.y, (m.get(c.y) ?? 0) + 1), new Map<number, number>())].sort((a, b) => a[0] - b[0]).map(([, n]) => n)

test('an agent dispatched to another worktree stays in its own, with a line that goes round the cards', () => {
  for (const below of [[], ['k1'], eight]) {
    const t = tree([wt('w'), wt('v')], ag('c'), ...below.map((id) => sent(id, 'c')), sent('far', 'c', { worktreeId: 'v' }), sent('near', 'far', { worktreeId: 'v' }))
    const l = layoutCanvas(t, {}), n = by(l)
    checkDrawing(t, l, `${below.length}`)
    assert.ok(l.edges.find((e) => e.to === 'far')!.path, 'round the cards')
    assert.deepEqual([n.far.size, n.far.workerOf, n.near.workerOf], ['agent', null, 'acme far'])
  }
  // Also from a card that stands in the middle of a grid, and from one with cards of other heights beside it
  const t = tree([wt('w'), wt('v')], ag('c'), ...eight.map((id) => sent(id, 'c')), ofRun('r', 'c'), sent('r1', 'r'), sent('from2', 'k2', { worktreeId: 'v' }), sent('from5', 'k5', { worktreeId: 'v' }), sent('from-r1', 'r1', { worktreeId: 'v' }))
  checkDrawing(t, layoutCanvas(t, {}))
})

test('eight workers of one agent stand in rows of three at most, and three or fewer in one row', () => {
  const of = (n: number) => { const t = tree([wt('w')], ag('a'), ...eight.slice(0, n).map((id) => sent(id, 'a'))), l = layoutCanvas(t, {}); checkDrawing(t, l, `${n}`); return l }
  const rows = (n: number) => perRow(of(n).nodes.filter((x) => x.size === 'worker'))
  assert.deepEqual([rows(1), rows(3), rows(5), rows(8)], [[1], [3], [3, 2], [3, 3, 2]])
  assert.ok(rows(4).every((n) => n <= 3) && rows(4).length === 2)
  const n = by(of(8)), xs = eight.map((id) => n[id].x)
  assert.ok(Math.max(...xs) + 280 - Math.min(...xs) <= 3 * 280 + 2 * 24)
})

test('a line passes behind no taller card beside its parent, however far it goes', () => {
  const far = Array.from({ length: 3 }, (_, i) => ({ id: `s${i}`, agentType: 'Explore', description: null, state: 'working' as const, startedAt: 1 }))
  const t = tree([wt('w')], ag('c', { run: 'acme-run' }), ofRun('r1', 'c', { title: 'acme 1' }), sent('m', 'c', { title: 'acme 2', subagents: far }), ofRun('r3', 'c', { title: 'acme 3' }), ...['a', 'b', 'd', 'e'].flatMap((id) => [sent(id, 'm'), sent(`${id}2`, id), sent(`${id}3`, id)]))
  const l = layoutCanvas(t, {}), n = by(l)
  assert.ok(n.m.h < n.r1.h && n.m.y === n.r1.y, 'the case')
  checkDrawing(t, l)
})

test('a run\'s agents with nothing below them keep their size in those rows, next to one with workers', () => {
  const t = tree([wt('w')], ag('c', { run: 'acme-run' }), ...eight.map((id) => ofRun(id, 'c')), sent('x', 'k4'), sent('y', 'c'))
  const l = layoutCanvas(t, {}), n = by(l)
  checkDrawing(t, l)
  assert.ok(eight.every((id) => n[id].size === 'agent' && n[id].workerOf === null))
  assert.deepEqual([n.x.size, n.y.size], ['worker', 'worker'])
  assert.equal(middle(n.x), middle(n.k4))
})

test('the one that leads a run stands first, before one with more agents below it', () => {
  const t = tree([wt('w')], ag('a'), sent('a1', 'a'), sent('a2', 'a1'), ag('z', { run: 'acme-run' }), ofRun('z1', 'z'), ag('b'), sent('b1', 'b'))
  const l = layoutCanvas(t, {}), n = by(l)
  checkDrawing(t, l)
  assert.deepEqual([n.z.y, n.a.y], [n.b.y, n.b.y])
  assert.ok(n.z.x < n.a.x && n.a.x < n.b.x)
  assert.equal(l.regions.find((r) => r.kind === 'wt')!.run, 'acme-run')
})

test('trees side by side share their levels, so that a line from a short one passes below the cards of a tall one', () => {
  const t = tree([wt('w'), wt('v')], ag('a', { run: 'acme-run' }), ofRun('a1', 'a'), ...eight.map((id) => sent(id, 'a1')), sent('low', 'a1'), sent('low2', 'low'), ag('b'), sent('b1', 'b'), sent('b2', 'b1'), sent('far', 'b1', { worktreeId: 'v' }), sent('far2', 'b2', { worktreeId: 'v' }))
  const l = layoutCanvas(t, {}), n = by(l)
  checkDrawing(t, l)
  assert.deepEqual([n.a1.y, n.k1.y, n.low.y], [n.b1.y, n.b2.y, n.b2.y])
  assert.ok(n.low2.y >= n.k8.y + n.k8.h)
})

test('a line into Bots, to a card in the second row of a grid, crosses no card of another bot', () => {
  const inTwo = { worktreeId: 'b2' }
  const subagents = Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, agentType: 'Explore', description: null, state: 'working' as const, startedAt: 1 }))
  const t = tree([wt('b1', 'Acme Desk'), wt('b2', 'Acme Night'), wt('w')], ag('one', { worktreeId: 'b1', subagents }), ag('two', inTwo), ...['t1', 't2', 't3'].map((id) => ag(id, inTwo)), ag('p'), sent('t4', 'p', inTwo))
  const l = layoutCanvas(t, {}), n = by(l)
  assert.ok(n.t4.y > n.t1.y && n.t4.frame === 'bots', 'the case')
  checkDrawing(t, l)
})

test('a line to the next row of worktrees goes below the tallest one of its own row', () => {
  const t = tree([wt('v'), wt('w'), wt('x')], ag('a', { worktreeId: 'v', updatedAt: 9 }), ...eight.map((id) => sent(id, 'a', { worktreeId: 'v' })), ag('c', { updatedAt: 8 }), sent('near', 'c'), sent('far', 'c', { worktreeId: 'x' }), ag('o', { worktreeId: 'x' }))
  const l = layoutCanvas(t, {}), tile = (id: string) => l.regions.find((r) => r.id === id)!
  assert.ok(tile('v').y === tile('w').y && tile('v').h > tile('w').h && tile('x').y > tile('w').y, 'the case')
  checkDrawing(t, l)
})

test('in Bots too: what the bot\'s agents dispatched stands below each, and the bot\'s card is the one nobody there started', () => {
  const inBot = { worktreeId: 'b' }
  const t = tree([wt('b', 'Acme Desk'), wt('w')], sent('k', 'd', inBot), sent('k2', 'k', inBot), ag('d', inBot), ag('other', inBot), ofRun('r', 'd', inBot), sent('out', 'd'), ag('p'), sent('in', 'p', inBot))
  const l = layoutCanvas(t, {}), n = by(l)
  checkDrawing(t, l)
  assert.deepEqual([n.d.size, n.k.size, n.r.size, n.k.workerOf, n.k2.workerOf], ['bot', 'worker', 'worker', 'Acme Desk', 'acme k'])
  assert.ok(n.k2.y > n.k.y && n.other.y === n.k.y)
  const many = tree([wt('b', 'Acme Desk'), wt('b2', 'Acme Night')], ag('d', inBot), ...eight.map((id) => sent(id, 'd', inBot)), ag('e', { worktreeId: 'b2' }), sent('e1', 'e', { worktreeId: 'b2' }), sent('e2', 'e1', { worktreeId: 'b2' }), sent('e3', 'e2', inBot))
  checkDrawing(many, layoutCanvas(many, {}))
  assert.deepEqual(perRow([...eight, 'e3'].map((id) => by(layoutCanvas(many, {}))[id])), [3, 3, 3])
})
