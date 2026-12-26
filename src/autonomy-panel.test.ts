// The side panel's Tasks tab: the pill of an autonomous coordinator, its colour, and what its details say.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildTree } from './model'
import { tasksListHtml } from './panel-view'
import { PANEL_CSS } from './panel-styles'
import { icon } from './canvas/icons'
import { mark } from './canvas/marks'
import { pillHtml } from './canvas/autonomy-view'
import { details } from './view'
import type { Autonomy, RawAgent } from './types'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

const RECORD: Autonomy = { ended: false, may: 'open the docs; merge in dev', asks: 'release', until: 'the cart ships', since: 1 }
const treeOf = (a: Autonomy | null, over: Partial<RawAgent> = {}) => buildTree({
  worktrees: [worktree({ agents: [agent({ paneKey: 'c:l', address: 'term_c', taskTitle: 'Coordinate acme', stateStartedAt: 60_000, ...over })] })],
  terminals: [terminal('term_c', 'c', 'l')], dispatches: [], runs: a ? [{ run: '2026-12-24-acme', coordinator: 'term_c', coordinatorFile: true, agents: [] }] : [], autonomyOf: () => a,
})
const list = (a: Autonomy | null, over: Partial<RawAgent> = {}) => tasksListHtml(treeOf(a, over), { tab: 'tasks', selected: 'c:l', open: { done: true } }, 360_000)
const rows = (a: Autonomy | null) => details('c:l', treeOf(a), 360_000)

test('with no record a row and its details are the ones of 1.1.2, letter for letter', () => {
  assert.equal(list(null), `<button class="sec" type="button" data-group="working" aria-expanded="true">${mark('working')}Working <span class="">1</span></button><div class="card"><button class="entry" type="button" data-agent="c:l" aria-pressed="true"><time>5 min</time>${icon('claude')}<span class="txt"><span class="who" title="Coordinate acme">Coordinate acme</span></span></button><div class="more"><dl><dt>Description</dt><dd>Coordinate acme</dd><dt>State</dt><dd>working since 5 min</dd><dt>Link</dt><dd>no recorded link</dd><dt>Worktree</dt><dd>acme-portal \u00b7 main</dd></dl><button class="open" type="button" data-open="c:l">Open session</button></div></div>`)
  assert.deepEqual(rows(null).map((r) => r.label), ['Description', 'State', 'Link', 'Worktree'])
})

test('a record that holds colours the row and puts its pill after the name, before what it does', () => {
  const html = list(RECORD, { toolName: 'Bash', toolInput: 'npm test' })
  assert.match(html, /<button class="entry autonomous" type="button" data-agent="c:l"/)
  assert.ok(html.includes(`>Coordinate acme</span>${pillHtml(RECORD)}<span class="muted">Bash: npm test</span>`))
  assert.match(list(RECORD, { state: 'done' }), /class="entry autonomous"/)
})

test('one that needs you, or whose record ended, keeps the pill and no colour', () => {
  for (const html of [list(RECORD, { state: 'waiting' }), list({ ...RECORD, ended: true })]) {
    assert.match(html, /<button class="entry" /)
    assert.match(html, /<span class="auto/)
  }
})

test('the details end with what it may do, what it asks and until when', () => {
  assert.deepEqual(rows(RECORD).slice(-3), [{ label: 'Autonomy', value: 'may open the docs; merge in dev' }, { label: 'Asks you', value: 'release' }, { label: 'Until', value: 'the cart ships' }])
  assert.deepEqual(rows({ ...RECORD, ended: true }).slice(-3).map((r) => r.value), ['ended; could open the docs; merge in dev', 'release', 'the cart ships'])
  assert.deepEqual(rows({ ...RECORD, asks: null }).slice(-2).map((r) => r.label), ['Autonomy', 'Until'])
})

test('its words are text in the panel too', () => {
  const html = list({ ...RECORD, may: '<img src=x onerror=1>', until: '{what}' })
  assert.doesNotMatch(html, /<img/)
  assert.match(html, /<dd>may &lt;img src=x onerror=1&gt;<\/dd>/)
  assert.match(html, /<dd>\{what\}<\/dd>/)
})

test('the panel has the pill\'s styles, its colour in both themes, and the drawing alone when it is very narrow', () => {
  assert.ok(PANEL_CSS.includes('.auto { margin-left: auto;'))
  assert.ok(PANEL_CSS.includes('html.light { --auto-ink: color-mix(in oklab, #0b7285 88%, var(--sg-fg)); }'))
  assert.match(PANEL_CSS, /button\.entry\.autonomous, button\.entry\.autonomous\[aria-pressed="true"\] \{ background: color-mix\(in oklab, var\(--cg-auto\) 17%, var\(--sg-card\)\);/)
  assert.match(PANEL_CSS, /@media \(max-width: 259px\) \{ \.entry \.auto \{ font-size: 0;/)
})
