import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as main from './worker'
import { agyDirs, genTokens, readAntigravity, stepAt, AGY_QUERIES, nodeSqliteOpener, type AgyCache, type OpenAgyDb } from './agy'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

afterEach(async () => { main.setAntigravityForTests({ open: null }); main.setHomeForTests(null); await removeTempDirs() })

// Minimal protobuf writer: varint fields and length-delimited fields.
function varint(n: number): number[] { const o: number[] = []; while (n >= 0x80) { o.push((n % 0x80) | 0x80); n = Math.floor(n / 0x80) } o.push(n); return o }
const vf = (f: number, v: number) => [...varint(f * 8), ...varint(v)]
const lf = (f: number, b: number[]) => [...varint(f * 8 + 2), ...varint(b.length), ...b]
const gen = (input: number, output: number) => new Uint8Array(lf(1, lf(4, [...vf(2, input), ...vf(3, output)])))
const meta = (sec: number) => new Uint8Array(lf(1, vf(1, sec)))

const SECRET_TEXT = 'deploy acme with password hunter2 and mail ops@acme.example'

/** A fake sqlite: answers any query with the numbers AND a text column, and records what was asked and opened. */
function fakeOpen(opened: string[], asked: string[]): OpenAgyDb {
  return (path) => {
    opened.push(path)
    return {
      all(sql: string) {
        asked.push(sql)
        if (sql.includes('gen_metadata')) return [{ data: gen(1000, 234), text: SECRET_TEXT }, { data: gen(500, 0), text: SECRET_TEXT }]
        if (sql.includes('steps')) return [{ metadata: meta(Math.floor(Date.now() / 1000)), content: SECRET_TEXT }]
        return [{ text: SECRET_TEXT }]
      },
      close() {},
    }
  }
}

test('agy decodes only the token counts and step times', () => {
  assert.equal(genTokens(gen(1000, 234)), 1234)
  assert.equal(genTokens(new Uint8Array([1, 2, 3])), null)
  assert.equal(stepAt(meta(1_800_000_000)), 1_800_000_000_000)
  assert.deepEqual([...AGY_QUERIES].sort(), [
    'select data from gen_metadata',
    'select metadata from steps order by idx asc limit 1',
    'select metadata from steps order by idx desc limit 1',
  ])
})

test('agy opens only <id>.db files under the fixed folders, never a link, and asks only its three queries', () => {
  const home = tempDir()
  const [d1, d2] = agyDirs(home)
  assert.equal(d1, join(home, '.gemini', 'antigravity', 'conversations'))
  assert.equal(d2, join(home, '.gemini', 'antigravity-cli', 'conversations'))
  mkdirSync(d1, { recursive: true })
  writeFileSync(join(d1, 'conv-1.db'), '')
  writeFileSync(join(d1, 'notes.txt'), SECRET_TEXT)
  const outside = tempDir()
  writeFileSync(join(outside, 'other.db'), '')
  symlinkSync(join(outside, 'other.db'), join(d1, 'linked.db'))
  // A conversations folder that is itself a link is not followed either.
  mkdirSync(join(home, '.gemini', 'antigravity-cli'), { recursive: true })
  symlinkSync(outside, d2)
  const opened: string[] = []
  const asked: string[] = []
  const cache: AgyCache = new Map()
  const r = readAntigravity(agyDirs(home), fakeOpen(opened, asked), cache, 1_800_000_000_000)
  assert.deepEqual(opened, [join(d1, 'conv-1.db')])
  for (const q of asked) assert.ok(AGY_QUERIES.has(q), q)
  assert.equal(r.sessions.length, 1)
  assert.equal(r.sessions[0].totalTokens, 1734)
  assert.equal(r.sessions[0].title, '')
  assert.ok(!JSON.stringify(r).includes('hunter2'))
})

test('Antigravity tokens reach the day total, and no conversation text reaches the panel, the logs or storage', async () => {
  const home = tempDir()
  const [d1] = agyDirs(home)
  mkdirSync(d1, { recursive: true })
  writeFileSync(join(d1, 'conv-1.db'), '')
  main.setHomeForTests(home)
  const opened: string[] = []
  const asked: string[] = []
  main.setAntigravityForTests({ open: fakeOpen(opened, asked) })
  main.setCliRunnerForTests(async (args) => {
    const key = `${args[0]} ${args[1]}`
    if (key === 'worktree ps') return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', agentType: 'antigravity' })] })] }
    if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
    return {}
  })
  const host = mockHost({
    settings: { craftarRuns: false, refreshSeconds: 20 },
    results: { 'agent.listSessions': () => ({ sessions: [], truncated: false }) } as never,
  })
  const w = await mountWorker(main, { host })
  const s = (await w.request('graph.snapshot', { fresh: true })) as main.Snapshot & { tokensToday: { total: number | null } }
  await w.request('graph.collapsed.set', { sections: { 'section:cost': true } })
  assert.equal(s.tokensToday.total, 1734)
  assert.deepEqual(opened, [join(d1, 'conv-1.db')])
  for (const q of asked) assert.ok(AGY_QUERIES.has(q), q)
  const text = JSON.stringify([s, w.logs, w.posts, w.host.data().storage])
  for (const x of ['hunter2', 'ops@acme.example', 'deploy acme']) assert.ok(!text.includes(x), x)
  assert.deepEqual(Object.keys(w.host.data().storage), ['collapsed'])
  await w.deactivate()
})

test('nodeSqliteOpener all() throws on select * from steps when node:sqlite exists', async () => {
  const open = await nodeSqliteOpener()
  if (!open) return // node:sqlite not available, skip
  const home = tempDir()
  const [d1] = agyDirs(home)
  mkdirSync(d1, { recursive: true })
  let wrapper: ReturnType<typeof open> | null = null
  try {
    const mod = await import('node:sqlite') as unknown as {
      DatabaseSync: new (path: string) => { exec(sql: string): void; close(): void }
    }
    const dbPath = join(d1, 'valid.db')
    const rawDb = new mod.DatabaseSync(dbPath)
    rawDb.exec('create table steps (idx integer, metadata blob)')
    rawDb.exec("insert into steps values (1, x'0a01010801')")
    rawDb.close()
    wrapper = open(dbPath)
  } catch {
    // If we cannot create the db, skip
    return
  }
  assert.throws(() => wrapper!.all('select * from steps'), /not allowed/)
  wrapper.close()
})
