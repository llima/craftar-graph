import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cardHtml, esc, headerHtml, lineHtml, regionHtml } from './render'
import type { CanvasNode, Region } from './model'

const EVIL = '<img src=x onerror=alert(1)>"\'&'

function node(over: Partial<CanvasNode> = {}): CanvasNode {
  return {
    card: { id: 'a1', name: EVIL, engine: 'claude', state: 'working', project: EVIL, branch: EVIL, kind: 'terminal' },
    size: 'agent', look: 'working', what: EVIL, log: [{ k: 'say', t: EVIL }, { k: 'tool', t: 'Bash', d: EVIL, n: 2 }],
    subagents: [{ id: 's1', agentType: EVIL, description: EVIL, state: 'working', startedAt: 1 }], workerOf: EVIL,
    since: null, x: 0, y: 0, w: 320, h: 210, ...over,
  }
}

test('every value goes into the page as text, never as markup', () => {
  assert.equal(esc(EVIL), '&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;')
  for (const html of [
    cardHtml(node()),
    cardHtml(node({ size: 'worker' })),
    lineHtml({ k: 'ask', t: EVIL }),
    lineHtml({ k: 'tool', t: EVIL, d: EVIL }),
    regionHtml({ id: 'wt', kind: 'wt', project: 'p', x: 0, y: 0, w: 10, h: 10, branch: EVIL, run: EVIL, need: true, agents: [['claude', 'needs']] } as Region),
    regionHtml({ id: 'p', kind: 'project', x: 0, y: 0, w: 10, h: 10, name: EVIL, meta: EVIL } as Region),
    regionHtml({ id: 'i', kind: 'idle', project: 'p', x: 0, y: 0, w: 10, h: 10, items: [{ id: 'w', branch: EVIL }] } as Region),
    headerHtml({ working: 1, waiting: 0, tokensToday: 5, busiest: { label: EVIL, pct: 50, runsOut: EVIL, resets: EVIL }, totalTokens: 1, cost: EVIL }),
  ]) {
    assert.ok(!html.includes('<img src=x'), html)
    assert.ok(!html.includes('onerror=alert(1)>'), html)
  }
})

test('a card shows its name, its console lines and, for a worker, whose worker it is', () => {
  const html = cardHtml(node({ card: { id: 'a1', name: 'AGENT 1', engine: 'claude', state: 'working', project: 'acme-shop', branch: 'feat/a', kind: 'terminal' }, log: [{ k: 'say', t: 'acme ok' }], what: null, subagents: [], workerOf: null }))
  assert.match(html, /AGENT 1/)
  assert.match(html, /acme ok/)
  assert.match(html, /data-id="a1"/)
  const w = cardHtml(node({ size: 'worker', workerOf: 'AGENT 1', log: [], what: null, subagents: [] }))
  assert.match(w, /AGENT 1/)
})

test('the header shows the B7 numbers and hides cost without a price', () => {
  const h = headerHtml({ working: 14, waiting: 2, tokensToday: 41_200_000, busiest: { label: 'Claude · week', pct: 58, runsOut: null, resets: null }, totalTokens: 3_100_000_000, cost: null })
  assert.match(h, />14</)
  assert.match(h, /waiting for you/)
  assert.match(h, /41\.2M/)
  assert.match(h, /58%/)
  assert.match(h, /Claude · week/)
  assert.match(h, /3\.1B/)
  assert.doesNotMatch(h, /est\. cost/)
  const c = headerHtml({ working: 0, waiting: 0, tokensToday: null, busiest: null, totalTokens: 0, cost: '6.00 USD' })
  assert.match(c, /est\. cost/)
  assert.match(c, /6\.00 USD/)
})

test('G13: the Canvas never writes its document, opens no editor or workspace, and reaches no network', () => {
  const dir = join(import.meta.dirname)
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts') && !n.endsWith('.test.ts'))) {
    const t = readFileSync(join(dir, f), 'utf8').split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n')
    assert.doesNotMatch(t, /applyEdit|\.session\(|\.change\(|saveAs|editor\.open|workspace\.open|openExternal/, f)
    assert.doesNotMatch(t, /\bfetch\(|XMLHttpRequest|WebSocket|https?:\/\/(?!www\.w3\.org\/2000\/svg)/, f)
    assert.doesNotMatch(t, /localStorage|sessionStorage|indexedDB|orca\.storage/, f)
  }
})
