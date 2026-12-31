import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as main from './worker'
import { merge, readRecord, recordOf, windowStart, TODAY_KEY } from './today-store'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
let state = 'working'
const SECRET = 'ops@acme.example'
const PROMPT = 'Fix the acme coupon rules, the full conversation text'
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: `Build acme ${SECRET}`, prompt: PROMPT, lastAssistantMessage: PROMPT, state, stateStartedAt: Date.now() })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  return {}
})
type Today = { today: { digest: { since: number }; entries: { kind: string; agentId: string | null; title: string }[] } }
const settings = { craftarRuns: false, refreshSeconds: 20 }

test('Today survives a restart: a finish seen before it is still listed after, and the digest keeps its start', async () => {
  state = 'working'
  const host = mockHost({ settings })
  const w = await mountWorker(main, { host })
  await w.request('graph.snapshot', { fresh: true })
  state = 'done'
  const before = (await w.request('graph.snapshot', { fresh: true })) as Today
  assert.ok(before.today.entries.some((e) => e.kind === 'done' && e.agentId === 'tA:l'))
  await w.deactivate()
  const stored = host.data().storage
  assert.deepEqual(Object.keys(stored), [TODAY_KEY], 'one key, nothing else')

  const again = await mountWorker(main, { host: mockHost({ settings, storage: stored as never }) })
  const after = (await again.request('graph.snapshot', { fresh: true })) as Today
  assert.ok(after.today.entries.some((e) => e.kind === 'done' && e.agentId === 'tA:l'), 'the finish is still listed')
  assert.equal(after.today.entries.filter((e) => e.kind === 'done' && e.agentId === 'tA:l').length, 1, 'once')
  assert.equal(after.today.digest.since, before.today.digest.since, 'since does not reset')
  await again.deactivate()
})

test('what is stored: an entry line as shown, masked, never a conversation text', async () => {
  state = 'working'
  const host = mockHost({ settings })
  const w = await mountWorker(main, { host })
  await w.request('graph.snapshot', { fresh: true })
  state = 'done'
  await w.request('graph.snapshot', { fresh: true })
  await w.deactivate()
  const text = JSON.stringify(host.data().storage)
  assert.ok(!text.includes(SECRET), 'masked')
  assert.ok(!text.includes('full conversation text'), 'no conversation text')
  const rec = host.data().storage[TODAY_KEY] as { entries: Record<string, unknown>[] }
  for (const e of rec.entries) assert.deepEqual(Object.keys(e).sort(), ['agentId', 'at', 'id', 'kind', 'line', 'title'])
})

const NOW = Date.UTC(2026, 0, 20, 12)
const H = 3_600_000
const entry = (over: object = {}) => ({ kind: 'done', id: 'tA:l', at: NOW - H, title: 'Build acme', line: 'finished', agentId: 'tA:l', ...over })

test('a stored record keeps the last 24 hours, at most 20 entries, newest first', () => {
  const rec = readRecord({ v: 1, since: NOW - 40 * H, entries: [entry({ id: 'old', agentId: 'old', at: NOW - 25 * H }), ...Array.from({ length: 30 }, (_, i) => entry({ id: `a${i}`, agentId: `a${i}`, at: NOW - i * 60_000 }))] }, NOW)!
  assert.equal(rec.entries.length, 20)
  assert.ok(!rec.entries.some((e) => e.id === 'old'))
  assert.deepEqual(rec.entries.map((e) => e.at), [...rec.entries.map((e) => e.at)].sort((a, b) => b - a))
  assert.equal(rec.since, NOW - 40 * H, 'the start is kept as it is, so the record changes only when Today does')
  assert.equal(windowStart(rec.since, NOW), NOW - 24 * H, 'the digest counts at most a day back')
})

test('a damaged or old shaped record is dropped, and a bad entry in a good one too, never a crash', () => {
  for (const bad of [null, 'x', 3, [], {}, { v: 2, since: NOW, entries: [] }, { v: 1, since: 'x', entries: [] }, { v: 1, since: NOW, entries: 'x' }, { section: { feed: true } }]) assert.equal(readRecord(bad, NOW), null, JSON.stringify(bad))
  const rec = readRecord({ v: 1, since: NOW - H, entries: [entry(), entry({ kind: 'nope' }), entry({ at: 'x' }), entry({ title: 3 }), 'x', null, entry({ id: 'b', agentId: 'b', extra: 'drop me' })] }, NOW)!
  assert.deepEqual(rec.entries.map((e) => e.id).sort(), ['b', 'tA:l'])
  assert.ok(rec.entries.every((e) => !('extra' in e)))
})

