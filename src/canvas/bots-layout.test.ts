import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layoutCanvas, type CanvasExtras } from './model'
import type { Tree, TreeAgent, TreeWorktree } from '../types'

function ag(id: string, over: Partial<TreeAgent> = {}): TreeAgent {
  return {
    id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
    stateSince: 1, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`, description: null, tool: null, toolInput: null,
    project: 'acme-desk', worktreeId: 'wt-desk', worktreeSelector: null, worktreeLabel: 'main', parentId: null, source: 'none',
    run: null, alsoClaimedBy: [], children: [], subagents: [], ...over,
  }
}
const wt = (id: string, roots: string[], bot: string | null): TreeWorktree => ({ id, label: id, branch: id, path: `/home/acme/${id}`, isMain: false, worktreeSelector: null, roots, bot })
const bot = (i: number): CanvasExtras['bots'][0] => ({ id: `x${i}`, name: `Acme Bot ${i}`, agent: 'claude', paused: false, chats: i, avatar: null })

test('with bots only, the world is as wide and tall as the Bots region', () => {
  const l = layoutCanvas({ projects: [], agents: {} }, {}, { bots: [bot(1)], projects: {}, tokens: {} })
  const r = l.regions.find((x) => x.kind === 'bots')!
  assert.ok(l.width >= r.x + r.w, `width ${l.width} covers the region`)
  assert.ok(l.height >= r.y + r.h, `height ${l.height} covers the region`)
})

test('the Bots region grows with its cards: five bots stay inside it', () => {
  const l = layoutCanvas({ projects: [], agents: {} }, {}, { bots: [1, 2, 3, 4, 5].map(bot), projects: {}, tokens: {} })
  const r = l.regions.find((x) => x.kind === 'bots')!
  for (const n of l.nodes) assert.ok(n.x + n.w <= r.x + r.w - 30, `${n.card.name} inside`)
  assert.ok(l.width >= r.x + r.w)
})

test('every agent of a bot worktree is drawn exactly once, its other agents under the bot card', () => {
  const tree: Tree = {
    projects: [{ name: 'acme-desk', worktrees: [wt('wt-desk', ['b1', 'b2'], 'Acme Bot 1')], waiting: [] }],
    agents: {
      b1: ag('b1', { children: ['k'] }),
      b2: ag('b2'),
      k: ag('k', { role: 'child', parentId: 'b1', agentType: 'codex', source: 'orca' }),
    },
  }
  const l = layoutCanvas(tree, {}, { bots: [bot(1)], projects: {}, tokens: {} })
  const ids = l.nodes.map((n) => n.card.id).sort()
  assert.deepEqual(ids, ['b1', 'b2', 'k'])
  const n = Object.fromEntries(l.nodes.map((x) => [x.card.id, x]))
  assert.equal(n.b1.size, 'bot')
  assert.ok(n.b2.y > n.b1.y && n.k.y > n.b1.y, 'drawn under the bot card')
  const r = l.regions.find((x) => x.kind === 'bots')!
  for (const x of l.nodes) assert.ok(x.y + x.h <= r.y + r.h, `${x.card.id} inside the region`)
  for (const p of l.regions.filter((x) => x.kind === 'project')) assert.ok(p.y >= r.y + r.h)
  assert.deepEqual(l.edges.map((e) => `${e.from}>${e.to}`), ['b1>k'])
})
