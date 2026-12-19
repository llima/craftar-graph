import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crc32 } from 'node:zlib'
import { AGY_URI, KIRO_URI, LEGEND_HTML } from './icons'
import { CSS } from './styles'
import { kpisHtml, lineHtml } from './render'
import type { CanvasSnapshot } from '../canvas-types'
import { chipsOf, stripHtml } from './strip'
import { headerOf, layoutCanvas } from './model'
import type { Tree, TreeAgent, TreeWorktree } from '../types'

function pngIsWhole(uri: string): void {
  const buf = Buffer.from(uri.replace(/^data:image\/png;base64,/, ''), 'base64')
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  let at = 8
  let last = ''
  while (at < buf.length) {
    const len = buf.readUInt32BE(at)
    const type = buf.subarray(at + 4, at + 8)
    const data = buf.subarray(at + 8, at + 8 + len)
    const crc = buf.readUInt32BE(at + 8 + len)
    assert.equal(crc32(Buffer.concat([type, data])) >>> 0, crc, `chunk ${type.toString('latin1')} at ${at}`)
    last = type.toString('latin1')
    at += 12 + len
  }
  assert.equal(last, 'IEND')
}

test('the Kiro and Antigravity marks are whole PNGs, every chunk checksum right', () => {
  pngIsWhole(KIRO_URI)
  pngIsWhole(AGY_URI)
})

test('the styles keep the mockup rules slice 1 needs, the middle dot before a card\'s "what" included', () => {
  assert.match(CSS, /\.what::before \{ content: '\u00b7 '; \}/)
  assert.match(CSS, /\.node \{/)
  assert.match(CSS, /\.wtframe/)
})

test('a subagent\'s line has its own colour, on the Canvas and in the legend that names it', () => {
  assert.match(LEGEND_HTML, /<path class="sub" d="M0 4h24"\/><\/svg>[^<]*\bsubagent\b/)
  const colour = (rule: string) => CSS.split('\n').find((l) => l.startsWith(rule))?.match(/(?:stroke|fill): (var\(--[\w-]+\))/)?.[1]
  assert.equal(colour('.edges path.sub {'), 'var(--cg-sub)')
  assert.equal(colour('.edges circle.sub {'), 'var(--cg-sub)')
  assert.equal(colour('.legend svg:not(.mk) path.sub {'), 'var(--cg-sub)')
  assert.match(CSS, /--cg-sub: /)
  const at = (rule: string) => CSS.indexOf('\n' + rule)
  assert.ok(at('.edges path.sub {') > at('.edges path {') && at('.edges path.sub {') < at('.edges path.hit {'), 'the wide path under the pointer stays unseen')
})

test('the legend drops the mockup\'s "Read only" line, which predates the chat drawer', () => {
  assert.doesNotMatch(LEGEND_HTML, /Read only/)
  assert.match(LEGEND_HTML, /craftar run/)
})

const balanced = (html: string): boolean => (html.match(/<div\b/g) ?? []).length === (html.match(/<\/div>/g) ?? []).length

test('the header numbers come as two whole blocks, and the cost reaches them', () => {
  const snap = {
    tree: { projects: [], agents: {} }, at: null, error: null, tokensToday: { total: 5_000_000, since: 0 },
    accounts: { list: [], forecast: null, error: null }, logs: {},
    cost: { workspaces: [{ id: 'w', kind: 'workspace', label: 'acme', project: 'acme-shop', tokens: 4_000_000, sessions: 1, workers: 0, workspaces: [], agentId: null }], tasks: [], price: { perMillion: 1, unit: 'USD' }, money: {}, note: null, error: null },
    extras: { bots: [], projects: {}, tokens: {} },
    today: null,
  } as CanvasSnapshot
  const h = headerOf(snap)
  assert.equal(h.totalTokens, 4_000_000)
  assert.equal(h.cost, '4.00 USD')
  const k = kpisHtml(h)
  const m = stripHtml(chipsOf(snap))
  assert.ok(k.startsWith('<div class="kpis">') && balanced(k), k)
  assert.ok(m.startsWith('<div class="mstrip">') && balanced(m), m)
  assert.equal((k.match(/class="kpi[ "]/g) ?? []).length, 3)
  assert.match(m, /est\. cost/)
})

test('every shell tool reads as $, as Swarm Graph marks it', () => {
  for (const t of ['Bash', 'shell', 'exec_command', 'run_terminal_cmd']) assert.match(lineHtml({ k: 'tool', t }), /<b>\$<\/b>/, t)
  assert.match(lineHtml({ k: 'tool', t: 'Read', d: 'src/acme.ts' }), /<b>\u25b8<\/b>/) // the mockup marks other tools with ▸
})


function ag(id: string, over: Partial<TreeAgent> = {}): TreeAgent {
  return {
    id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
    stateSince: 1, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`, description: null, tool: null, toolInput: null,
    project: 'acme-shop', worktreeId: 'wt-c', worktreeSelector: null, worktreeLabel: 'main', parentId: null, source: 'none',
    run: null, alsoClaimedBy: [], children: [], subagents: [], ...over,
  }
}
const wt = (id: string, roots: string[]): TreeWorktree => ({ id, label: id, branch: id, path: `/home/acme/${id}`, isMain: false, worktreeSelector: null, roots })

test('a craftar run spread over worktrees: each agent once, in its own worktree tile, lines across tiles', () => {
  const t: Tree = {
    projects: [{ name: 'acme-shop', worktrees: [wt('wt-c', ['c', 'x', 'c2']), wt('wt-1', ['a1']), wt('wt-2', ['a2'])], waiting: [] }],
    agents: {
      c: ag('c', { role: 'coordinator', children: ['a1', 'a2'] }),
      x: ag('x'),
      c2: ag('c2', { role: 'coordinator', children: [] }),
      a1: ag('a1', { worktreeId: 'wt-1', parentId: 'c', source: 'craftar-run', children: ['w1'] }),
      w1: ag('w1', { worktreeId: 'wt-1', role: 'child', parentId: 'a1', source: 'orca' }),
      a2: ag('a2', { worktreeId: 'wt-2', parentId: 'c', source: 'craftar-run' }),
    },
  }
  const l = layoutCanvas(t, {})
  const ids = l.nodes.map((n) => n.card.id).sort()
  assert.deepEqual(ids, ['a1', 'a2', 'c', 'c2', 'w1', 'x'])
  const tileOf = (id: string) => {
    const n = l.nodes.find((x) => x.card.id === id)!
    return l.regions.find((r) => r.kind === 'wt' && n.x >= r.x && n.x < r.x + r.w && n.y >= r.y && n.y < r.y + r.h)?.id
  }
  assert.equal(tileOf('c'), 'wt-c')
  assert.equal(tileOf('c2'), 'wt-c')
  assert.equal(tileOf('x'), 'wt-c')
  assert.equal(tileOf('a1'), 'wt-1')
  assert.equal(tileOf('w1'), 'wt-1')
  assert.equal(tileOf('a2'), 'wt-2')
  assert.deepEqual(l.edges.map((e) => `${e.from}>${e.to}:${e.kind}`).sort(), ['a1>w1:link', 'c>a1:run', 'c>a2:run'])
})
