import assert from 'node:assert/strict'
import { test } from 'node:test'
import { withFrame, type El } from '../test-support/frame-dom'
import { worktreesHtml, type Choice } from './panel-view'
import type { WorktreesView, WtRow } from './worktrees-types'

const NOW = Date.UTC(2026, 0, 20, 12)
const row = (over: Partial<WtRow>): WtRow => ({ id: '/home/acme/x', group: 'idle', repo: 'acme-shop', branch: 'feat/x', path: '~/x', fullPath: '/home/acme/x', inOrca: true, reason: 'Clean', since: NOW - 3_600_000, facts: [{ label: 'Path', value: '~/x' }], ...over })
const view = (rows: WtRow[], over: Partial<WorktreesView> = {}): WorktreesView => ({ at: NOW, rows, more: 0, problems: [], ...over })
const choice: Choice = { tab: 'worktrees', selected: null, open: {} }
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

test('the Worktrees tab: its groups in order with counts, the stale note under Ready to remove, and the not in Orca mark', () => {
  const h = worktreesHtml({ view: view([row({ id: 'a', group: 'risk', reason: '2 files not committed, idle 3 days' }), row({ id: 'b', group: 'ready', inOrca: false }), row({ id: 'c', group: 'idle' })]), reading: false, error: null }, choice, NOW)
  assert.deepEqual([...h.matchAll(/data-wgroup="(\w+)"/g)].map((m) => m[1]), ['risk', 'ready', 'idle'])
  assert.match(text(h), /Work at risk 1 .*2 files not committed, idle 3 days/)
  assert.match(text(h), /Ready to remove 1 As of the last fetch/)
  assert.equal((h.match(/not in Orca/g) ?? []).length, 1)
  assert.ok(!h.includes('class="more"'), 'no row is open until pressed')
  const open = worktreesHtml({ view: view([row({ id: 'a', facts: [{ label: 'Upstream', value: 'origin/feat/x' }] })]), reading: false, error: null }, { ...choice, worktree: 'a' }, NOW)
  assert.match(text(open), /Upstream origin\/feat\/x/)
  assert.ok(!/<button[^>]*data-(remove|open)/.test(open), 'a row has no button that acts')
})

test('every value is text: a branch, a path or a reason with markup in it', () => {
  const h = worktreesHtml({ view: view([row({ branch: '<img src=x onerror=1>', path: '"><b>', reason: '<script>', repo: '&', facts: [{ label: '<i>', value: '<u>' }] })], { problems: ['<b>acme</b>: git could not list its worktrees'] }), reading: false, error: null }, { ...choice, worktree: '/home/acme/x' }, NOW)
  assert.doesNotMatch(h, /<img|<script|<b>|<i>|<u>/)
})

test('reading, nothing found, and the rest counted', () => {
  assert.match(worktreesHtml({ view: null, reading: true, error: null }, choice, NOW), /Reading git/)
  assert.match(worktreesHtml({ view: view([]), reading: false, error: null }, choice, NOW), /No worktree found/)
  assert.match(worktreesHtml({ view: view([row({})], { more: 30 }), reading: false, error: null }, choice, NOW), /And 30 more worktrees, not read/)
})

const settle = () => new Promise((r) => setImmediate(r))
const clickOn = (dataset: Record<string, string>) => ({ target: { closest: () => ({ dataset }) } })

test('the panel reads the worktrees when the tab opens and on Read again there, and nothing else asks for them', async () => {
  const asked: string[] = []
  let answer: unknown = view([row({ id: 'a', branch: 'feat/cart' })])
  const request = async (name: string) => {
    asked.push(name)
    if (name === 'graph.worktrees') return JSON.parse(JSON.stringify(answer))
    return { tree: { projects: [], agents: {} }, at: 1, error: null, today: null }
  }
  await withFrame(request, async ({ byId }) => {
    await import('./panel')
    await settle()
    const doc = (globalThis as unknown as { document: { querySelectorAll(s: string): El[] } }).document
    const tabs = doc.querySelectorAll('[data-tab]')
    assert.deepEqual(tabs.map((b) => b.dataset.tab), ['feed', 'tasks', 'worktrees'])
    byId('readAgain').onclick!()
    await settle()
    assert.ok(!asked.includes('graph.worktrees'), 'the Feed never reads git')
    asked.length = 0
    tabs[2].onclick!()
    await settle()
    assert.deepEqual(asked, ['graph.worktrees'])
    const list = byId('list')
    assert.match(list.innerHTML, /feat\/cart/)
    list.on.click(clickOn({ wt: 'a' }))
    assert.match(list.innerHTML, /class="more"/)
    assert.deepEqual(asked, ['graph.worktrees'], 'a press reads nothing')
    list.on.click(clickOn({ wgroup: 'idle' }))
    assert.doesNotMatch(list.innerHTML, /feat\/cart/)
    list.on.click(clickOn({ wgroup: 'idle' }))
    answer = { error: 'git could not be read.' }
    byId('readAgain').onclick!()
    await settle()
    assert.deepEqual(asked, ['graph.worktrees', 'graph.worktrees'])
    assert.equal(byId('fault').textContent, 'git could not be read.')
    assert.match(list.innerHTML, /feat\/cart/, 'a failed read keeps the last answer')
    tabs[0].onclick!()
    assert.equal(byId('fault').hidden, true, 'the tab error stays in its tab')
  })
})

test('sizes: each heading says sizing until the sizes come, then its count and sum; a row\'s details say its size', () => {
  const v = view([row({ id: 'a', group: 'idle' }), row({ id: 'b', group: 'idle' }), row({ id: 'c', group: 'ready' })], { read: 3 })
  const before = worktreesHtml({ view: v, reading: false, error: null, sizes: null }, { ...choice, worktree: 'a' }, NOW)
  assert.match(text(before), /Idle 2 · sizing/)
  assert.match(text(before), /Size sizing/)
  const sizes = { a: { bytes: 1024 ** 3, cut: false, nodeModules: true, skipped: false }, b: { bytes: 0.2 * 1024 ** 3, cut: false, nodeModules: false, skipped: true }, c: { bytes: 2048, cut: true, nodeModules: false, skipped: false } }
  const after = worktreesHtml({ view: v, reading: false, error: null, sizes }, { ...choice, worktree: 'a' }, NOW)
  assert.match(text(after), /Idle 2 · 1\.2 GB/)
  assert.match(text(after), /Ready to remove 1 · at least 2\.0 KB/)
  assert.match(text(after), /Size 1\.0 GB, node_modules included/)
  const b = worktreesHtml({ view: v, reading: false, error: null, sizes }, { ...choice, worktree: 'b' }, NOW)
  assert.match(text(b), /Size 204\.8 MB, without the worktrees inside it/)
  const c = worktreesHtml({ view: v, reading: false, error: null, sizes }, { ...choice, worktree: 'c' }, NOW)
  assert.match(text(c), /Size at least 2\.0 KB \(stopped at a limit\)/)
  const old = worktreesHtml({ view: view([row({ id: 'a' })]), reading: false, error: null }, choice, NOW)
  assert.doesNotMatch(old, /sizing/, 'no size line for a read that offers none')
})

test('review: a worktree whose folder is gone says so in its size', () => {
  const v = view([row({ id: 'a' })], { read: 1 })
  const h = worktreesHtml({ view: v, reading: false, error: null, sizes: { a: { bytes: 0, cut: false, nodeModules: false, skipped: false, gone: true } } }, { ...choice, worktree: 'a' }, NOW)
  assert.match(text(h), /Size 0 B, the folder is gone/)
})