test('a damaged record on disk leaves the worker running, with a Today of its own', async () => {
  state = 'working'
  const w = await mountWorker(main, { host: mockHost({ settings, storage: { [TODAY_KEY]: { v: 1, since: 'broken', entries: [{ kind: 'done' }] } } as never }) })
  const s = (await w.request('graph.snapshot', { fresh: true })) as Today
  assert.ok(s.today)
  await w.deactivate()
})

test('a stored waiting entry gives way to what its agent does now, and one of an agent no longer listed stays', () => {
  const stored = [entry({ kind: 'waiting', id: 'tA:l', agentId: 'tA:l', line: 'waiting for you' }), entry({ kind: 'waiting', id: 'tB:l', agentId: 'tB:l', line: 'waiting for you' })]
  const got = merge([], stored as never, NOW, new Set(['tA:l']))
  assert.deepEqual(got.map((e) => e.id), ['tB:l'])
})

test('it writes on a change, not more than once in five seconds, and a change not yet written at the end', async () => {
  const src = readFileSync(join(import.meta.dirname, 'worker.ts'), 'utf8')
  assert.equal((src.match(/orca\.storage\.set\(/g) ?? []).length, 1, 'one place writes')
  assert.ok(!/orca\.storage\.(delete|keys)\(/.test(src))
  state = 'working'
  const host = mockHost({ settings })
  const w = await mountWorker(main, { host })
  const sets = () => w.host.calls.filter((c) => c.method === 'storage.set').length
  await w.request('graph.snapshot', { fresh: true })
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(sets(), 1, 'the first change is written at once')
  await w.request('graph.snapshot', { fresh: true })
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(sets(), 1, 'no change, no write')
  state = 'done'
  await w.request('graph.snapshot', { fresh: true })
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(sets(), 1, 'a change within five seconds waits')
  await w.deactivate()
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(sets(), 2, 'and is written at the end')
  assert.ok(JSON.stringify(host.data().storage).includes('"done"'))
})

test('item 12: a going in circles line is kept without the tool input it repeats, which can hold a path', async () => {
  const { recordOf } = await import('./today-store')
  const now = Date.now()
  const rec = recordOf(now - 1000, [
    { kind: 'stuck', id: 's1', at: now - 10, title: 'AGENT 3', line: 'going in circles: the same thing 3 times: Bash cat /home/acme/secret/notes.md', agentId: 'a1' },
    { kind: 'stuck', id: 's2', at: now - 20, title: 'AGENT 4', line: 'going in circles: the same thing 1 time', agentId: 'a2' },
    { kind: 'waiting', id: 'w1', at: now - 30, title: 'AGENT 5', line: 'waiting for you', agentId: 'a3' },
  ] as never, now)
  assert.deepEqual(rec.entries.map((e) => e.line), ['going in circles: the same thing 3 times', 'going in circles: the same thing 1 time', 'waiting for you'])
  assert.ok(!JSON.stringify(rec).includes('/home/acme'))
})

test('review: the loop line cut matches what ab.loop says, so a change of its words cannot store a tool input again', async () => {
  const { recordOf } = await import('./today-store')
  const { t } = await import('./i18n')
  const now = Date.now()
  for (const n of [1, 4]) {
    const line = t('ab.loop', { n, what: ': Bash cat /home/acme/secret' })
    const rec = recordOf(now - 1000, [{ kind: 'stuck', id: 's', at: now - 1, title: 'A', line, agentId: 'a' }] as never, now)
    assert.equal(rec.entries[0].line, t('ab.loop', { n, what: '' }))
  }
})

test('a stored title is masked before its 300 character cut', () => {
  const dots = '\u2022\u2022\u2022'
  const now = Date.now()
  const title = 'x'.repeat(290) + ' ghp_abcdefghij0123456789'
  const rec = recordOf(now - 1, [entry({ at: now - 1, title })] as never, now)
  assert.equal(rec.entries[0]?.title, 'x'.repeat(290) + ' ' + dots)
  const email = recordOf(now - 1, [entry({ at: now - 1, title: 'x'.repeat(290) + ' ana@acme.example' })] as never, now)
  assert.equal(email.entries[0]?.title, 'x'.repeat(290) + ' ' + dots)
  const past = recordOf(now - 1, [entry({ at: now - 1, title: 'x'.repeat(301) + ' ghp_abcdefghij0123456789' })] as never, now)
  assert.equal(past.entries[0]?.title, 'x'.repeat(300))
})
