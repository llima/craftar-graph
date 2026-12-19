import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mark, MARK_CSS } from './marks'
import { layoutCanvas } from './model'
import { cardHtml, regionHtml, subCardHtml } from './render'
import { feedCards, feedHtml, taskRows, tasksHtml } from './views'
import { groupRows, groupsHtml } from './dock-views'
import { LEGEND_HTML } from './icons'
import { CSS } from './styles'
import type { Tree, TreeAgent } from '../types'

const ag = (id: string, over: Partial<TreeAgent> = {}): TreeAgent => ({
  id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
  stateSince: 1, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`, description: null, tool: null, toolInput: null,
  project: 'acme-shop', worktreeId: 'w', worktreeSelector: null, worktreeLabel: 'main', parentId: null, source: 'none',
  run: null, alsoClaimedBy: [], children: [], subagents: [], lastMessage: null, ...over,
})
const tree = (...agents: TreeAgent[]): Tree => ({ projects: [{ name: 'acme-shop', waiting: [], worktrees: [{ id: 'w', label: 'main', branch: 'main', path: null, isMain: true, worktreeSelector: null, roots: [], bot: null }] }], agents: Object.fromEntries(agents.map((a) => [a.id, a])) })
const STATES = { working: ag('r'), done: ag('d', { state: 'done' }), needs: ag('n', { state: 'waiting' }), waits: ag('c', { monitoring: true }) }

test('each state has one mark, told apart by its shape and not by colour alone', () => {
  const shapes = (['working', 'done', 'needs', 'waits', 'idle'] as const).map((s) => mark(s).replace(/(stroke|fill)="(#[0-9a-f]+|currentColor)"|mk-\w+/g, ''))
  assert.equal(new Set(shapes).size, 5)
})

test('the same mark stands on the card, the worktree header, Feed, Tasks, Groups and a subagent card, and in the legend', () => {
  for (const [state, agent] of Object.entries(STATES)) {
    const t = tree({ ...agent, subagents: state === 'working' || state === 'done' ? [{ id: 's', agentType: 'Explore', description: null, state, startedAt: 1 }] : [] }), l = layoutCanvas(t, {}), m = mark(state as 'working')
    const has = (html: string, where: string) => assert.ok(html.includes(m), `${state} in ${where}`)
    has(cardHtml(l.nodes[0]), 'the card')
    has(regionHtml(l.regions.find((r) => r.kind === 'wt')!), 'the worktree header')
    has(tasksHtml(taskRows(t), 2), 'Tasks')
    has(LEGEND_HTML, 'the legend')
    if (state === 'needs') has(feedHtml(feedCards(t), null, [], t), 'Feed')
    if (state !== 'done') has(groupsHtml(groupRows(l)), 'Groups')
    for (const s of l.subs) has(subCardHtml(s, 2), 'a subagent card')
  }
})

test('no older rule of the legend paints over the marks', () => {
  assert.doesNotMatch(CSS, /\.legend svg path/)
})

test('only working spins, never for a person who asks for less motion, and its border is quieter than needs you', () => {
  assert.match(MARK_CSS, /\.mk-working \{[^}]*animation: cg-spin/)
  assert.equal(MARK_CSS.match(/animation: cg-spin/g)!.length, 1)
  assert.match(MARK_CSS, /@media \(prefers-reduced-motion: reduce\) \{[^@]*animation: none/)
  assert.match(MARK_CSS, /\.world\.far \.ntop \.mk \{ width: 40px/, 'large enough at a first zoom of a quarter')
  assert.match(MARK_CSS, /\.node\.s-working \{[^}]*border-color: color-mix\(/)
})
