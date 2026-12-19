import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layoutCanvas } from './model'
import { regionHtml } from './render'
import { CSS } from './styles'
import { DOCK_CSS } from './dock-styles'
import { buildTree } from '../model'
import { agent, worktree } from '../../test-support/fixtures/acme'

const raw = (id: string, repo: string, n = 0) => worktree({ worktreeId: id, repo, branch: `feat/${id}`, displayName: `feat/${id}`, isMainWorktree: false, agents: Array.from({ length: n }, (_, i) => agent({ paneKey: `${id}${i}:l`, address: `term_${id}${i}` })) })
const layout = (...w: ReturnType<typeof raw>[]) => layoutCanvas(buildTree({ worktrees: w, terminals: [], dispatches: [], runs: [] }), {})
type L = ReturnType<typeof layout>
const frame = (l: L, name: string) => l.regions.find((r) => r.kind === 'project' && r.name === name)!

test('projects with no live agent stack in one column at the right, a live one always first and wide', () => {
  const l = layout(raw('a1', 'acme-a'), raw('b1', 'acme-b'), raw('s1', 'acme-shop', 1), raw('s2', 'acme-shop', 1), raw('z1', 'acme-z', 1))
  const a = frame(l, 'acme-a'), b = frame(l, 'acme-b'), s = frame(l, 'acme-shop'), z = frame(l, 'acme-z')
  assert.equal(s.x, 0)
  const [t1, t2] = ['s1', 's2'].map((id) => l.regions.find((r) => r.id === id)!)
  assert.equal(t1.y, t2.y, 'the first live project keeps the wide layout')
  assert.equal(z.x, s.x + s.w + 80)
  assert.equal(a.x, z.x + z.w + 80)
  assert.equal(b.x, a.x)
  assert.equal(a.y, s.y)
  assert.equal(b.y, a.y + a.h + 40)
  assert.equal(l.width, a.x + a.w)
  assert.ok(l.height >= b.y + b.h)
})

test('a frame with no live agent holds its row only, inside the frame', () => {
  const l = layout(raw('a1', 'acme-a'), raw('a2', 'acme-a'))
  const f = frame(l, 'acme-a'), row = l.regions.find((r) => r.kind === 'idle')!
  assert.equal(f.x, 0)
  assert.equal(row.y, f.y + 64)
  assert.equal(f.h, 64 + 52 + 24)
  assert.ok(row.x >= f.x && row.x + row.w <= f.x + f.w)
  assert.deepEqual(row.items?.map((i) => i.branch), ['feat/a1', 'feat/a2'])
  assert.equal(f.meta, '2 worktrees \u00b7 0 agents')
})

test('a live project folds its other worktrees into the row, as the mockup draws it', () => {
  const l = layout(raw('s1', 'acme-shop', 1), raw('i1', 'acme-shop'))
  const html = regionHtml(l.regions.find((r) => r.kind === 'idle')!)
  assert.match(html, /<span class="idlel" title="feat\/i1">No activity \u00b7 1<\/span>/)
  assert.match(html, /<span class="idlec" title="feat\/i1: no agent"><svg class="bell"[\s\S]*<b>feat\/i1<\/b><i>no agent<\/i><\/span>/)
  assert.equal(frame(l, 'acme-shop').meta, '2 worktrees \u00b7 1 agents')
})

test('the row\'s title escapes a branch name', () => {
  const html = regionHtml({ id: 'i', kind: 'idle', project: 'p', x: 0, y: 0, w: 10, h: 10, items: [{ id: 'w', branch: '"><img src=x onerror=acme>' }] })
  assert.ok(!html.includes('<img'))
  assert.equal((html.match(/"&gt;|&quot;&gt;/g) ?? []).length >= 2, true)
})

const rowHtml = (w: number, ...branches: string[]) => regionHtml({ id: 'i', kind: 'idle', project: 'p', x: 0, y: 0, w, h: 52, items: branches.map((b, i) => ({ id: `w${i}`, branch: b })) })
const chips = (h: string) => [...h.matchAll(/<b>([^<]*)<\/b>/g)].map((m) => m[1])

test('a chip that does not fit the row is counted as +N, with every branch in the title', () => {
  const h = rowHtml(368, 'main', 'docs/returns', 'feat/gift-cards')
  assert.deepEqual(chips(h), ['main'])
  assert.match(h, /<span class="idlem" title="main, docs\/returns, feat\/gift-cards">\+2<\/span>/)
  assert.match(h, /No activity \u00b7 3</)
  const wide = rowHtml(1200, 'main', 'docs/returns', 'feat/gift-cards')
  assert.equal(chips(wide).length, 3)
  assert.ok(!wide.includes('idlem'))
})

test('the first chip always shows, and a name too long for the row ends in an ellipsis inside it', () => {
  const long = `feat/${'acme-'.repeat(30)}end`
  assert.deepEqual(chips(rowHtml(368, long)), [long])
  assert.ok(!rowHtml(368, long).includes('idlem'))
  assert.match(rowHtml(368, long, 'main'), /\+1<\/span>/)
  assert.match(CSS + DOCK_CSS, /\.idlec b \{[^}]*text-overflow: ellipsis/)
  assert.match(CSS + DOCK_CSS, /\.idlec \{[^}]*min-width: 0/)
})

// The first zoom of a 1600x900 window, whose stage is 796 high under the header (fit() in app.ts)
const zoom = (w: number, h: number) => Math.min(1520 / w, 676 / h, 1)

test('idle projects go on in further columns, split where the first zoom is largest', () => {
  for (const [live, n] of [[1, 2], [1, 5], [1, 6], [1, 10], [1, 25], [0, 1], [0, 6], [0, 20]]) {
    const idle = Array.from({ length: n }, (_, i) => raw(`i${i}`, `acme-${String(i).padStart(2, '0')}`))
    const l = layout(...(live ? [raw('s1', 'acme-shop', 1)] : []), ...idle)
    const frames = idle.map((_, i) => frame(l, `acme-${String(i).padStart(2, '0')}`))
    const x0 = live ? frame(l, 'acme-shop').w + 80 : 0
    const liveH = live ? frame(l, 'acme-shop').h : 0
    const best = Math.max(...Array.from({ length: n }, (_, k) => {
      const rows = Math.ceil(n / (k + 1)), cols = Math.ceil(n / rows)
      return zoom(x0 + cols * 416 + (cols - 1) * 40, Math.max(liveH, rows * 140 + (rows - 1) * 40))
    }))
    assert.ok(Math.abs(zoom(l.width, l.height) - best) < 1e-9, `${live} live, ${n} idle: ${zoom(l.width, l.height)} against ${best}`)
    assert.equal(frames[0].x, x0)
    for (const [i, a] of frames.entries()) {
      assert.ok(a.x + a.w <= l.width && a.y + a.h <= l.height)
      for (const b of frames.slice(i + 1)) assert.ok(a.x + a.w + 40 <= b.x || a.y + a.h + 40 <= b.y, 'down a column, then the next one')
    }
  }
})
