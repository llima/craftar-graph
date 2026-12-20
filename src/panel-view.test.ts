import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { GRAPH_PATH, listHtml, shellHtml, type Choice, type PanelSnapshot } from './panel-view'
import { PANEL_CSS } from './panel-styles'
import { FEED_CSS, ICON_CSS, TABS_CSS } from './canvas/feed-styles'
import { CSS } from './canvas/styles'
import { feedHtml } from './canvas/views'
import { buildTree } from './model'
import { buildDigest, newTodayMemory, todayEntries } from './today'
import { feedCards, plainLine } from './views'
import { canOpenSession } from './view'
import type { RawWorktree, Tree } from './types'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

const now = 1_800_000_000_000
const build = (worktrees: RawWorktree[]): Tree => buildTree({ worktrees, terminals: worktrees.flatMap((w) => (w.agents ?? []).map((a) => terminal(String(a.address), String(a.paneKey).split(':')[0], 'l'))), dispatches: [], runs: [] })
const ag = (id: string, over: object = {}) => agent({ paneKey: `${id}:l`, address: `term_${id}`, conversationName: `acme ${id}`, stateStartedAt: now - 9 * 60_000, ...over })
const snap = (tree: Tree, over: object = {}): PanelSnapshot => ({ tree, at: 1, error: null, today: { digest: buildDigest({ tree, tokensToday: null, accounts: [], since: now }), entries: todayEntries({ tree, mem: newTodayMemory(1), accounts: [], now }) }, ...over })
const feed: Choice = { tab: 'feed', selected: null, open: {} }
const tasks: Choice = { ...feed, tab: 'tasks' }
const text = (html: string) => html.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|').replace(/^\||\|$/g, '')
const rows = (tree: Tree, choice = tasks) => [...listHtml(snap(tree), choice, now).matchAll(/<button class="entry".*?<\/button>/gs)].map((m) => text(m[0]))
const groups = (tree: Tree, choice = tasks) => [...listHtml(snap(tree), choice, now).matchAll(/<button class="sec".*?<\/button>/gs)].map((m) => `${text(m[0]).replace('|', ' ').trim()}${m[0].includes('aria-expanded="true"') ? '' : ' closed'}`.replace(/\s+/g, ' '))

test('the header has the name and two named buttons, Open Canvas with the icon of the side bar, and Feed is the first tab', () => {
  const html = shellHtml(), header = html.slice(0, html.indexOf('</header>'))
  const manifest = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'orca-plugin.json'), 'utf8'))
  assert.deepEqual(manifest.contributes.panels[0].icon, { path: GRAPH_PATH })
  assert.match(header, /<svg class="logo".*<h1 title="Craftar Graph">Craftar Graph<\/h1>/s)
  for (const name of ['Open Canvas', 'Read again']) assert.ok(header.includes(`title="${name}" aria-label="${name}"`), name)
  assert.ok(header.slice(header.indexOf('id="openCanvas"')).includes(GRAPH_PATH))
  assert.deepEqual([...html.matchAll(/data-tab="(\w+)"/g)].map((m) => m[1]), ['feed', 'tasks', 'worktrees'])
})

test('Feed is the Canvas\'s own markup, with the panel\'s cards that open a terminal, and both sheets hold the same styles for it', () => {
  const t = build([worktree({ agents: [ag('t1', { state: 'waiting', lastAssistantMessage: 'Which colour?' }), ag('t2')] })]), s = snap(t)
  assert.equal(listHtml(s, feed, now), feedHtml(feedCards(t), s.today!.digest, s.today!.entries, t, (id) => canOpenSession(id, t)))
  for (const piece of [FEED_CSS, ICON_CSS, TABS_CSS]) for (const sheet of [CSS, PANEL_CSS]) assert.ok(sheet.includes(piece))
})

test('the open question is a waiting card\'s title, before the agent\'s last message', () => {
  const t = build([worktree({ agents: [ag('t1', { state: 'waiting', lastAssistantMessage: 'I looked at acme.' })] })])
  assert.equal(feedCards(t)[0].title, 'I looked at acme.')
  t.agents['t1:l'].asks = 'Which colour should the acme door have? (Red \u00b7 Green)'
  assert.equal(feedCards(t)[0].title, 'Which colour should the acme door have? (Red \u00b7 Green)')
})

test('Tasks: groups with their count, who waits for you first, none empty, and Finished closed until it is opened', () => {
  const t = build([worktree({ agents: [ag('t1', { state: 'done' }), ag('t2'), ag('t3', { workingMode: 'monitoring' }), ag('t4', { state: 'waiting' }), ag('t5', { state: 'done' })] })])
  assert.deepEqual(groups(t), ['Waiting for you 1', 'Working 1', 'Waits for workers 1', 'Finished 2 closed'])
  assert.equal(rows(t).length, 3)
  const other: Choice = { ...tasks, open: { done: true, working: false } }
  assert.deepEqual(groups(t, other), ['Waiting for you 1', 'Working 1 closed', 'Waits for workers 1', 'Finished 2'])
  assert.equal(rows(t, other).length, 4)
  assert.deepEqual(groups(build([worktree({ agents: [ag('t2')] })])), ['Working 1'])
})

