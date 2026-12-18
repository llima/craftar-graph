import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layoutCanvas } from './model'
import type { Tree, TreeAgent, TreeWorktree } from '../types'

function ag(id: string, project: string, worktreeId: string): TreeAgent {
  return {
    id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
    stateSince: 1, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`, description: null, tool: null, toolInput: null,
    project, worktreeId, worktreeSelector: null, worktreeLabel: worktreeId, parentId: null, source: 'none',
    run: null, alsoClaimedBy: [], children: [], subagents: [],
  }
}
const wt = (id: string, roots: string[]): TreeWorktree => ({ id, label: id, branch: id, path: `/home/acme/${id}`, isMain: false, worktreeSelector: null, roots, bot: null })

function acme(): Tree {
  return {
    projects: [
      { name: 'acme-shop', worktrees: [wt('s1', ['a']), wt('s2', ['b'])], waiting: [] },
      { name: 'acme-api', worktrees: [wt('p1', ['c']), wt('p2', ['d'])], waiting: [] },
    ],
    agents: { a: ag('a', 'acme-shop', 's1'), b: ag('b', 'acme-shop', 's2'), c: ag('c', 'acme-api', 'p1'), d: ag('d', 'acme-api', 'p2') },
  }
}

test('as in the mockup: the first project lays its tiles side by side, every other project is one narrow column', () => {
  const l = layoutCanvas(acme(), {})
  const r = Object.fromEntries(l.regions.map((x) => [x.id, x]))
  assert.equal(r.s1.y, r.s2.y, 'first project: one row')
  assert.ok(r.s2.x > r.s1.x)
  assert.equal(r.p1.x, r.p2.x, 'other project: one column')
  assert.ok(r.p2.y > r.p1.y)
})

test('a frame is as wide as its tiles, never padded out to 1700', () => {
  const l = layoutCanvas(acme(), {})
  for (const p of l.regions.filter((x) => x.kind === 'project')) {
    const tiles = l.regions.filter((x) => x.kind === 'wt' && x.x >= p.x && x.x < p.x + p.w)
    const right = Math.max(...tiles.map((t) => t.x + t.w))
    assert.equal(p.x + p.w, right + 24, `${p.name} ends P_PAD after its last tile`)
  }
})
