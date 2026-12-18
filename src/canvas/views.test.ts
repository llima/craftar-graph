import assert from 'node:assert/strict'
import { test } from 'node:test'
import { feedCards, parseProgress, taskRows, tasksHtml, feedHtml } from './views'
import type { Tree, TreeAgent, TreeWorktree } from '../types'

function ag(id: string, over: Partial<TreeAgent> = {}): TreeAgent {
  return {
    id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
    stateSince: 1000, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`, description: `task ${id}`, tool: null,
    toolInput: null, project: 'acme-shop', worktreeId: 'wt-a', worktreeSelector: null, worktreeLabel: 'feat/a', parentId: null,
    source: 'none', run: null, alsoClaimedBy: [], children: [], subagents: [], lastMessage: null, ...over,
  }
}
const wt = (id: string, roots: string[]): TreeWorktree => ({ id, label: id, branch: `feat/${id}`, path: `/home/acme/${id}`, isMain: false, worktreeSelector: null, roots, bot: null })

function acmeTree(): Tree {
  return {
    projects: [{ name: 'acme-shop', worktrees: [wt('wt-a', ['w', 'n', 'c', 'd'])], waiting: ['n'] }],
    agents: {
      w: ag('w', { lastMessage: 'Cart totals done.\nprogress: 85%' }),
      n: ag('n', { state: 'waiting', lastMessage: 'Keep the old acme route one more release, or remove it now?\nAsk ops@acme.example if unsure.', stateSince: 2000 }),
      c: ag('c', { role: 'coordinator', monitoring: true, lastMessage: 'Progress 40 %' }),
      d: ag('d', { state: 'done', lastMessage: 'All green.' }),
      s: ag('s', { stuck: { kind: 'idle', minutes: 45 }, lastMessage: 'Still running the acme suite' }),
    },
  }
}

test('progress is never guessed: the last "progress N%" mark, else null', () => {
  assert.equal(parseProgress('progress: 40%\nlater\nProgress 85 %'), 85)
  assert.equal(parseProgress('**Progress**: 7%'), 7)
  assert.equal(parseProgress('progress 250%'), 100)
  assert.equal(parseProgress('done 80% of it'), null)
  assert.equal(parseProgress(null), null)
})

test('Tasks: one row per agent, needs you first, then working, waits, done; progress only from a mark', () => {
  const rows = taskRows(acmeTree())
  assert.deepEqual(rows.map((r) => r.id), ['n', 'w', 's', 'c', 'd'])
  const by = Object.fromEntries(rows.map((r) => [r.id, r]))
  assert.equal(by.w.progress, 85)
  assert.equal(by.c.progress, 40)
  assert.equal(by.n.progress, null)
  assert.equal(by.d.progress, null)
  assert.equal(by.w.branch, 'feat/wt-a')
  assert.equal(by.w.task, 'task w')
  assert.equal(by.w.agent, 'acme w')
  assert.equal(by.w.engine, 'claude')
  assert.equal(by.n.label, 'needs you')
  assert.equal(by.c.label, 'waits for workers')
  assert.equal(by.d.label, 'finished')
})

test('Tasks: an empty bar has no number', () => {
  const html = tasksHtml(taskRows(acmeTree()), 3000)
  assert.match(html, /<table class="tasks">/)
  assert.match(html, /85%/)
  assert.doesNotMatch(html, /null%|NaN/)
  const row = html.split('<tr').find((r) => r.includes('acme n')) ?? ''
  assert.doesNotMatch(row, /\d+%/)
})

test('Feed: a waiting agent is a card with its masked question; a stuck one needs a look; nothing else', () => {
  const cards = feedCards(acmeTree())
  assert.deepEqual(cards.map((c) => [c.id, c.type]), [['n', 'waits for an answer'], ['s', 'needs a look']])
  assert.equal(cards[0].title, 'Keep the old acme route one more release, or remove it now?')
  assert.doesNotMatch(JSON.stringify(cards), /ops@acme\.example/)
  assert.equal(cards[0].project, 'acme-shop')
  assert.equal(cards[0].branch, 'feat/wt-a')
  assert.equal(cards[0].at, 2000)
})

test('Feed: no option chips, no test run card, no deferred card; every value as text', () => {
  const t = acmeTree()
  t.agents.n.lastMessage = '<img src=x onerror=alert(1)> pick one'
  const html = feedHtml(feedCards(t), null, [])
  assert.doesNotMatch(html, /c-opt|test run|deferred/)
  assert.ok(!html.includes('<img src=x'))
  assert.match(html, /Waiting for you/)
})
