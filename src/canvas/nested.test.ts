import assert from 'node:assert/strict'
import { test } from 'node:test'
import { headerNumbers, layoutCanvas, type CanvasExtras } from './model'
import { groupRows } from './dock-views'
import { feedCards } from './views'
import type { Tree, TreeAgent, TreeWorktree } from '../types'

const ag = (id: string, over: Partial<TreeAgent> = {}): TreeAgent => ({
  id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
  stateSince: 1, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`, description: null, tool: null, toolInput: null,
  project: 'acme-shop', worktreeId: 'w', worktreeSelector: null, worktreeLabel: 'main', parentId: null, source: 'none',
  run: null, alsoClaimedBy: [], children: [], subagents: [], ...over,
})
const kid = (id: string, parentId: string, over: Partial<TreeAgent> = {}) => ag(id, { role: 'child', source: 'orca', parentId, ...over })
const wt = (id: string, bot: string | null = null): TreeWorktree => ({ id, label: id, branch: id, path: null, isMain: false, worktreeSelector: null, roots: [], bot })
const tree = (projects: Record<string, TreeWorktree[]>, ...agents: TreeAgent[]): Tree => ({
  projects: Object.entries(projects).map(([name, worktrees]) => ({ name, worktrees, waiting: [] })),
  agents: Object.fromEntries(agents.map((a) => [a.id, a])),
})
type L = ReturnType<typeof layoutCanvas>
const by = (l: L) => Object.fromEntries(l.nodes.map((n) => [n.card.id, n]))
const links = (l: L) => l.edges.map((e) => `${e.from}>${e.to}`).sort()

/** Every agent once, every link to a drawn parent, nothing over anything else, and everywhere the same ones waiting. */
function check(t: Tree, l: L, at = ''): void {
  const agents = Object.values(t.agents)
  assert.deepEqual(l.nodes.map((n) => n.card.id).filter((id) => !id.startsWith('bot:')).sort(), agents.map((a) => a.id).sort(), `${at} one card each`)
  assert.deepEqual(links(l), agents.filter((a) => a.parentId && t.agents[a.parentId]).map((a) => `${a.parentId}>${a.id}`).sort(), `${at} links`)
  for (const [i, a] of l.nodes.entries()) {
    for (const b of l.nodes.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${at} ${a.card.id} over ${b.card.id}`)
    const f = l.regions.find((r) => r.id === a.frame)!
    assert.ok(a.x >= f.x && a.x + a.w <= f.x + f.w && a.y >= f.y && a.y + a.h <= f.y + f.h, `${at} ${a.card.id} inside its frame`)
  }
  assert.deepEqual(l.subs.map((s) => `${s.parent}/${s.id}`).sort(), agents.flatMap((a) => a.subagents.map((s) => `${a.id}/${s.id}`)).sort(), `${at} one card for each subagent`)
  const cards = [...l.nodes.map((n) => ({ ...n, name: n.card.id })), ...l.subs.map((s) => ({ ...s, name: s.id }))]
  for (const s of l.subs) {
    const p = by(l)[s.parent], f = l.regions.find((r) => r.id === s.frame)!
    assert.ok(s.y >= p.y + p.h && s.frame === p.frame, `${at} ${s.id} below ${s.parent}, in its frame`)
    assert.ok(s.x >= f.x && s.x + s.w <= f.x + f.w && s.y + s.h <= f.y + f.h, `${at} ${s.id} inside its frame`)
    for (const b of cards) assert.ok(b.name === s.id || s.x + s.w <= b.x || b.x + b.w <= s.x || s.y + s.h <= b.y || b.y + b.h <= s.y, `${at} ${s.id} over ${b.name}`)
  }
  // An agent with a row below it sends its other lines round that row
  for (const e of l.edges) {
    const a = by(l)[e.from], b = by(l)[e.to]
    const row = b.size === 'worker' || ![...l.subs.map((s) => s.parent), ...l.nodes.filter((n) => n.size === 'worker').map((n) => t.agents[n.card.id].parentId)].includes(e.from)
    assert.equal(Boolean(e.path), !row && b.frame !== 'bots', `${at} ${e.from}>${e.to} round ${a.card.id}'s row`)
  }
  // A line with corners passes behind no card
  for (const path of [...l.subs.map((s) => s.link), ...l.edges.flatMap((e) => e.path ?? [])]) {
    const steps = [...path.matchAll(/([MVH])([-\d.]+)(?:,([-\d.]+))?/g)]
    let [x, y] = [Number(steps[0][2]), Number(steps[0][3])]
    for (const [, way, to] of steps.slice(1)) {
      const [nx, ny] = way === 'H' ? [Number(to), y] : [x, Number(to)]
      const hit = cards.find((c) => Math.max(x, nx) > c.x && Math.min(x, nx) < c.x + c.w && Math.max(y, ny) > c.y && Math.min(y, ny) < c.y + c.h)
      assert.ok(!hit, `${at} a line behind ${hit?.name}`)
      ;[x, y] = [nx, ny]
    }
  }
  const tiles = l.regions.filter((r) => r.kind === 'wt')
  for (const c of cards.filter((c) => c.frame !== 'bots')) assert.equal(tiles.filter((t) => c.x >= t.x && c.x + c.w <= t.x + t.w && c.y >= t.y && c.y + c.h <= t.y + t.h).length, 1, `${at} ${c.name} inside one worktree`)
  const waiting = agents.filter((a) => a.state === 'waiting')
  const rows = groupRows(l)
  assert.deepEqual(rows.flatMap((r) => r.needs).length, waiting.length, `${at} Groups`)
  assert.equal(feedCards(t).filter((c) => c.type === 'waits for an answer').length, waiting.length)
  assert.equal(headerNumbers({ tree: t, tokensToday: { total: null, since: null }, accounts: { list: [], forecast: null, error: null }, cost: { workspaces: [], tasks: [], price: null, money: {}, note: null, error: null } }).waiting, waiting.length)
  for (const r of rows.filter((x) => x.id !== 'bots')) {
    const meta = l.regions.find((x) => x.id === r.id)!.meta!
    assert.match(meta, new RegExp(`\u00b7 ${r.agents} agent${r.agents === 1 ? '' : 's'}${r.needs.length ? ` \u00b7 ${r.needs.length} ${r.needs.length === 1 ? 'needs' : 'need'} you` : ''}$`), `${at} ${r.name}`)
    const need = l.regions.filter((x) => x.kind === 'wt' && x.project === r.name && x.need).length
    assert.equal(need > 0, r.needs.length > 0, `${at} ${r.name} marks a worktree when one waits in it`)
  }
}

