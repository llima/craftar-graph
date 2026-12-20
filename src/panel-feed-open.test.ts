// The side panel's Feed: a waiting agent's card with a terminal is a button that opens that terminal; a chat's card is
// not, and says why. The Canvas's own Feed is unchanged. Acme data only.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { listHtml, type Choice, type PanelSnapshot } from './panel-view'
import { feedHtml } from './canvas/views'
import { buildTree } from './model'
import { feedCards } from './views'
import type { Tree } from './types'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

const now = 1_800_000_000_000
const waiting = { state: 'waiting', stateStartedAt: now - 5 * 60_000 }
const tree: Tree = buildTree({
  worktrees: [worktree({ agents: [
    agent({ paneKey: 'tA:l', address: 'term_a', conversationName: 'acme a', ...waiting }),
    agent({ paneKey: 'a"b<c:l', address: 'term_b', conversationName: 'acme b', ...waiting }),
    agent({ paneKey: 'structured-agent-session-c:1', address: 'orca_session_id:c', conversationName: 'acme chat', ...waiting }),
  ] })],
  terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'a"b<c', 'l')], dispatches: [], runs: [],
})
const snap: PanelSnapshot = { tree, at: 1, error: null, today: null }
const feed: Choice = { tab: 'feed', selected: null, open: {} }
const cards = (html: string) => [...html.matchAll(/<article class="card needs[^"]*"[^>]*>.*?<\/article>/gs)].map((m) => m[0])

test('a waiting agent with a terminal: its card is a button that names what it does', () => {
  const html = listHtml(snap, feed, now)
  const a = cards(html).find((c) => c.includes('data-open="tA:l"'))
  assert.ok(a, 'the card of tA:l carries data-open')
  assert.match(a, /<article class="card needs go" data-open="tA:l" role="button" tabindex="0" title="Open this agent&#39;s terminal in Orca">/)
  assert.match(a, /<p class="c-go">Open terminal ›<\/p><\/article>$/)
  assert.ok(html.includes('data-open="a&quot;b&lt;c:l"'), 'the id is escaped')
})

test('a chat agent: its card is not a button, and says why', () => {
  const html = listHtml(snap, feed, now)
  const c = cards(html).find((x) => x.includes('acme chat'))
  assert.ok(c)
  assert.ok(!/data-open|role="button"|tabindex/.test(c))
  assert.match(c, /<p class="c-go off">A chat with no terminal: open it from Orca\.<\/p><\/article>$/)
})

test('the Canvas draws its Feed as before: no card is a button there', () => {
  const html = feedHtml(feedCards(tree), null, [], tree)
  assert.equal(cards(html).length, 3)
  assert.ok(!/data-open|role="button"|class="c-go/.test(html))
})