test('a row: age, name and task, with no team\'s marks; the tool when there is no other task; progress first; two of one name kept apart', () => {
  const t = build([worktree({ agents: [
    ag('t1', { conversationName: '[AGENTE 7] acme cart', prompt: '\u{1F7E6} [COORDENADOR] [AGENTE 7] Build the cart of acme' }),
    ag('t2', { taskTitle: 'acme refunds', toolName: 'Bash', toolInput: 'npm test' }),
    ag('t3', { taskTitle: 'acme twin', orcaSessionId: 's1', lastAssistantMessage: 'progress 40%' }), ag('t4', { taskTitle: 'acme twin', orcaSessionId: 's1' }),
  ] })])
  const got = rows(t)
  assert.equal(got[0], '9 min|acme cart|Build the cart of acme')
  assert.equal(got[1], '9 min|acme refunds|Bash: npm test')
  assert.match(got[2], /^9 min\|acme twin\|40%/)
  assert.equal(new Set([...listHtml(snap(t), tasks, now).matchAll(/data-agent="([^"]*)"/g)].map((m) => m[1])).size, 4)
})

test('plainLine takes out only the marks of a team', () => {
  assert.equal(plainLine('\u{1F7E9} [USER, as said]: yes,\n  go'), 'yes, go')
  assert.equal(plainLine('[AGENT 12] fix the cart'), 'fix the cart')
  for (const same of ['[acme] fix the cart', '[BUG] cart', 'fix [AGENT 1] cart', '3 carts', '\u{1F7E6} carts', '[AGENT 12]', '']) assert.equal(plainLine(same), same)
})

test('the project is named only when the list holds more than one', () => {
  const one = worktree({ agents: [ag('t1', { prompt: 'Build the cart' })] })
  assert.deepEqual(rows(build([one])), ['9 min|acme t1|Build the cart'])
  const two = worktree({ worktreeId: 'w2', repo: 'acme-shop', path: '/home/acme/shop', agents: [ag('t2', { prompt: 'Build the door' })] })
  assert.deepEqual(rows(build([one, two])).sort(), ['9 min|acme t1|acme-portal \u00b7 Build the cart', '9 min|acme t2|acme-shop \u00b7 Build the door'])
})

test('the chosen row alone has its details, and Open session only with a terminal', () => {
  const t = build([worktree({ agents: [ag('t1', { prompt: 'Build the cart' }), ag('t2')] })])
  t.agents['t2:l'].handle = 'orca_session_id:acme'
  assert.ok(!listHtml(snap(t), tasks, now).includes('class="more"'))
  const first = listHtml(snap(t), { ...tasks, selected: 't1:l' }, now)
  assert.equal(first.match(/aria-pressed="true"/g)!.length, 1)
  assert.match(first, /data-agent="t1:l" aria-pressed="true".*<\/button><div class="more"><dl>.*<dt>Link<\/dt>.*data-open="t1:l">Open session<\/button><\/div><button class="entry"/s)
  const chat = listHtml(snap(t), { ...tasks, selected: 't2:l' }, now)
  assert.ok(chat.includes('class="more"') && !chat.includes('data-open'), 'a chat has no terminal')
})

test('an agent held at a permission request says for how long: in its row of Tasks and in the Feed\'s Today', () => {
  const t = build([worktree({ agents: [ag('t1', { state: 'waiting', prompt: 'Fix the cart' })] })])
  t.agents['t1:l'].stuck = { kind: 'permission', minutes: 25 }
  assert.deepEqual(rows(t), ['9 min|acme t1|waiting on a permission request for 25 min \u00b7 Fix the cart'])
  assert.match(text(listHtml(snap(t), feed, now)), /waiting on a permission request for 25 min/)
})

test('no value becomes markup, in either tab nor in the details', () => {
  const evil = '"><img src=x onerror=alert(1)>\'&'
  const t = build([worktree({ repo: `acme${evil}`, branch: `feat/${evil}`, displayName: evil, isMainWorktree: false, agents: [
    ag('t1', { state: 'waiting', conversationName: evil, prompt: evil, lastAssistantMessage: evil, toolName: evil, toolInput: evil }),
    ag('t2', { conversationName: evil, prompt: `x ${evil}`, agentType: evil }),
  ] })])
  t.agents['t1:l'].asks = evil
  const id = `t2${evil}`
  t.agents[id] = { ...t.agents['t2:l'], id }
  for (const choice of [feed, { ...tasks, selected: 't1:l' }, { ...tasks, selected: id }]) {
    const html = listHtml(snap(t), choice, now)
    assert.ok(html.includes('&lt;img'), choice.tab)
    assert.doesNotMatch(html, /<img[^>]*(onerror|src=x)/, choice.tab)
  }
})

test('with no agent the list says so, and with an error it leaves that to the line above', () => {
  const none = snap({ projects: [], agents: {} } as unknown as Tree)
  for (const choice of [feed, tasks]) {
    assert.equal(text(listHtml(none, choice, now)), 'No agents running in Orca')
    assert.equal(listHtml({ ...none, error: 'Orca CLI not found' }, choice, now), '')
  }
})
