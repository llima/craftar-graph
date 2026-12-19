// What holds for every drawing of the Canvas, whatever the tree: for the layout's tests.
import assert from 'node:assert/strict'
import type { layoutCanvas } from '../src/canvas/model'
import type { Tree, TreeAgent } from '../src/types'

export type Layout = ReturnType<typeof layoutCanvas>
export const by = (l: Layout) => Object.fromEntries(l.nodes.map((n) => [n.card.id, n]))

/** The agent that this one stands below: the one that started it, in one worktree or, for a child, in any. */
export function standsBelow(t: Tree, a: TreeAgent): TreeAgent | null {
  const p = a.parentId ? t.agents[a.parentId] : undefined
  return p && (a.role === 'child' || p.worktreeId === a.worktreeId) ? p : null
}

/** In a cycle of parents, or below one: which of them stands on top is not for a test to say. */
function inCycle(t: Tree, a: TreeAgent): boolean {
  const seen = new Set<string>()
  for (let x: TreeAgent | null = a; x; x = standsBelow(t, x)) {
    if (seen.has(x.id)) return true
    seen.add(x.id)
  }
  return false
}

type Point = [number, number]
type Line = { name: string; path: string; points: Point[]; end: Point; from: string }
/** The points an SVG path goes through, its curves measured in forty steps, and its sharpest corner as a cosine: 1 is none. */
export function follow(path: string): { points: Point[]; corner: number } {
  assert.match(path, /^M[-\d.]+,[-\d.]+( ([VH][-\d.]+|[LQC][-\d.]+,[-\d.]+( [-\d.]+,[-\d.]+)*))+$/)
  const points: Point[] = []
  let heading: Point | null = null, corner = 1
  for (const [, way, rest] of path.matchAll(/([MVHLQC])([-\d., ]+)/g)) {
    const v = rest.trim().split(/[ ,]+/).map(Number), from = points.at(-1) ?? [0, 0]
    if (way === 'M') { points.push([v[0], v[1]]); continue }
    const via: Point[] = way === 'V' ? [[from[0], v[0]]] : way === 'H' ? [[v[0], from[1]]] : Array.from({ length: v.length / 2 }, (_, i): Point => [v[2 * i], v[2 * i + 1]])
    const steps = via.length === 1 ? 1 : 40
    for (let i = 1; i <= steps; i++) {
      let p: Point[] = [from, ...via]
      while (p.length > 1) p = p.slice(1).map((b, k): Point => [p[k][0] + (b[0] - p[k][0]) * i / steps, p[k][1] + (b[1] - p[k][1]) * i / steps])
      points.push(p[0])
    }
    const unit = (a: Point, b: Point): Point => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); assert.ok(d > 0, `a step of no length in ${path}`); return [(b[0] - a[0]) / d, (b[1] - a[1]) / d] }
    const out = unit(from, via[0]), last = unit([from, ...via].at(-2)!, via.at(-1)!)
    if (heading) corner = Math.min(corner, heading[0] * out[0] + heading[1] * out[1])
    heading = last
  }
  return { points, corner }
}

/** The curve between two cards, from the bottom middle of one to the top middle of the other. */
export const plain = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number }): string => {
  const [x1, y1, x2, y2] = [a.x + a.w / 2, a.y + a.h, b.x + b.w / 2, b.y], ym = (y1 + y2) / 2
  return `M${x1},${y1} C${x1},${ym + 10} ${x2},${ym - 10} ${x2},${y2}`
}

/** Each line as app.ts draws it. */
export function lines(l: Layout): Line[] {
  const n = by(l)
  const line = (from: string, to: string, b: { x: number; y: number; w: number }, path: string): Line => ({ name: `${from}>${to}`, from, path, points: follow(path).points, end: [b.x + b.w / 2, b.y] })
  return [
    ...l.subs.map((s) => line(s.parent, s.id, s, s.link)),
    ...l.edges.map((e) => line(e.from, e.to, n[e.to], e.path ?? plain(n[e.from], n[e.to]))),
  ]
}