test('an agent started by a child agent has its card below its parent, at any depth', () => {
  const t = tree({ 'acme-shop': [wt('w')] }, ag('a'), kid('b', 'a'), kid('c', 'b'), kid('d', 'c', { state: 'waiting' }), kid('b2', 'a'))
  const l = layoutCanvas(t, {}), n = by(l)
  check(t, l)
  assert.deepEqual([n.b, n.c, n.d].map((x) => [x.size, x.workerOf]), [['worker', 'acme a'], ['worker', 'acme b'], ['worker', 'acme c']])
  assert.ok(n.b.y < n.c.y && n.c.y < n.d.y)
  assert.equal(n.c.x, n.b.x, 'a lone child is centred under its parent')
  assert.match(l.regions.find((r) => r.kind === 'project')!.meta!, /5 agents \u00b7 1 needs you$/)
  assert.deepEqual(groupRows(l).map((r) => [r.agents, r.needs]), [[5, ['acme d']]])
})

test('also under a coordinator, whose agents stay below all of its workers', () => {
  const t = tree({ 'acme-shop': [wt('w')] }, ag('c', { role: 'coordinator' }), kid('k', 'c'), kid('k2', 'k'), ag('a', { parentId: 'c', source: 'craftar-run' }), kid('m', 'a'), kid('m2', 'm'))
  const l = layoutCanvas(t, {}), n = by(l)
  check(t, l)
  assert.ok(n.c.y < n.k.y && n.k.y < n.k2.y && n.k2.y + n.k2.h < n.a.y && n.a.y < n.m.y && n.m.y < n.m2.y)
})

test('a missing parent or a cycle of parents neither loses nor repeats an agent', () => {
  const t = tree({ 'acme-shop': [wt('w')] }, ag('a'), kid('lost', 'gone'), kid('under', 'lost'), kid('x', 'z'), kid('y', 'x'), kid('z', 'y'), kid('self', 'self'))
  const l = layoutCanvas(t, {})
  assert.deepEqual(l.nodes.map((n) => n.card.id).sort(), ['a', 'lost', 'self', 'under', 'x', 'y', 'z'])
  const n = by(l)
  assert.ok(n.under.y > n.lost.y)
})

