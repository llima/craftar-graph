import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layoutCanvas, type CanvasExtras } from './model'
import { cardHtml, regionHtml } from './render'
import type { Tree, TreeAgent, TreeWorktree } from '../types'

function ag(id: string, over: Partial<TreeAgent> = {}): TreeAgent {
  return {
    id, handle: `term_${id}`, orcaSessionId: null, role: 'agent', agentType: 'claude', shellLabel: 'claude', state: 'working',
    stateSince: 1, updatedAt: 1, monitoring: false, stuck: null, title: `acme ${id}`, description: null, tool: null, toolInput: null,
    project: 'acme-shop', worktreeId: 'wt-a', worktreeSelector: null, worktreeLabel: 'feat/a', parentId: null, source: 'none',
    run: null, alsoClaimedBy: [], children: [], subagents: [], ...over,
  }
}
const wt = (id: string, roots: string[], bot: string | null = null): TreeWorktree => ({ id, label: id, branch: id, path: `/home/acme/${id}`, isMain: false, worktreeSelector: null, roots, bot })

const AVATAR = 'data:image/png;base64,iVBORw0KGgo='

function acme(): { tree: Tree; extras: CanvasExtras } {
  return {
    tree: {
      projects: [
        { name: 'acme-desk', worktrees: [wt('wt-desk', ['b1'], 'Acme Desk')], waiting: [] },
        { name: 'acme-shop', worktrees: [wt('wt-a', ['c'])], waiting: [] },
        { name: 'acme-api', worktrees: [wt('wt-api', ['p'])], waiting: [] },
        { name: 'acme-web', worktrees: [wt('wt-web', ['q'])], waiting: [] },
      ],
      agents: {
        b1: ag('b1', { worktreeId: 'wt-desk', project: 'acme-desk' }),
        c: ag('c', { role: 'coordinator', children: ['k'] }),
        k: ag('k', { role: 'child', parentId: 'c', source: 'orca', agentType: 'codex' }),
        p: ag('p', { worktreeId: 'wt-api', project: 'acme-api' }),
        q: ag('q', { worktreeId: 'wt-web', project: 'acme-web' }),
      },
    },
    extras: {
      bots: [
        { id: 'x1', name: 'Acme Desk', agent: 'claude', paused: false, chats: 2, avatar: AVATAR },
        { id: 'x2', name: 'Acme Night', agent: 'codex', paused: true, chats: 0, avatar: null },
      ],
      projects: {
        'acme-shop': { color: '#6366f1', icon: AVATAR },
        'acme-api': { color: '#10b981', icon: null },
      },
      tokens: { c: 3_400_000 },
    },
  }
}

test('G17: a Bots region on top with one card per listed bot; a bot worktree is not a project frame', () => {
  const { tree, extras } = acme()
  const l = layoutCanvas(tree, { b1: [{ k: 'say', t: 'acme desk ok' }] }, extras)
  const bots = l.regions.filter((r) => r.kind === 'bots')
  assert.equal(bots.length, 1)
  const projects = l.regions.filter((r) => r.kind === 'project').map((r) => r.name)
  assert.deepEqual(projects, ['acme-shop', 'acme-api', 'acme-web'])
  for (const r of l.regions.filter((x) => x.kind === 'project')) assert.ok(r.y >= bots[0].y + bots[0].h, r.name)
  const botNodes = l.nodes.filter((n) => n.size === 'bot')
  assert.deepEqual(botNodes.map((n) => n.card.name), ['Acme Desk', 'Acme Night'])
  const desk = botNodes[0]
  assert.equal(desk.card.id, 'b1') // the bot's own agent, so its drawer and console work
  assert.deepEqual(desk.log, [{ k: 'say', t: 'acme desk ok' }])
  assert.equal(desk.avatar, AVATAR)
  assert.equal(botNodes[1].card.id, 'bot:x2') // no session: a card of its own, nothing to open
  assert.equal(botNodes[1].look, 'done')
})

test('G17: a bot card shows its avatar, else its engine mark as the mockup draws it, its chat count, and paused', () => {
  const { tree, extras } = acme()
  const l = layoutCanvas(tree, {}, extras)
  const [desk, night] = l.nodes.filter((n) => n.size === 'bot')
  const a = cardHtml(desk)
  assert.match(a, /<img class="sicon bota" src="data:image\/png;base64,iVBORw0KGgo="/)
  assert.match(a, /2 chats/)
  assert.match(a, /z-bot/)
  const b = cardHtml(night)
  assert.doesNotMatch(b, /<img class="sicon bota"/)
  assert.match(b, /<svg class="sicon"[^>]*aria-label="Codex"/) // no avatar: the engine mark, as the mockup
  assert.match(b, /paused/)
})

test('G19: a frame shows the icon Orca shows, else the badge colour and first letter, else the name only', () => {
  const { tree, extras } = acme()
  const l = layoutCanvas(tree, {}, extras)
  const html = (name: string) => regionHtml(l.regions.find((r) => r.kind === 'project' && r.name === name)!)
  assert.match(html('acme-shop'), /<span class="picon"><img src="data:image\/png;base64,iVBORw0KGgo=" alt=""><\/span>/)
  assert.match(html('acme-api'), /<span class="picon letters" style="background:#10b981">A<\/span>/)
  assert.doesNotMatch(html('acme-web'), /picon/)
})

test('G19: a colour or an icon that is not what Orca stores never reaches the page', () => {
  const { tree, extras } = acme()
  extras.projects['acme-api'] = { color: 'red;background:url(https://acme.example/x)', icon: 'https://acme.example/x.png' }
  const l = layoutCanvas(tree, {}, extras)
  const h = regionHtml(l.regions.find((r) => r.kind === 'project' && r.name === 'acme-api')!)
  assert.doesNotMatch(h, /https:|url\(/)
})

test('the card foot is the mockup\'s: branch, host, tokens when known, age', () => {
  const { tree, extras } = acme()
  const l = layoutCanvas(tree, {}, extras)
  const c = l.nodes.find((n) => n.card.id === 'c')!
  const h = cardHtml(c)
  assert.match(h, /<div class="nmeta">/)
  assert.match(h, /<span class="ws" title="wt-a">wt-a<\/span>/)
  assert.match(h, /<span class="host">this computer<\/span>/)
  assert.match(h, /<span class="tok">3\.4M<\/span>/)
})

test('a coordinator\'s own workers are drawn under it, not lost', () => {
  const { tree, extras } = acme()
  const l = layoutCanvas(tree, {}, extras)
  const n = Object.fromEntries(l.nodes.map((x) => [x.card.id, x]))
  assert.ok(n.k, 'worker of the coordinator drawn')
  assert.ok(n.k.y > n.c.y)
  assert.deepEqual(l.edges.map((e) => `${e.from}>${e.to}:${e.kind}`), ['c>k:link'])
})

test('without extras the Canvas still lays out (earlier callers)', () => {
  const { tree } = acme()
  const l = layoutCanvas(tree, {})
  assert.ok(l.nodes.length >= 4)
})
