// The card of a coordinator that works alone on its owner's word (spec 64, section 6.5): its colour, its pill and its box.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CARD_CSS, PILL_CSS, hoverHtml, pillHtml, sideOf, sinceText, tinted } from './autonomy-view'
import { startApp } from './app'
import { cardHtml } from './render'
import { icon } from './icons'
import { mark } from './marks'
import { layoutCanvas, type CanvasNode, type Look } from './model'
import { buildTree } from '../model'
import type { Autonomy, RawWorktree } from '../types'
import { agent, terminal, worktree } from '../../test-support/fixtures/acme'
import { withFrame } from '../../test-support/frame-dom'

const RECORD: Autonomy = { ended: false, may: 'merge in dev', asks: 'release', until: 'the cart ships', since: new Date(2026, 11, 24, 10, 38).getTime() }
const ENDED: Autonomy = { ...RECORD, ended: true }
const node = (look: Look = 'waits', autonomy?: Autonomy): CanvasNode => ({
  card: { id: 'c:l', name: 'Coordinate acme', engine: 'claude', state: 'waiting', project: 'acme-api', branch: 'main', kind: 'terminal' },
  size: 'agent', look, what: 'Cart', log: [{ k: 'say', t: 'Go on' }], workerOf: null, since: null,
  foot: { left: null, ws: 'main', host: 'this computer', tok: 1200, age: null }, x: 1, y: 2, w: 320, h: 210,
  ...(autonomy ? { autonomy } : {}),
})
const classOf = (html: string) => /^<div class="([^"]*)"/.exec(html)![1].split(' ')

test('with no record the card is the one of 1.1.2, letter for letter', () => {
  assert.equal(cardHtml(node()), `<div class="node s-waits z-agent" data-id="c:l" style="left:1px;top:2px">
<div class="ntop">${mark('waits')}${icon('claude')}<div class="ntitle" title="Coordinate acme">Coordinate acme</div></div>
<div class="nsub"><span class="state">waits for workers</span><span class="what" title="Cart">Cart</span></div>
<div class="nlog"><div class="nlines"><div class="ln say"><b>\u2022</b><span>Go on</span></div></div></div>
<div class="nmeta"><span class="ws" title="main">main</span><span class="host">this computer</span><span class="tok">1.2K</span></div><button class="cclose" type="button" tabindex="-1">Close terminal</button>
</div>`)
})

test('a record that holds colours the card, but for one that needs you, and always shows its pill', () => {
  for (const look of ['waits', 'working', 'done'] as Look[]) {
    const html = cardHtml(node(look, RECORD))
    assert.ok(classOf(html).includes('autonomous'), look)
    assert.match(html, /<span class="auto" title="autonomous"><svg [^>]*>.*?<\/svg>autonomous<\/span><\/div>\n<div class="nlog">/, look)
    assert.equal(tinted(RECORD, look), true)
  }
  const needs = cardHtml(node('needs', RECORD))
  assert.deepEqual(classOf(needs), classOf(cardHtml(node('needs'))), 'needs you keeps its own look')
  assert.match(needs, /<span class="auto" title="autonomous">/)
})

test('a record that ended colours nothing and says so', () => {
  const html = cardHtml(node('waits', ENDED))
  assert.ok(!classOf(html).includes('autonomous'))
  assert.match(html, /<span class="auto end" title="autonomy ended">.*?autonomy ended<\/span>/)
  assert.match(html, /<div class="hov end"><b><svg.*?<\/svg>Autonomy ended<\/b>/)
})

test('the box says May, Asks you, Until and Since, in that order, and no Asks you when nothing was said', () => {
  const rows = (a: Autonomy) => [...hoverHtml(a).matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g)].map((m) => [m[1], m[2]])
  assert.deepEqual(rows(RECORD), [['May', 'merge in dev'], ['Asks you', 'release'], ['Until', 'the cart ships'], ['Since', '24 Dec, 10:38']])
  assert.deepEqual(rows(ENDED), rows(RECORD))
  assert.deepEqual(rows({ ...RECORD, asks: null }).map((r) => r[0]), ['May', 'Until', 'Since'])
  assert.ok(cardHtml(node('waits', RECORD)).endsWith(`${hoverHtml(RECORD)}\n</div>`), 'inside the card, last')
  assert.equal(sinceText(new Date(2026, 0, 4, 9, 5).getTime()), '4 Jan, 09:05')
})

