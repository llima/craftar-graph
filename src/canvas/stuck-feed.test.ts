import assert from 'node:assert/strict'
import { test } from 'node:test'
import { feedCards, feedHtml } from './views'
import { stuckText } from '../stuck'
import type { Tree, TreeAgent } from '../types'

const ag = (over: Partial<TreeAgent>): TreeAgent => ({
  id: 's', handle: 'term_s', orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
  stateSince: 1000, updatedAt: 1, monitoring: false, stuck: null, title: 'acme s', description: null, tool: null, toolInput: null,
  project: 'acme-shop', worktreeId: 'wt-a', worktreeSelector: null, worktreeLabel: 'feat/a', parentId: null, source: 'none',
  run: null, alsoClaimedBy: [], children: [], subagents: [], lastMessage: 'Still running the acme suite', ...over,
})

test('spec 64 §7.4: a "needs a look" card says why the agent is marked stuck', () => {
  const why = { kind: 'idle' as const, minutes: 45 }
  const tree: Tree = { projects: [{ name: 'acme-shop', worktrees: [{ id: 'wt-a', label: 'feat/a', branch: 'feat/a', path: '/home/acme/a', isMain: false, worktreeSelector: null, roots: ['s'], bot: null }], waiting: [] }], agents: { s: ag({ stuck: why }) } }
  const cards = feedCards(tree)
  assert.equal(cards.length, 1)
  assert.equal(cards[0].why, stuckText(why))
  assert.ok(feedHtml(cards, null, [], tree).includes(`<p class="c-note">${stuckText(why)}</p>`))
})
