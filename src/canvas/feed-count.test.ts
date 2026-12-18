import assert from 'node:assert/strict'
import { test } from 'node:test'
import { feedCards, feedHtml } from './views'
import type { Tree, TreeAgent } from '../types'

const ag = (id: string, over: Partial<TreeAgent>): TreeAgent => ({
  id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
  stateSince: 1000, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`, description: null, tool: null, toolInput: null,
  project: 'acme-shop', worktreeId: 'wt-a', worktreeSelector: null, worktreeLabel: 'feat/a', parentId: null, source: 'none',
  run: null, alsoClaimedBy: [], children: [], subagents: [], lastMessage: 'acme?', ...over,
})

test('the Waiting for you count is who waits for an answer; a needs a look card does not count', () => {
  const tree: Tree = {
    projects: [{ name: 'acme-shop', worktrees: [{ id: 'wt-a', label: 'feat/a', branch: 'feat/a', path: '/home/acme/a', isMain: false, worktreeSelector: null, roots: ['n', 's'], bot: null }], waiting: ['n'] }],
    agents: { n: ag('n', { state: 'waiting' }), s: ag('s', { stuck: { kind: 'idle', minutes: 45 } }) },
  }
  const html = feedHtml(feedCards(tree), null, [], tree)
  assert.ok(html.includes('Waiting for you <span class="n">1</span>'))
})
