import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groupRows, groupsHtml } from './dock-views'
import { layoutCanvas } from './model'
import { regionHtml } from './render'
import { CSS } from './styles'
import { DOCK_CSS } from './dock-styles'
import { buildTree } from '../model'
import { agent, worktree } from '../../test-support/fixtures/acme'

const raw = (id: string, repo: string, n = 0) => worktree({ worktreeId: id, repo, branch: `feat/${id}`, displayName: `feat/${id}`, isMainWorktree: false, agents: Array.from({ length: n }, (_, i) => agent({ paneKey: `${id}${i}:l`, address: `term_${id}${i}` })) })
const layout = (...w: ReturnType<typeof raw>[]) => layoutCanvas(buildTree({ worktrees: w, terminals: [], dispatches: [], runs: [] }), {})
type L = ReturnType<typeof layout>
const frame = (l: L, name: string) => l.regions.find((r) => r.kind === 'project' && r.name === name)!

const idles = (n: number) => Array.from({ length: n }, (_, i) => raw(`i${i}`, `acme-${n - i}`))

test('a project with no live agent has no frame, and the drawing is as large as what it shows', () => {
  const live = [raw('s1', 'acme-shop', 1), raw('s2', 'acme-shop'), raw('z1', 'acme-z', 1)]
  const l = layout(...idles(6), ...live), alone = layout(...live)
  assert.deepEqual(l.regions.filter((r) => r.kind === 'project').map((r) => r.name), ['acme-shop', 'acme-z'])
  assert.deepEqual(l.regions, alone.regions, 'as if the others were not there')
  assert.deepEqual([l.width, l.height], [alone.width, alone.height])
  assert.deepEqual(l.regions.filter((r) => r.kind === 'idle').map((r) => [r.project, r.items?.map((i) => i.branch)]), [['acme-shop', ['feat/s2']]], 'inside a live project the row stays')
  assert.deepEqual(l.others.map((p) => p.name), ['acme-1', 'acme-2', 'acme-3', 'acme-4', 'acme-5', 'acme-6'], 'by name')
})

test('with none live nothing is drawn, and a frame comes and goes with its agent', () => {
  const none = layout(...idles(2))
  assert.deepEqual([none.regions, none.nodes, none.width, none.height, none.others.length], [[], [], 0, 0, 2])
  const back = layout(raw('i0', 'acme-2', 1), idles(2)[1])
  assert.deepEqual([back.regions.filter((r) => r.kind === 'project').map((r) => r.name), back.others.map((p) => p.name)], [['acme-2'], ['acme-1']])
})

test('a project whose only agent is drawn below its parent in another one has no frame, and says where its agent is', () => {
  const boss = agent({ paneKey: 'boss:l', address: 'term_boss' }), kid = agent({ paneKey: 'kid:l', address: 'term_kid', parentPaneKey: 'boss:l' })
  const l = layout(worktree({ worktreeId: 's', repo: 'acme-shop', agents: [boss] }), worktree({ worktreeId: 'k', repo: 'acme-kid', agents: [kid] }), raw('q', 'acme-air'))
  assert.deepEqual(l.nodes.map((n) => [n.card.id, n.frame]), [['boss:l', 'project-acme-shop'], ['kid:l', 'project-acme-shop']], 'the case')
  assert.equal(frame(l, 'acme-kid'), undefined)
  assert.deepEqual(l.others.map((p) => [p.name, p.agents, p.frames]), [['acme-air', 0, []], ['acme-kid', 1, [{ id: 'project-acme-shop', name: 'acme-shop' }]]])
  assert.deepEqual(groupRows(l).map((r) => r.name), ['acme-shop', 'acme-kid', 'acme-air'], 'where an agent works stands before where none does')
  const h = groupsHtml(groupRows(l))
  assert.match(h, /data-row="project-acme-kid" data-goto="project-acme-shop"[^>]*>[^<]*<b>acme-kid<\/b><small>1 agent, drawn in acme-shop<\/small><\/button>/)
  assert.equal((h.match(/ disabled/g) ?? []).length, 1, 'only the quiet one')
  assert.equal(new Set([...h.matchAll(/data-row="([^"]*)"/g)].map((m) => m[1])).size, 2, 'each row is told apart when the list is drawn again')
})

test('a live project folds its other worktrees into the row, as the mockup draws it', () => {
  const l = layout(raw('s1', 'acme-shop', 1), raw('i1', 'acme-shop'))
  const html = regionHtml(l.regions.find((r) => r.kind === 'idle')!)
  assert.match(html, /<span class="idlel" title="feat\/i1">No activity \u00b7 1<\/span>/)
  assert.match(html, /<span class="idlec" title="feat\/i1: no agent"><svg class="bell"[\s\S]*<b>feat\/i1<\/b><i>no agent<\/i><\/span>/)
  assert.equal(frame(l, 'acme-shop').meta, '2 worktrees \u00b7 1 agent')
})

test('the row\'s title escapes a branch name', () => {
  const html = regionHtml({ id: 'i', kind: 'idle', project: 'p', x: 0, y: 0, w: 10, h: 10, items: [{ id: 'w', branch: '"><img src=x onerror=acme>' }] })
  assert.ok(!html.includes('<img'))
  assert.equal((html.match(/"&gt;|&quot;&gt;/g) ?? []).length >= 2, true)
})

const rowHtml = (w: number, ...branches: string[]) => regionHtml({ id: 'i', kind: 'idle', project: 'p', x: 0, y: 0, w, h: 52, items: branches.map((b, i) => ({ id: `w${i}`, branch: b })) })
const chips = (h: string) => [...h.matchAll(/<b>([^<]*)<\/b>/g)].map((m) => m[1])

test('a chip that does not fit the row is counted as +N, with every branch in the title', () => {
  const h = rowHtml(368, 'main', 'docs/returns', 'feat/gift-cards')
  assert.deepEqual(chips(h), ['main'])
  assert.match(h, /<span class="idlem" title="main, docs\/returns, feat\/gift-cards">\+2<\/span>/)
  assert.match(h, /No activity \u00b7 3</)
  const wide = rowHtml(1200, 'main', 'docs/returns', 'feat/gift-cards')
  assert.equal(chips(wide).length, 3)
  assert.ok(!wide.includes('idlem'))
})

test('the first chip always shows, and a name too long for the row ends in an ellipsis inside it', () => {
  const long = `feat/${'acme-'.repeat(30)}end`
  assert.deepEqual(chips(rowHtml(368, long)), [long])
  assert.ok(!rowHtml(368, long).includes('idlem'))
  assert.match(rowHtml(368, long, 'main'), /\+1<\/span>/)
  assert.match(CSS + DOCK_CSS, /\.idlec b \{[^}]*text-overflow: ellipsis/)
  assert.match(CSS + DOCK_CSS, /\.idlec \{[^}]*min-width: 0/)
})
