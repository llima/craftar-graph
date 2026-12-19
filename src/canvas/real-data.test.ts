import assert from 'node:assert/strict'
import { test } from 'node:test'
import { promptLine, toMessages, type LogLine } from '../canvas-console'
import type { CanvasExtras } from '../canvas-types'
import { buildTree } from '../model'
import { t } from '../i18n'
import { matchSessions } from '../tokens'
import type { RawAgent, RawWorktree } from '../types'
import { DOCK_CSS } from './dock-styles'
import { groupRows, groupsHtml } from './dock-views'
import { layoutCanvas } from './model'
import { cardHtml, kpisHtml, mstripHtml, regionHtml } from './render'
import { feedCards, feedHtml, taskRows, tasksHtml } from './views'

// What a real Orca gives and the short acme names of the other tests hid: a long project name, a branch as a full ref,
// one of a thing, a prompt that starts with a wrapper tag, more console than a card holds.
const PROJECT = 'acme-storefront-design-system'
const agent = (over: RawAgent = {}): RawAgent => ({ paneKey: 'p1', address: 'term_1', agentType: 'claude', state: 'working', conversationName: 'acme checkout', updatedAt: 5, ...over })
const wt = (agents: RawAgent[], over: RawWorktree = {}): RawWorktree => ({ worktreeId: 'w1', repo: PROJECT, displayName: 'main', branch: 'refs/heads/main', isMainWorktree: true, path: '/srv/acme', agents, ...over })
const treeOf = (...worktrees: RawWorktree[]) => buildTree({ worktrees, terminals: [], dispatches: [], runs: [] })
const extras = (chats: number): CanvasExtras => ({ bots: [{ id: 'b1', name: 'Acme Desk', agent: 'claude', paused: false, chats, avatar: null }], projects: {}, tokens: {} })

test('a frame says its whole name and counts in a title, and its header stays inside the frame', () => {
  const l = layoutCanvas(treeOf(wt([agent()])), {})
  const html = regionHtml(l.regions.find((r) => r.kind === 'project')!)
  assert.match(html, new RegExp(`<div class="rhead" title="${PROJECT} \u00b7 1 worktree \u00b7 1 agent">`))
  // The counts go below a long name, and a name longer than the frame ends in an ellipsis: measured in a browser.
  assert.match(DOCK_CSS, /\.region\.project \.rhead \{[^}]*flex-wrap: wrap/)
  assert.match(DOCK_CSS, /\.region\.project \.rname \{[^}]*text-overflow: ellipsis/)
  assert.match(DOCK_CSS, /\.region\.project \.rmeta \{[^}]*text-overflow: ellipsis/)
  const bad = regionHtml({ id: 'x', kind: 'project', x: 0, y: 0, w: 1, h: 1, name: '"><img src=x>', meta: '0 worktrees' })
  assert.doesNotMatch(bad, /<img/)
})