test('the Bots region: nested agents below their parents, each once, in one region only', () => {
  const t = tree({ 'acme-desk': [wt('wd', 'Acme Desk'), wt('wn', 'Acme Night')], 'acme-shop': [wt('w')] },
    ag('b', { worktreeId: 'wd', role: 'coordinator' }), ag('b2', { worktreeId: 'wd' }), kid('k', 'b', { worktreeId: 'wd' }), kid('k2', 'k', { worktreeId: 'wd', state: 'waiting' }), kid('k3', 'b2', { worktreeId: 'wd' }),
    ag('n', { worktreeId: 'wn' }), kid('n1', 'n', { worktreeId: 'wn' }), kid('n2', 'n', { worktreeId: 'wn' }), kid('n3', 'n', { worktreeId: 'wn' }),
    ag('s', { parentId: 'b', source: 'orchestration' }), kid('s1', 's'))
  const l = layoutCanvas(t, {}), n = by(l)
  check(t, l)
  assert.deepEqual([n.k.workerOf, n.k2.workerOf, n.k3.workerOf], ['Acme Desk', 'acme k', 'acme b2'])
  assert.ok(n.k2.y > n.k.y && n.k3.y > n.b2.y)
  assert.equal(n.s.frame, 'project-acme-shop', 'an agent a bot dispatched to a project is drawn in that project')
  assert.deepEqual(groupRows(l)[0].needs, ['acme k2'])
})

test('a coordinator\'s wide worker row widens its worktree instead of covering the next one', () => {
  const t = tree({ 'acme-shop': [wt('w'), wt('v')] }, ag('c', { role: 'coordinator', updatedAt: 9 }), ...[1, 2, 3, 4].map((i) => kid(`k${i}`, 'c')), ag('o', { worktreeId: 'v' }))
  check(t, layoutCanvas(t, {}))
})

test('the worktree where the waiting card is drawn comes first, also when the agent works in another one', () => {
  const t = tree({ 'acme-shop': [wt('w1'), wt('w2'), wt('w3')] }, ag('a', { worktreeId: 'w1' }), kid('c', 'a', { worktreeId: 'w2', state: 'waiting', updatedAt: 9 }), ag('o', { worktreeId: 'w3', updatedAt: 5 }))
  const l = layoutCanvas(t, {})
  check(t, l)
  assert.deepEqual(l.regions.filter((r) => r.kind === 'wt').map((r) => [r.id, r.need]), [['w1', true], ['w2', false], ['w3', false]])
})

test('a bot with nothing under it stays next to the one before, however wide that one\'s row is', () => {
  const t = tree({ 'acme-desk': [wt('wd', 'Acme Desk'), wt('wn', 'Acme Night')] }, ag('b', { worktreeId: 'wd' }), ...[1, 2, 3, 4, 5, 6].map((i) => kid(`k${i}`, 'b', { worktreeId: 'wd' })), ag('n', { worktreeId: 'wn' }))
  const l = layoutCanvas(t, {}), n = by(l)
  check(t, l)
  assert.equal(n.n.x, n.b.x + n.b.w + 24)
})

test('generated trees: the cards are the agents, once each, with their links and without overlaps', () => {
  let seed = 20261219
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n) }
  let nested = 0
  for (let k = 0; k < 400; k++) {
    const projects: Record<string, TreeWorktree[]> = {}
    const wts: TreeWorktree[] = []
    for (let p = 0, n = 1 + rnd(4); p < n; p++) {
      projects[`acme-${p}`] = Array.from({ length: 1 + rnd(3) }, (_, i) => wt(`w${p}-${i}`, rnd(5) === 0 ? `Acme Bot ${p}-${i}` : null))
      wts.push(...projects[`acme-${p}`])
    }
    const agents: TreeAgent[] = []
    for (let i = 0, n = rnd(16); i < n; i++) {
      const w = wts[rnd(wts.length)].id
      const parent = agents.length && rnd(3) ? agents[rnd(agents.length)] : null
      const child = parent !== null && rnd(4) > 0
      const role = child ? 'child' : rnd(5) === 0 ? 'coordinator' : 'agent'
      agents.push(ag(`a${i}`, { worktreeId: w, role, parentId: parent?.id ?? null, state: (['working', 'waiting', 'done'] as const)[rnd(3)], updatedAt: rnd(9), subagents: Array.from({ length: rnd(3) ? 0 : 1 + rnd(9) }, (_, j) => ({ id: `s${i}-${j}`, agentType: 'Explore', description: null, state: 'working' as const, startedAt: 1 })) }))
      if (child && parent!.role === 'child') nested++
    }
    for (let i = agents.length - 1; i > 0; i--) { const j = rnd(i + 1); [agents[i], agents[j]] = [agents[j], agents[i]] }
    if (k % 5 === 0) for (const a of agents) if (a.role === 'child' && rnd(4) === 0) a.parentId = rnd(2) ? 'gone' : agents[rnd(agents.length)].id
    const bots: CanvasExtras['bots'] = Array.from({ length: rnd(3) }, (_, i) => ({ id: `x${i}`, name: `Acme Listed ${i}`, agent: 'claude', paused: false, chats: 0, avatar: null }))
    const t = tree(projects, ...agents)
    check(t, layoutCanvas(t, {}, { bots, projects: {}, tokens: {} }), `tree ${k}:`)
  }
  assert.ok(nested > 300, `${nested} nested agents`)
})