test('the words of the record are text, never markup', () => {
  const evil = '<img src=x onerror=1>"\''
  const html = cardHtml(node('waits', { ...RECORD, may: evil, asks: evil, until: evil }))
  assert.doesNotMatch(html, /<img/)
  assert.equal(html.match(/&lt;img src=x onerror=1&gt;&quot;&#39;/g)?.length, 3)
  assert.doesNotMatch(pillHtml(RECORD), /merge in dev/)
})

test('the Canvas gives the record to the coordinator\'s card, and none to a bot\'s', () => {
  const run = { run: '2026-12-24-acme', coordinator: 'term_c', coordinatorFile: true, agents: [] }
  const of = (over: Partial<RawWorktree>) => {
    const wt = { ...worktree({ worktreeId: 'w', agents: [agent({ paneKey: 'c:l', address: 'term_c' })] }), ...over }
    const tree = buildTree({ worktrees: [wt], terminals: [terminal('term_c', 'c', 'l')], dispatches: [], runs: [run], autonomyOf: () => RECORD })
    if (over.bot) tree.agents['c:l'].autonomy = RECORD // the tree gives a bot none; its card would draw none either
    return layoutCanvas(tree, {}, { bots: [], projects: {}, tokens: {} } as never).nodes
  }
  assert.deepEqual(of({}).map((n) => n.autonomy), [RECORD])
  const bot = of({ bot: 'Acme' })
  assert.deepEqual(bot.map((n) => [n.size, 'autonomy' in n]), [['bot', false]])
})

test('the box goes above or to the left only where that gives it more room', () => {
  const free = { top: 0, bottom: 800, left: 0, right: 1000 }, box = { w: 320, h: 150 }
  const card = (left: number, top: number, w = 320, h = 210) => ({ left, top, right: left + w, bottom: top + h })
  assert.deepEqual(sideOf(card(100, 100), box, free), { up: false, left: false })
  assert.deepEqual(sideOf(card(100, 440), box, free), { up: false, left: false }, 'it just fits: 650 + 150')
  assert.deepEqual(sideOf(card(100, 441), box, free), { up: true, left: false })
  assert.deepEqual(sideOf(card(100, 60, 320, 640), box, free), { up: false, left: false }, 'fits neither way: 100 below, 60 above')
  assert.deepEqual(sideOf(card(100, 100, 320, 640), box, free), { up: true, left: false }, 'fits neither way: 60 below, 100 above')
  assert.deepEqual(sideOf(card(680, 100), box, free), { up: false, left: false }, 'it just fits: 680 + 320')
  assert.deepEqual(sideOf(card(681, 100), box, free), { up: false, left: true })
  assert.deepEqual(sideOf(card(100, 100, 96), box, { ...free, right: 400 }), { up: false, left: false }, 'fits neither way: 300 to the right, 196 to the left')
  assert.deepEqual(sideOf(card(450, 100, 96), box, { ...free, left: 380, right: 760 }), { up: false, left: false }, 'what an open dock covers is not free')
})

test('its corner on the Canvas grows as the view zooms out, so that it can be read', async () => {
  const snap = { tree: buildTree({ worktrees: [worktree({ agents: [agent()] })], terminals: [], dispatches: [], runs: [] }), at: 1, error: null, tokensToday: { total: 0, since: null }, accounts: { list: [], forecast: null, error: null }, cost: { workspaces: [], tasks: [], total: 0, price: null }, logs: {}, extras: { bots: [], projects: {}, tokens: {} }, today: null }
  await withFrame(async () => snap, async ({ byId }) => {
    startApp(orca)
    Object.assign(byId('stage'), { clientWidth: 1200, clientHeight: 800 })
    await new Promise((r) => setTimeout(r, 0))
    const style = byId('world').style, zoom = () => Number(/scale\(([\d.]+)\)/.exec(style.transform)![1])
    assert.equal(zoom(), 1)
    assert.equal(style['--cg-inv'], '1')
    byId('stage').on.wheel({ target: { closest: () => null }, preventDefault: () => {}, deltaY: Math.log(2) / 0.0015, clientX: 0, clientY: 0 })
    assert.ok(Math.abs(zoom() - 0.5) < 1e-9)
    assert.ok(Math.abs(Number(style['--cg-inv']) - 2) < 1e-9)
  })
})

test('the Canvas puts each box where it shows whole: at a read, at a zoom, at a click, on Esc and at a new size', async () => {
  const snap = { tree: buildTree({ worktrees: [worktree({ agents: [agent()] })], terminals: [], dispatches: [], runs: [] }), at: 1, error: null, tokensToday: { total: 0, since: null }, accounts: { list: [], forecast: null, error: null }, cost: { workspaces: [], tasks: [], total: 0, price: null }, logs: {}, extras: { bots: [], projects: {}, tokens: {} }, today: null }
  const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height })
  await withFrame(async () => snap, async ({ body, byId, timers, fire }) => {
    const on = new Set<string>(), covered: Record<string, number> = {}
    const card = { getBoundingClientRect: rect(600, 100, 320, 210) }
    const box = { parentElement: card, getBoundingClientRect: rect(0, 0, 320, 150), classList: { toggle: (c: string, yes: boolean) => { if (yes) on.add(c); else on.delete(c) } } }
    const page = document as unknown as { querySelector: (s: string) => unknown }
    page.querySelector = (s) => (s in covered ? { offsetWidth: covered[s] } : null)
    const tick = () => new Promise((r) => setTimeout(r, 0))
    startApp(orca)
    Object.assign(byId('world'), { querySelectorAll: (s: string) => (s === '.hov' ? [box] : []) })
    Object.assign(byId('stage'), { clientWidth: 1000, clientHeight: 800, getBoundingClientRect: rect(0, 0, 1000, 800) })
    await tick()
    assert.deepEqual([...on], [], 'below, from its left edge')
    // The card moved to the bottom: seen at the next read, with nothing pressed
    card.getBoundingClientRect = rect(600, 500, 320, 210)
    timers[0].run()
    await tick()
    assert.deepEqual([...on], ['up'])
    // The space between card and box counts: 438 + 210 + 150 is 798 of 800, and 806 with it
    card.getBoundingClientRect = rect(600, 438, 320, 210)
    body.on.click({})
    assert.deepEqual([...on], ['up'], 'cut by 6 px')
    card.getBoundingClientRect = rect(600, 432, 320, 210)
    body.on.click({})
    assert.deepEqual([...on], [])
    covered['.chat.show'] = 440
    body.on.click({})
    assert.deepEqual([...on], ['left'], 'the drawer opened over its right side')
    delete covered['.chat.show']
    covered['.dock.show'] = 380
    card.getBoundingClientRect = rect(700, 100, 200, 210)
    body.on.click({})
    assert.deepEqual([...on], ['left'], '300 to the right, 520 to the left beside the dock')
    covered['.dock.show'] = 650
    byId('stage').on.wheel({ target: { closest: () => null }, preventDefault: () => {}, deltaY: 0, clientX: 0, clientY: 0 })
    assert.deepEqual([...on], [], 'at a zoom, with only 250 left beside a wider dock')
    byId('navGroups').on.click({})
    delete covered['.dock.show']
    fire('keydown', { key: 'Escape', target: null })
    assert.deepEqual([...on], ['left'], 'Esc closed the dock')
    byId('stage').getBoundingClientRect = rect(0, 0, 1400, 800)
    fire('resize')
    assert.deepEqual([...on], [], 'a wider window')
  })
})

test('the styles are the approved page\'s', () => {
  for (const rule of [
    ':root { --cg-auto: #22b8cf; --auto-ink: color-mix(in oklab, var(--cg-auto) 78%, var(--sg-fg)); }',
    '.auto.end { color: var(--sg-muted-fg); border: 1px dashed var(--sg-border); background: none; }',
  ]) assert.ok(PILL_CSS.includes(rule), rule)
  for (const rule of [
    '.node.autonomous { background: color-mix(in oklab, var(--cg-auto) 17%, var(--sg-card)); }',
    '.node.autonomous:not(.s-working, :hover) { border-color: color-mix(in oklab, var(--cg-auto) 60%, var(--sg-border)); }',
    '.stage.drag .hov { visibility: hidden; }',
  ]) assert.ok(CARD_CSS.includes(rule), rule)
  assert.match(CARD_CSS, /\.hov \{[^}]*visibility: hidden;[^}]*pointer-events: none;/)
  assert.doesNotMatch(CARD_CSS, /display: none/, 'a box with no size cannot be placed')
})