test('a run\'s name gives way to the branch, and is whole in a title', () => {
  const html = regionHtml({ id: 'w', kind: 'wt', x: 0, y: 0, w: 1, h: 1, branch: 'feat/returns', run: '2026-12-01-acme-returns-flow' })
  assert.match(html, /<span class="runtag" title="2026-12-01-acme-returns-flow">2026-12-01-acme-returns-flow<\/span>/)
  assert.match(html, /<b class="wtb" title="feat\/returns \u00b7 2026-12-01-acme-returns-flow">feat\/returns<\/b>/)
  // The order in which a narrow header gives way: the run, the host, then the branch (measured in a browser).
  assert.match(DOCK_CSS, /\.wthead \.runtag \{ flex: 0 1000000000 auto; min-width: 0;/)
  assert.match(DOCK_CSS, /\.wthead \.hostchip \{ flex: 0 100000 auto; min-width: 0;/)
  assert.match(DOCK_CSS, /\.wthead \.wtb \{ min-width: 0;/)
})

test('a branch shows its short name wherever the tree is drawn', () => {
  const tree = treeOf(wt([agent({ state: 'waiting' })]), wt([], { worktreeId: 'w2', displayName: 'returns', branch: 'refs/heads/feat/returns', isMainWorktree: false }))
  assert.deepEqual(tree.projects[0].worktrees.map((w) => w.branch), ['main', 'feat/returns'])
  const l = layoutCanvas(tree, {})
  const shown = [...l.regions.map(regionHtml), ...l.nodes.map(cardHtml), feedHtml(feedCards(tree), null, [], tree), tasksHtml(taskRows(tree), 10)].join('\n')
  assert.match(shown, /<b class="wtb"[^>]*>main<\/b>/)
  assert.match(shown, /<b>feat\/returns<\/b><i>no agent<\/i>/)
  assert.match(shown, /<span class="ws"[^>]*>main<\/span>/)
  assert.match(shown, new RegExp(`<span class="c-where" title="${PROJECT} \u00b7 main">`))
  assert.match(DOCK_CSS, /\.c-top \.c-where \{ flex-shrink: 1000;[^}]*text-overflow: ellipsis/)
  assert.doesNotMatch(shown, /refs\/heads/)
})

test('a session named as its branch takes the workspace\'s name, as with a short branch', () => {
  const tree = treeOf(wt([agent({ conversationName: 'feat/returns' })], { displayName: 'Returns', branch: 'refs/heads/feat/returns' }))
  assert.equal(tree.agents.p1.title, 'Returns')
})

test('one of a thing is singular, on the Canvas and in the panel', () => {
  const numbers = (n: number) => ({ working: 0, waiting: 0, tokensToday: n, busiest: null, totalTokens: n, cost: null })
  assert.match(kpisHtml(numbers(1)), /<span>token today</)
  assert.match(mstripHtml(numbers(1)), /<span>total token</)
  assert.match(mstripHtml(numbers(2)), /<span>total tokens</)
  const meta = (...w: RawWorktree[]) => layoutCanvas(treeOf(...w), {}).regions.find((r) => r.kind === 'project')!.meta
  assert.equal(meta(wt([agent()])), '1 worktree \u00b7 1 agent')
  assert.equal(meta(wt([])), '1 worktree \u00b7 0 agents')
  const waits = agent({ paneKey: 'p2', state: 'waiting' })
  assert.equal(meta(wt([agent(), waits])), '1 worktree \u00b7 2 agents \u00b7 1 needs you')
  assert.equal(meta(wt([agent({ state: 'waiting' }), waits]), wt([], { worktreeId: 'w2' })), '2 worktrees \u00b7 2 agents \u00b7 2 need you')
  const one = layoutCanvas(treeOf(wt([waits])), {}).regions.find((r) => r.kind === 'project')!
  assert.match(regionHtml(one), /<span class="attn">1 needs you<\/span>/)
  assert.match(groupsHtml(groupRows(layoutCanvas(treeOf(wt([agent()])), {}))), />1 agent</)
  const chats = (n: number) => layoutCanvas(treeOf(), {}, extras(n)).nodes[0].foot!.left
  assert.deepEqual([chats(0), chats(1), chats(2)], ['0 chats', '1 chat', '2 chats'])
  assert.deepEqual([1, 2].map((n) => t('cg.link.coordinates', { n })), ['coordinates 1 agent', 'coordinates 2 agents'])
  assert.deepEqual([1, 2].map((n) => t('cg.worker.refreshed', { n })), ['refreshed (1 agent)', 'refreshed (2 agents)'])
  assert.deepEqual([1, 2].map((d) => t('cg.cleanup.idleDays', { d })), ['idle 1 day', 'idle 2 days'])
  assert.deepEqual([1, 2].map((n) => t('cg.cleanup.detail.days', { n })), ['1 day', '2 days'])
  assert.deepEqual([1, 2].map((d) => t('cg.account.runsOutDays', { d })), ['runs out in 1 day', 'runs out in 2 days'])
  assert.deepEqual(['1', '41.2M'].map((n) => t('cg.cost.tokensFormat', { n })), ['1 token', '41.2M tokens'])
})

test('a wrapper tag around pasted text is dropped and the text inside stays', () => {
  const what = (prompt: string) => treeOf(wt([agent({ prompt })])).agents.p1.description
  assert.equal(what('<pasted_content id="1a2b"> acme refund log </pasted_content>'), 'acme refund log')
  assert.equal(what('<pasted_content id="1a2b">\nacme refund log\n</pasted_content id="1a2b">\nfix it'), 'acme refund log')
  assert.equal(what('Look at this: <pasted_content id="1a2b">acme log'), 'Look at this: acme log')
  assert.equal(what('<pasted_content id="1a'), null, 'cut by Orca inside the tag')
  assert.equal(what('<system-reminder>acme note</system-reminder>'), 'acme note')
  // A background task's note: its summary is the text, the ids around it are not.
  const note = '<task-notification>\n<task-id>ab12</task-id>\n<status>completed</status>\n<summary>acme tests done</summary>\n</task-notification>'
  assert.equal(what(note), 'acme tests done')
  assert.equal(promptLine(note), 'acme tests done')
  const result = note.replace('</summary>', '</summary>\n<result>12 of 12\nacme</result>')
  assert.equal(what(result), 'acme tests done')
  assert.equal(toMessages([{ kind: 'message', role: 'user', text: result }])[0].text, 'acme tests done\n12 of 12\nacme')
  assert.equal(what('<task-notification> <task-id>ab12</task-id> <output-file>/tmp/acme/ab12'), null, 'cut before its summary')
  assert.equal(what('<pasted_content id='), null)
  // The drawer shows what the person wrote, its lines kept; an agent's own text stays as it is.
  assert.deepEqual(toMessages([
    { kind: 'message', role: 'user', text: '<pasted_content id="1a">\nacme log\nline two\n</pasted_content>' },
    { kind: 'message', role: 'assistant', text: 'The <pasted_content> tag' },
  ]).map((m) => m.text), ['acme log\nline two', 'The <pasted_content> tag'])
  // Text that only looks like a tag is the person's own.
  assert.equal(what('why does <pasted_content show up in the acme cards?'), 'why does <pasted_content show up in the acme cards?')
  for (const own of ['why does <pasted_content show up when x > 3?', 'the <system-reminder handling breaks on a -> b']) assert.equal(what(own), own)
  assert.equal(what('Fix how <task-notification> is drawn: use its <summary> as the text'), 'Fix how is drawn: use its <summary> as the text')
  assert.equal(what('Fix the <system-reminder handling'), 'Fix the <system-reminder handling')
  assert.equal(what('Fix <acme-button> and Map<string, number>'), 'Fix <acme-button> and Map<string, number>')
  assert.equal(treeOf(wt([agent({ conversationName: '<pasted_content id="1a2b"> acme refund' })])).agents.p1.title, 'acme refund')
  assert.equal(promptLine('<pasted_content id="1a2b">\nacme refund log'), 'acme refund log')
  // A secret inside is masked as before, and what is shown is still escaped.
  assert.doesNotMatch(what('<pasted_content id="1a2b">password=acme-hunter2')!, /hunter2/)
  const l = layoutCanvas(treeOf(wt([agent({ prompt: '<pasted_content id="1"><img src=x onerror=acme>' })])), {})
  assert.doesNotMatch(cardHtml(l.nodes[0]), /<img src=x/)
})

test('an agent whose name lost its tag still finds its session, so its tokens stay', () => {
  const name = '<pasted_content id="1a2b"> acme refund log'
  const tree = treeOf(wt([agent({ conversationName: name }), agent({ paneKey: 'p2', conversationName: 'acme other' })]))
  const session = (sessionId: string, title: string) => ({ sessionId, agent: 'claude', title, workspaceId: 'w1', createdAt: 1, updatedAt: 5, totalTokens: 7, running: true })
  const found = matchSessions(Object.values(tree.agents), [session('s1', name), session('s2', 'acme third')])
  assert.deepEqual([...found].map(([id, s]) => [id, s.sessionId]), [['p1', 's1'], ['p2', 's2']])
})

test('a card\'s console keeps whole lines, the newest at the bottom', () => {
  const log: LogLine[] = [{ k: 'say', t: 'older' }, { k: 'tool', t: 'Bash', d: 'newest' }]
  const l = layoutCanvas(treeOf(wt([agent()])), { p1: log })
  const html = cardHtml(l.nodes[0])
  // Drawn from the bottom up: a line that does not fit whole wraps out of sight (measured in a browser).
  assert.match(html, /<div class="nlines">[\s\S]*newest[\s\S]*older[\s\S]*<\/div>/)
  assert.match(DOCK_CSS, /\.nlines \{[^}]*flex-direction: column-reverse; flex-wrap: wrap/)
  assert.match(DOCK_CSS, /\.nlog \{ container-type: size; \}/)
  assert.match(DOCK_CSS, /@container \(height < 2lh\) \{[^}]*-webkit-line-clamp: 1/)
  assert.match(DOCK_CSS, /\.nlines::before \{[^}]*height: 0/)
})
