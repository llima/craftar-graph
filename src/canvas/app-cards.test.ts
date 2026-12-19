import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startApp } from './app'
import type { CanvasSnapshot } from '../canvas-types'
import type { TreeAgent } from '../types'
import { withFrame, type El } from '../../test-support/frame-dom'

const tick = () => new Promise((r) => setTimeout(r, 0))
const agent = (id: string, over: Partial<TreeAgent>): TreeAgent => ({
  id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
  stateSince: 1, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`, description: null, tool: null, toolInput: null,
  project: 'acme-shop', worktreeId: 'w1', worktreeSelector: null, worktreeLabel: 'main', parentId: null, source: 'none',
  run: null, alsoClaimedBy: [], children: [], subagents: [], lastMessage: null, ...over,
})
const snap = (state: TreeAgent['state']): CanvasSnapshot => ({
  tree: {
    projects: [{ name: 'acme-shop', waiting: [], worktrees: [{ id: 'w1', label: 'main', branch: 'main', path: null, isMain: true, worktreeSelector: null, roots: [], bot: null }] }],
    agents: { z: agent('z', { parentId: 'a', source: 'craftar-run' }), a: agent('a', { state, subagents: [{ id: 's', agentType: 'Explore', description: null, state: 'working', startedAt: 1 }] }) },
  },
  at: 1, error: null, tokensToday: { total: 0, since: null }, accounts: { list: [], forecast: null, error: null },
  cost: { workspaces: [], tasks: [], total: 0, price: null }, direction: { error: null, plans: [] }, logs: {},
  extras: { bots: [], projects: {}, tokens: {} }, today: null,
}) as unknown as CanvasSnapshot
const cardOf = (world: El, key: 'id' | 'parent') => world.find((e) => e.className.startsWith('node') && e.dataset[key] === 'a')

test('the page draws a subagent\'s card, and a click on it opens the drawer of the agent it belongs to, with its mark', async () => {
  const asked: [string, unknown][] = []
  await withFrame(async (name, input) => { asked.push([name, input]); return name === 'graph.canvas' ? snap('working') : { ok: true, at: 1, messages: [] } }, async ({ byId }) => {
    startApp(orca)
    await tick()
    const world = byId('world'), stage = byId('stage'), sub = cardOf(world, 'parent')
    assert.ok(sub, 'the card is on the page')
    const drawn = byId('edges').innerHTML, dots = [...drawn.matchAll(/<circle class="(\w*)" cx="([-\d.]+)" cy="([-\d.]+)" r="([\d.]+)">/g)]
    assert.match(drawn, /agent to its subagent/)
    assert.match(drawn, /<path class="sub" d="M[-\d.]+,[-\d.]+ C[-\d., ]+">/, 'the same curve, in a colour of its own')
    assert.deepEqual(dots.map((d) => [d[1], d[4]]), [['run', '3.5'], ['sub', '3.5']])
    assert.ok(drawn.includes(`${dots[1][2]},${dots[1][3]}"></path><circle class="sub"`), 'the dot is where the line ends')
    assert.match(byId('edges').innerHTML, /class="run" d="M[-\d.]+,[-\d.]+ C/, 'the line to its agent, which stands beside the subagent')
    world.querySelector = () => cardOf(world, 'id')
    const at = { button: 0, pointerId: 1, clientX: 5, clientY: 5, target: { closest: (s: string) => (s.includes('node') ? sub : null) } }
    stage.on.pointerdown(at)
    stage.on.pointerup(at)
    await tick()
    const reads = asked.filter(([n]) => n === 'graph.chat.read')
    assert.equal(reads.length, 1)
    assert.match(JSON.stringify(reads[0][1]), /"a"/)
    assert.ok(byId('drawerRoot').find((k) => k.innerHTML.includes('mk-working')), 'the drawer has the mark')
  })
})

test('a change the worker read is drawn at once, also one that comes during a read, and never sets off a loop', async () => {
  let state: TreeAgent['state'] = 'working', reads = 0, error: string | null = null
  await withFrame(async () => { reads++; return { ...snap(state), error } }, async ({ byId, post, animations }) => {
    startApp(orca)
    await tick()
    const look = () => cardOf(byId('world'), 'id')!.className
    assert.match(look(), /s-working/)
    animations.push({ animationName: 'cg-spin', startTime: 730 }, { animationName: 'acme-slide', startTime: 730 })
    state = 'done'
    post('graph.changed')
    await tick()
    assert.match(look(), /s-done/)
    assert.deepEqual(animations.map((a) => a.startTime), [0, 730], 'the ring goes on where it was, other motion is left alone')
    assert.equal(reads, 2)
    post('graph.changed')
    post('graph.changed')
    await tick()
    assert.equal(reads, 4, 'the one that came during a read is asked for after it, once')
    error = 'acme down'
    post('graph.changed')
    await tick()
    post('graph.changed')
    await tick()
    assert.equal(reads, 5, 'after an error the poll reads again, not the event')
  })
})
