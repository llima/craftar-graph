import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CLAUDE_D, icon } from './icons'
import { layoutCanvas } from './model'
import { feedHtml } from './views'
import type { Tree } from '../types'

test('G18: Claude\'s mark only for Claude; an engine with no mark of its own gets the neutral one', () => {
  assert.ok(icon('claude').includes(CLAUDE_D))
  for (const e of ['gemini', 'opencode', 'unknown', '', '"><img src=x onerror=acme>']) {
    const h = icon(e)
    assert.ok(!h.includes(CLAUDE_D), e)
    assert.match(h, /^<svg class="sicon"[^>]*aria-label="Agent"/)
    assert.ok(!h.includes('onerror'))
  }
  assert.equal(icon('gemini'), icon(''))
})

test('G18: a bot\'s card takes its session\'s engine when bot list does not name it, never Claude by default', () => {
  const agent = { id: 'b', handle: 'term_b', orcaSessionId: null, role: 'agent', agentType: 'Gemini', shellLabel: 'Gemini CLI', state: 'working', stateSince: 1, updatedAt: 1, monitoring: false, stuck: null, title: 'acme desk', description: null, tool: null, toolInput: null, project: 'acme-desk', worktreeId: 'wt-b', worktreeSelector: null, worktreeLabel: 'main', parentId: null, source: 'none', run: null, alsoClaimedBy: [], children: [], subagents: [] }
  const tree = { projects: [{ name: 'acme-desk', worktrees: [{ id: 'wt-b', label: 'main', branch: 'main', path: null, isMain: true, worktreeSelector: null, roots: ['b'], bot: 'Acme Desk' }], waiting: [] }], agents: { b: agent } } as unknown as Tree
  assert.equal(layoutCanvas(tree, {}).nodes[0].card.engine, 'gemini')
})

test('G18: a Today entry with no agent in the tree does not wear Claude\'s mark', () => {
  const html = feedHtml([], null, [{ kind: 'limit', id: 'l', at: 1, title: 'acme limit', line: 'Week: 82% used', agentId: null }] as never, { projects: [], agents: {} })
  assert.match(html, /acme limit/)
  assert.ok(!html.includes(CLAUDE_D))
})
