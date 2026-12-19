import assert from 'node:assert/strict'
import { test } from 'node:test'
import { headerNumbers, layoutCanvas } from './model'
import { groupRows } from './dock-views'
import { cardHtml, subCardHtml } from './render'
import { checkDrawing } from '../../test-support/canvas-check'
import type { Tree, TreeAgent, TreeSubagent, TreeWorktree } from '../types'

const sub = (id: string, over: Partial<TreeSubagent> = {}): TreeSubagent => ({ id, agentType: 'Explore', description: `acme search ${id}`, state: 'working', startedAt: 1, ...over })
const subs = (n: number, of = 's') => Array.from({ length: n }, (_, i) => sub(`${of}${i}`))
const ag = (id: string, over: Partial<TreeAgent> = {}): TreeAgent => ({
  id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
  stateSince: 1, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`, description: null, tool: null, toolInput: null,
  project: 'acme-shop', worktreeId: 'w', worktreeSelector: null, worktreeLabel: 'main', parentId: null, source: 'none',
  run: null, alsoClaimedBy: [], children: [], subagents: [], lastMessage: null, ...over,
})
const kid = (id: string, parentId: string, over: Partial<TreeAgent> = {}) => ag(id, { role: 'child', source: 'orca', parentId, ...over })
const wt = (id: string, bot: string | null = null): TreeWorktree => ({ id, label: id, branch: id, path: null, isMain: false, worktreeSelector: null, roots: [], bot })
const tree = (worktrees: TreeWorktree[], ...agents: TreeAgent[]): Tree => ({ projects: [{ name: 'acme-shop', worktrees, waiting: [] }], agents: Object.fromEntries(agents.map((a) => [a.id, a])) })
const EVIL = '<img src=x onerror=acme>"'

test('a subagent has a small card of its own below the agent that started it, with a line to it', () => {
  const l = layoutCanvas(tree([wt('w')], ag('a', { subagents: [sub('s', { state: 'done' })] })), {})
  const a = l.nodes[0], s = l.subs[0]
  assert.deepEqual([l.nodes.length, l.subs.length, s.parent, s.look], [1, 1, 'a', 'done'])
  assert.ok(s.y >= a.y + a.h && s.w < 280 && s.h < 180, 'below it, and smaller than a worker card')
  assert.match(s.link, new RegExp(`^M${a.x + a.w / 2},${a.y + a.h} `), 'the line leaves its parent')
  const html = subCardHtml(s, 1 + 9 * 60_000)
  assert.match(html, /data-parent="a"/)
  assert.doesNotMatch(html, /data-id=/)
  for (const text of ['Explore', 'acme search s', 'finished', '9 min']) assert.ok(html.includes(text), text)
  assert.doesNotMatch(cardHtml(a), /Explore|class="subs"/, 'no strip inside the card')
})

test('every value of a subagent card goes in as text', () => {
  const l = layoutCanvas(tree([wt('w')], ag('a', { title: EVIL, subagents: [sub(EVIL, { agentType: EVIL, description: EVIL })] })), {})
  assert.doesNotMatch(subCardHtml({ ...l.subs[0], parent: EVIL, engine: EVIL }, 5), /<img/)
})

test('also below a nested child, a coordinator beside its agents, and a bot', () => {
  const t = tree([wt('w'), wt('b', 'Acme Desk')], ag('c', { role: 'coordinator', subagents: subs(1, 'c') }), ag('a', { parentId: 'c', source: 'craftar-run' }), kid('k', 'a'), kid('k2', 'k', { subagents: subs(2, 'k') }), ag('d', { worktreeId: 'b', subagents: subs(1, 'd') }))
  const l = layoutCanvas(t, {}), n = Object.fromEntries(l.nodes.map((x) => [x.card.id, x]))
  const of = (id: string) => l.subs.filter((s) => s.parent === id)
  assert.deepEqual([of('c').length, of('k2').length, of('d').length], [1, 2, 1])
  assert.ok(of('c')[0].y > n.c.y + n.c.h && of('c')[0].y === n.a.y)
  assert.ok(of('k2').every((s) => s.y > n.k2.y + n.k2.h))
  assert.deepEqual([of('d')[0].frame, of('c')[0].frame], ['bots', 'project-acme-shop'])
})

test('a coordinator\'s agent stands beside its subagents, and a line to one elsewhere goes round them', () => {
  const l = layoutCanvas(tree([wt('w')], ag('c', { role: 'coordinator', subagents: subs(1) }), ag('a', { parentId: 'c', source: 'craftar-run' })), {})
  const s = l.subs[0], a = l.nodes.find((x) => x.card.id === 'a')!
  assert.deepEqual([s.y, l.edges[0].path], [a.y, undefined], 'in one row, with the mockup\'s curve')
  checkDrawing(tree([wt('w')], ag('c', { role: 'coordinator', subagents: subs(1) }), ag('a', { parentId: 'c', source: 'craftar-run' })), l)
  // A craftar run's agents stand in other worktrees: below, beside, or in another project; a bot may start one too
  const run = (worktreeId: string, project = 'acme-shop') => ag('a', { parentId: 'c', source: 'craftar-run', worktreeId, project })
  const c = (over: Partial<TreeAgent> = {}) => ag('c', { role: 'coordinator', subagents: subs(5), ...over })
  const fill = ['w2', 'w3', 'w4', 'w5'].map((w) => ag(`f${w}`, { worktreeId: w, subagents: subs(3, w) }))
  const other = (t: Tree): Tree => ({ ...t, projects: [...t.projects, { name: 'acme-two', worktrees: [wt('x')], waiting: [] }] })
  const cases: [string, Tree][] = [
    ...['w2', 'w3', 'w4', 'w5'].map((w): [string, Tree] => [w, tree([wt('w'), ...['w2', 'w3', 'w4', 'w5'].map((x) => wt(x))], c(), ...fill, run(w))]),
    ['another project', other(tree([wt('w')], c(), run('x', 'acme-two')))],
    ['from a bot', tree([wt('b', 'Acme Desk'), wt('w')], c({ worktreeId: 'b' }), run('w'))],
  ]
  for (const [name, t] of cases) {
    const m = layoutCanvas(t, {}), path = m.edges.find((e) => e.to === 'a')!.path
    assert.ok(path, `${name}: goes round`)
    const cards = [...m.nodes, ...m.subs], end = m.nodes.find((n) => n.card.id === 'a')!
    const steps = [...path.matchAll(/([MVH])([-\d.]+)(?:,([-\d.]+))?/g)]
    let [x, y] = [Number(steps[0][2]), Number(steps[0][3])]
    for (const [, way, to] of steps.slice(1)) {
      const [nx, ny] = way === 'H' ? [Number(to), y] : [x, Number(to)]
      assert.ok(!cards.some((k) => Math.max(x, nx) > k.x && Math.min(x, nx) < k.x + k.w && Math.max(y, ny) > k.y && Math.min(y, ny) < k.y + k.h), `${name}: behind no card`)
      ;[x, y] = [nx, ny]
    }
    assert.deepEqual([x, y], [end.x + end.w / 2, end.y], `${name}: ends at the agent`)
  }
  assert.equal(layoutCanvas(tree([wt('w')], ag('c', { role: 'coordinator' }), ag('a', { parentId: 'c' })), {}).edges[0].path, undefined, 'nothing below: the mockup\'s curve')
})

test('eight subagents go in rows of three at most, and a coordinator alone leaves no room for agents it has not', () => {
  const l = layoutCanvas(tree([wt('w')], ag('a', { subagents: subs(8) })), {})
  const rows = new Map<number, number>()
  for (const s of l.subs) rows.set(s.y, (rows.get(s.y) ?? 0) + 1)
  assert.deepEqual([...rows.values()], [3, 3, 2])
  const h = (a: TreeAgent) => layoutCanvas(tree([wt('w')], a), {}).regions.find((r) => r.kind === 'wt')!.h
  assert.equal(h(ag('a', { role: 'coordinator' })), h(ag('a')))
})

test('a subagent is not counted as an agent', () => {
  const count = (n: number) => {
    const t = tree([wt('w')], ag('a', { subagents: subs(n) }))
    const l = layoutCanvas(t, {})
    const h = headerNumbers({ tree: t, tokensToday: { total: null, since: null }, accounts: { list: [], forecast: null, error: null }, cost: { workspaces: [], tasks: [], price: null, money: {}, note: null, error: null } })
    return [h.working, h.waiting, groupRows(l)[0].agents, l.regions.find((r) => r.kind === 'project')!.meta, l.regions.find((r) => r.kind === 'wt')!.agents!.length]
  }
  assert.deepEqual(count(8), count(0))
})

test('a frame whose counts go below its name has room above the name; the others stay as the mockup', () => {
  const at = (name: string) => {
    const t: Tree = { projects: [{ name, worktrees: [wt('w')], waiting: [] }], agents: { a: ag('a') } }
    const l = layoutCanvas(t, {}), p = l.regions.find((r) => r.kind === 'project')!, w = l.regions.find((r) => r.kind === 'wt')!
    assert.ok(w.y + w.h <= p.y + p.h && l.nodes[0].y > w.y, 'everything moved together')
    return w.y - p.y
  }
  assert.equal(at('acme'), 64)
  assert.equal(at('acme-storefront-design-system'), 80)
})
