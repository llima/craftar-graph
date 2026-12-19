import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layoutCanvas } from './model'
import { regionHtml } from './render'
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
