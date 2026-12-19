import assert from 'node:assert/strict'
import { test } from 'node:test'
import { accountsHtml, cleanupHtml, directionHtml, frameView, groupRows, groupsHtml, movedBy, tokensHtml } from './dock-views'
import { DOCK_CSS } from './dock-styles'
import { layoutCanvas } from './model'
import { buildTree } from '../model'
import { agent, worktree } from '../../test-support/fixtures/acme'
import { t } from '../i18n'

const EVIL = '"><img src=x onerror=acme>'
const DAY = 86_400_000
const now = 1_800_000_000_000
const safe = (h: string) => { assert.ok(!h.includes('<img src=x'), h); assert.match(h, /&lt;img/) }
const row = (over: object) => ({ id: 'w', worktreeId: 'w', project: 'acme-portal', name: 'feat/acme-old', branch: 'feat/acme-old', shell: null, lastActive: now - 20 * DAY, outcome: null, outcomeFrom: null, merge: null, ahead: null, size: null, sizeMore: false, keep: null, detail: null, ...over })
const cost = (over: object) => ({ workspaces: [], tasks: [], price: null, money: {}, note: null, error: null, ...over })
const item = (id: string, kind: string, label: string, tokens: number) => ({ id, kind, label, project: 'acme-portal', tokens, sessions: 1, workers: 0, workspaces: [], agentId: null })

test('Direction: each plan\'s title, goal and items, or why there is none', () => {
  const h = directionHtml({ error: null, plans: [{ file: 'acme.md', title: 'Acme plan', goal: 'Ship the acme portal', items: ['login', 'search'], updatedAt: 1 }] } as never)
  assert.match(h, /<h3>Acme plan<\/h3><p>Ship the acme portal<\/p><ul><li>login<\/li><li>search<\/li><\/ul>/)
  assert.match(directionHtml({ plans: [], error: t('cg.direction.notSet') }), /No plan file set[\s\S]*settings/)
  assert.doesNotMatch(directionHtml({ plans: [], error: t('cg.direction.notFound') }), /settings/)
  assert.match(directionHtml(null), /Not read yet/)
  safe(directionHtml({ error: null, plans: [{ file: 'a', title: EVIL, goal: EVIL, items: [EVIL], updatedAt: 1 }] } as never))
})

test('Accounts: this computer, each account and window with what is used, and when it runs out and resets', () => {
  const at = Date.now()
  const list = [{ key: 'k', provider: 'claude', label: 'Claude 8a1b2c', active: true, plan: null, note: null, windows: [{ label: 'Week', used: 58, resetsAt: at + 2 * DAY }] }]
  const forecast = { hintMinutes: 15, at, rows: [{ key: 'k', provider: 'claude', label: 'Claude 8a1b2c', active: true, main: 0, windows: [{ label: 'Week', used: 58, resetsAt: at + 2 * DAY, ratePerHour: 3, learnMin: 0, exhaustAt: at + 5 * 3_600_000, beforeReset: true, hint: false }] }] }
  const h = accountsHtml({ list, forecast, error: null } as never, at)
  assert.match(h, /This computer/)
  assert.match(h, /aria-label="Claude"[\s\S]*<b>Claude 8a1b2c<\/b><span class="muted">active<\/span>/)
  assert.match(h, /width:58%[\s\S]*<b>58%<\/b><small>runs out in ~5 h, resets \d+\/\d+<\/small>/)
  assert.match(accountsHtml({ list: [], forecast: null, error: null }, at), /No accounts/)
  assert.match(accountsHtml({ list: [], forecast: null, error: 'acme failed' }, at), /acme failed/)
  safe(accountsHtml({ list: [{ ...list[0], label: EVIL, note: EVIL, windows: [{ label: EVIL, used: 1, resetsAt: null }] }], forecast: null, error: null } as never, at))
})