/** Every agent drawn once, below the one that started it, nothing over anything else, and no line behind a card. */
export function checkDrawing(t: Tree, l: Layout, at = ''): void {
  const agents = Object.values(t.agents), n = by(l)
  assert.deepEqual(l.nodes.map((x) => x.card.id).filter((id) => !id.startsWith('bot:')).sort(), agents.map((a) => a.id).sort(), `${at} one card each`)
  assert.deepEqual(l.edges.map((e) => `${e.from}>${e.to}`).sort(), agents.filter((a) => a.parentId && t.agents[a.parentId]).map((a) => `${a.parentId}>${a.id}`).sort(), `${at} links`)
  assert.deepEqual(l.subs.map((s) => `${s.parent}/${s.id}`).sort(), agents.flatMap((a) => a.subagents.map((s) => `${a.id}/${s.id}`)).sort(), `${at} one card for each subagent`)
  const cards = [...l.nodes.map((x) => ({ ...x, name: x.card.id })), ...l.subs.map((s) => ({ ...s, name: s.id }))]
  for (const [i, a] of cards.entries()) {
    for (const b of cards.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${at} ${a.name} over ${b.name}`)
    const f = l.regions.find((r) => r.id === a.frame)!
    assert.ok(a.x >= f.x && a.x + a.w <= f.x + f.w && a.y >= f.y && a.y + a.h <= f.y + f.h, `${at} ${a.name} inside its frame`)
  }
  const tileOf = (c: { x: number; y: number; w: number; h: number }): string => {
    const inside = l.regions.filter((r) => r.kind === 'wt' && c.x >= r.x && c.x + c.w <= r.x + r.w && c.y >= r.y && c.y + c.h <= r.y + r.h)
    assert.equal(inside.length, 1, `${at} a card inside one worktree`)
    return inside[0].id
  }
  for (const s of l.subs) assert.ok(s.y >= n[s.parent].y + n[s.parent].h && s.frame === n[s.parent].frame, `${at} ${s.id} below ${s.parent}`)
  for (const a of agents) {
    const p = standsBelow(t, a), card = n[a.id]
    if (inCycle(t, a) || card.size === 'bot') continue
    if (!p) {
      if (card.frame !== 'bots') assert.equal(tileOf(card), a.worktreeId, `${at} ${a.id} on top in its own worktree`)
      continue
    }
    assert.ok(card.y >= n[p.id].y + n[p.id].h && card.frame === n[p.id].frame, `${at} ${a.id} below ${p.id}`)
    if (card.frame !== 'bots') assert.equal(tileOf(card), tileOf(n[p.id]), `${at} ${a.id} in the worktree of ${p.id}`)
  }
  for (const line of lines(l)) {
    const a = n[line.from]
    assert.deepEqual(line.points[0], [a.x + a.w / 2, a.y + a.h], `${at} ${line.name} leaves its parent`)
    assert.deepEqual(line.points.at(-1), line.end, `${at} ${line.name} ends at its card`)
    assert.ok(follow(line.path).corner > 0.999, `${at} ${line.name} has a corner: ${line.path}`)
    for (const [i, [x, y]] of line.points.entries()) {
      const [px, py] = line.points[Math.max(0, i - 1)]
      const hit = cards.find((c) => Math.max(x, px) > c.x && Math.min(x, px) < c.x + c.w && Math.max(y, py) > c.y && Math.min(y, py) < c.y + c.h)
      assert.ok(!hit, `${at} the line ${line.name} goes behind ${hit?.name}`)
    }
  }
}

/** The drawing with nothing that says in which order it was made, to compare two of them. */
export const drawn = (l: Layout) => ({
  nodes: l.nodes.map((n) => [n.card.id, n.size, n.workerOf, n.frame, n.x, n.y]).sort(),
  subs: l.subs.map((s) => [s.id, s.x, s.y, s.link]).sort(),
  edges: l.edges.map((e) => [e.from, e.to, e.kind, e.path ?? null]).sort(),
  regions: l.regions.map((r) => [r.id, r.x, r.y, r.w, r.h, r.run ?? null, r.need ?? null, r.agents?.length ?? null]).sort(),
})
