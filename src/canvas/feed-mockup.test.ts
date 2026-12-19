import assert from 'node:assert/strict'
import { test } from 'node:test'
import { feedCards, feedHtml } from './views'
import type { Tree, TreeAgent, TreeWorktree } from '../types'

function ag(id: string, over: Partial<TreeAgent> = {}): TreeAgent {
  return {
    id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'waiting',
    stateSince: 1000, updatedAt: 1, monitoring: false, stuck: null, title: 'AGENT 3 acme coupon api', description: null, tool: null,
    toolInput: null, project: 'acme-shop', worktreeId: 'wt-a', worktreeSelector: null, worktreeLabel: 'feat/a', parentId: null,
    source: 'none', run: null, alsoClaimedBy: [], children: [], subagents: [], lastMessage: 'Keep the old acme route?', ...over,
  }
}
const wt = (id: string): TreeWorktree => ({ id, label: id, branch: 'feat/coupons', path: `/home/acme/${id}`, isMain: false, worktreeSelector: null, roots: ['n'], bot: null })
const tree = (): Tree => ({ projects: [{ name: 'acme-shop', worktrees: [wt('wt-a')], waiting: ['n'] }], agents: { n: ag('n') } })

test('Feed: a waiting card is the mockup\'s: project and branch in one span, then the from chip', () => {
  const html = feedHtml(feedCards(tree()), null, [])
  assert.match(html, /<span class="c-where" title="acme-shop \u00b7 feat\/coupons">acme-shop \u00b7 feat\/coupons<\/span><span class="c-from"><svg[\s\S]*?<\/svg><b>AGENT 3 acme coupon api<\/b><span>this computer<\/span><\/span><time class="c-at">/)
})

test('Feed: a Today entry is the mockup\'s row: time, engine icon, one div with who and what', () => {
  const t = tree()
  t.agents.n.agentType = 'codex'
  const html = feedHtml([], null, [{ kind: 'finished', id: 'e1', at: 1000, title: 'acme cart totals', line: 'finished', agentId: 'n' } as never], t)
  assert.match(html, /<div class="entry"><time>[^<]*<\/time><svg[\s\S]*?<\/svg><div><span class="who">acme cart totals<\/span><span class="muted">finished<\/span><\/div><\/div>/)
})

test('Feed: the digest lists who waits for you by name, as the mockup does, not a count', () => {
  const cards = feedCards(tree())
  const digest = { since: 0, workers: { working: 2, waiting: 1, done: 1 }, stuck: 0, tokens: { spent: 12_300_000, partial: false }, tightest: null }
  const html = feedHtml(cards, digest, [])
  assert.match(html, /<h5>Waiting for you<\/h5><ul><li>AGENT 3 acme coupon api<span class="w attn">waits for an answer<\/span><\/li><\/ul>/)
})

test('Feed: a card with no known time shows no time', () => {
  const t = tree()
  t.agents.n.stateSince = null as never
  const html = feedHtml(feedCards(t), null, [], t)
  assert.ok(html.includes('waits for an answer'))
  assert.ok(!html.includes('class="c-at"'))
})