test('Tokens: today, then workspaces, pull requests and tasks apart, money only where there is a price', () => {
  const h = tokensHtml(cost({ workspaces: [item('ws:a', 'workspace', 'feat/acme', 2_400_000), item('pr:1', 'pr', 'PR #42', 900)], tasks: [item('t:1', 'task', 'Acme login', 1_000)], money: { 'ws:a': '7.20 USD' } }) as never, { total: 41_200_000, since: null })
  assert.match(h, /<span>Today<\/span><b>41\.2M<\/b>/)
  assert.match(h, /Workspaces<\/h3>[\s\S]*feat\/acme<\/span><b>2\.4M<\/b><small>7\.20 USD<\/small>[\s\S]*Pull requests<\/h3>[\s\S]*PR #42<\/span><b>900<\/b><\/div>[\s\S]*Tasks<\/h3>[\s\S]*Acme login/)
  assert.match(tokensHtml(cost({}) as never, { total: 5, since: now }), /Today, since \d\d:\d\d/)
  assert.doesNotMatch(tokensHtml(cost({}) as never, { total: 5, since: null }), /Tasks|Workspaces|Pull requests/)
  assert.match(tokensHtml(cost({}) as never, { total: null, since: null }), /No token data/)
  assert.match(tokensHtml(cost({ error: 'Session history is not available' }) as never, { total: null, since: null }), /Session history is not available/)
  safe(tokensHtml(cost({ workspaces: [item('a', 'workspace', EVIL, 1)], note: EVIL }) as never, { total: null, since: null }))
})

test('Cleanup: ready ones first, kept ones by reason, and nothing to press', () => {
  const h = cleanupHtml({ at: now, error: null, rows: [
    row({ merge: 'merged', size: 1_288_490_189, outcome: 'acme login done' }), row({ id: 'm', name: 'main', keep: 'main' }), row({ id: 'd1', name: 'feat/d1', keep: 'dirty', detail: '2' }), row({ id: 'd2', name: 'feat/d2', keep: 'dirty', detail: '1' }),
  ] } as never, now)
  assert.match(h, /Ready to remove \u00b7 1[\s\S]*<b>feat\/acme-old<\/b><small>acme-portal \u00b7 idle 20 days \u00b7 merged \u00b7 1\.2 GB<\/small><p>acme login done<\/p>/)
  assert.match(h, /<summary>Kept \u00b7 3<\/summary>[\s\S]*main branch \u00b7 1[\s\S]*uncommitted changes \u00b7 2[\s\S]*feat\/d1[\s\S]*feat\/d2/)
  assert.match(h, /Removes nothing/)
  assert.doesNotMatch(h, /<button|<input|<a /)
  assert.match(cleanupHtml(null, now), /Scanning/)
  assert.match(cleanupHtml({ rows: [], at: null, error: 'git not found' }, now), /git not found/)
  assert.match(cleanupHtml({ rows: [], at: now, error: null }, now), /Nothing to remove/)
  safe(cleanupHtml({ at: now, error: EVIL, rows: [row({ name: EVIL, project: EVIL, outcome: EVIL }), row({ name: EVIL, project: EVIL, keep: 'dirty' })] } as never, now))
})

const raw = (id: string, repo: string, over: object[] = [], bot?: string) => worktree({ worktreeId: id, repo, bot, branch: `feat/${id}`, displayName: `feat/${id}`, isMainWorktree: false, agents: over.map((o, i) => agent({ paneKey: `${id}${i}:l`, address: `term_${id}${i}`, ...o })) })
const LAYOUT = () => layoutCanvas(buildTree({ terminals: [], dispatches: [], runs: [], worktrees: [
  raw('d', 'acme-desk', [{}, {}], 'Acme Desk'), raw('s1', 'acme-shop', [{ state: 'waiting', displayName: 'AGENT 3' }, {}]), raw('s2', 'acme-shop', [{}]), raw('q', 'acme-quiet'),
] }), {}, { bots: [{ id: 'b2', name: 'Acme Night', agent: 'claude', paused: false, chats: 0, avatar: null }], projects: {}, tokens: {} })

test('Groups: Bots, each frame of the Canvas with its agents and who needs you, then the projects with no activity', () => {
  const rows = groupRows(LAYOUT())
  assert.deepEqual(rows.map((r) => [r.id, r.name, r.agents, r.needs]), [
    ['bots', 'Bots', 2, []], ['project-acme-shop', 'acme-shop', 3, ['AGENT 3']], ['project-acme-quiet', 'acme-quiet', 0, []],
  ])
  const h = groupsHtml(rows)
  assert.match(h, /data-goto="project-acme-shop"[\s\S]*<b>acme-shop<\/b><span class="muted">3 agents<\/span><small class="attn"><svg class="mk mk-needs"[\s\S]*?<\/svg>1 needs you: AGENT 3<\/small><small class="run"><svg class="mk mk-working"[\s\S]*?<\/svg>2 working<\/small><\/button>/)
  const off = h.slice(h.lastIndexOf('<button'))
  assert.match(off, /^<button class="dk-g" disabled>[\s\S]*<b>acme-quiet<\/b><span class="muted">No activity<\/span><\/button>$/, 'disabled for the keyboard and a screen reader too')
  assert.doesNotMatch(off, /data-goto|title=|agents/)
  assert.equal((h.match(/ disabled/g) ?? []).length, 1)
  assert.match(groupsHtml([]), /Nothing on the Canvas/)
  safe(groupsHtml([{ id: EVIL, name: EVIL, agents: 1, working: 0, waits: 0, needs: [EVIL], icon: null }]))
})

test('Groups: an idle project keeps its icon, and every name starts at one place', () => {
  const png = 'data:image/png;base64,AAAA'
  const l = layoutCanvas(buildTree({ terminals: [], dispatches: [], runs: [], worktrees: [raw('d', 'acme-desk', [{}], 'Acme Desk'), raw('s', 'acme-shop', [{}]), raw('q', 'acme-quiet'), raw('b', 'acme-bare')] }), {}, { bots: [], projects: { 'acme-quiet': { color: '#10b981', icon: png } }, tokens: {} })
  const h = groupsHtml(groupRows(l))
  assert.match(h, /disabled><span class="picon"><img src="data:image\/png;base64,AAAA" alt=""><\/span><b>acme-quiet</)
  assert.match(h, /data-goto="bots"[^>]*><span class="picon"><svg[\s\S]*?<\/svg><\/span><b>Bots</, 'Bots has one too')
  assert.match(DOCK_CSS, /\.dock \.dk-g \{[^}]*grid-template-columns: 30px 1fr auto/, 'the icon\'s column stays with no icon in it')
  assert.match(DOCK_CSS, /\.dk-g:disabled \{[^}]*cursor: default/)
  assert.doesNotMatch(DOCK_CSS, /\.dk-g:hover/, 'only a row one can click lights up')
})

test('Groups counts the cards a frame draws, also in a coordinator\'s wide worker row', () => {
  const kids = [0, 1, 2, 3].map((i) => agent({ paneKey: `k${i}:l`, address: `term_k${i}`, parentPaneKey: 'c0:l', displayName: `WORKER ${i}`, state: i === 3 ? 'waiting' : 'working' }))
  const coord = agent({ paneKey: 'c0:l', address: 'term_c0', displayName: 'COORD' })
  const tree = buildTree({ terminals: [], dispatches: [], runs: [], worktrees: [worktree({ worktreeId: 'c', repo: 'acme-shop', agents: [coord, ...kids] }), raw('z', 'acme-zed', [{}])] })
  for (const a of Object.values(tree.agents)) {
    if (a.handle === 'term_c0') a.role = 'coordinator'
    else if (a.handle?.startsWith('term_k')) { a.role = 'child'; a.parentId = 'c0:l' }
  }
  const l = layoutCanvas(tree, {})
  const frame = l.regions.find((r) => r.id === 'project-acme-shop')!
  for (const n of l.nodes.filter((x) => x.frame === frame.id)) assert.ok(n.x >= frame.x && n.x + n.w <= frame.x + frame.w, 'the frame is as wide as its worker row')
  assert.deepEqual(groupRows(l).map((r) => [r.name, r.agents, r.needs]), [['acme-shop', 5, ['WORKER 3']], ['acme-zed', 1, []]])
})

test('what the person looks at is the nearest thing in both drawings, the smallest one on a tie', () => {
  const r = (id: string, x: number, y: number, w: number, h: number) => ({ id, kind: 'wt' as const, x, y, w, h })
  const before = [r('far', 0, 0, 100, 100), r('frame', 500, 0, 400, 400), r('tile', 520, 60, 100, 100)]
  const after = [r('far', 1, 2, 100, 100), r('frame', 700, 30, 400, 400), r('tile', 725, 95, 100, 100)]
  assert.deepEqual(movedBy(before, after, { x: 550, y: 80 }), { x: 205, y: 35 }, 'inside both: the tile')
  assert.deepEqual(movedBy(before, after, { x: 890, y: 390 }), { x: 200, y: 30 }, 'inside the frame only')
  assert.deepEqual(movedBy(before, after, { x: 120, y: 50 }), { x: 1, y: 2 }, 'in none: the nearest')
  assert.deepEqual(movedBy(before, [after[0]], { x: 550, y: 80 }), { x: 1, y: 2 }, 'only what is still there')
  assert.equal(movedBy(before, [r('new', 0, 0, 9, 9)], { x: 0, y: 0 }), null)
})

test('a frame is brought between the dock and the drawer, whole and never enlarged', () => {
  const r = { x: 2000, y: 500, w: 1000, h: 600 }
  const v = frameView(r, { w: 1600, h: 900 }, 380, 440)
  assert.ok(v.z > 0.15 && v.z <= 1)
  const left = r.x * v.z + v.tx, right = (r.x + r.w) * v.z + v.tx
  assert.ok(left >= 380 && right <= 1600 - 440, `${left} ${right}`)
  assert.equal(Math.round(r.y * v.z + v.ty), 32)
  assert.ok((r.y + r.h) * v.z + v.ty <= 900)
  assert.equal(frameView({ x: 0, y: 0, w: 100, h: 100 }, { w: 1600, h: 900 }, 0, 0).z, 1)
  const n = frameView(r, { w: 800, h: 900 }, 360, 440)
  assert.equal(Math.round(r.x * n.z + n.tx + (r.w * n.z) / 2), 400, 'no room left: the whole stage')
})
