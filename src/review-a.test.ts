import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as main from './worker'
import { buildTree } from './model'
import { readRunHandles } from './runs'
import { gitExecOptions } from './git'
import { costView } from './cost'
import { buildDigest } from './today'
import { collectAccounts } from './accounts'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
afterEach(removeTempDirs)
const MAIL = 'ops@acme.example'

test('every name that reaches the panel is masked: project, tool, run names', () => {
  const t = buildTree({
    worktrees: [worktree({ repo: `acme ${MAIL}`, agents: [
      agent({ paneKey: 'tA:l', address: 'term_a', toolName: `Bash ${MAIL}` }),
      agent({ paneKey: 'tB:l', address: 'term_b' }),
    ] })],
    terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l')], dispatches: [],
    runs: [{ run: `run-${MAIL}`, coordinator: 'term_a', agents: ['term_b'] }, { run: `zz-${MAIL}`, coordinator: 'term_a', agents: ['term_b'] }] as never,
  })
  assert.ok(!JSON.stringify(t).includes(MAIL), JSON.stringify(t).slice(0, 400))
})

test('the run adapter skips a handle that is a link or not a file', () => {
  const dir = tempDir()
  const run = join(dir, 'acme-run')
  mkdirSync(run)
  const outside = tempDir()
  writeFileSync(join(outside, 'secret'), 'term_outside')
  symlinkSync(join(outside, 'secret'), join(run, 'coordinator.handle'))
  // mkfifoSync does not exist in Node: use mkdirSync to make a folder instead
  mkdirSync(join(run, 'agent-1.handle'))
  writeFileSync(join(run, 'agent-2.handle'), 'term_two')
  const r = readRunHandles(dir)
  assert.ok(!JSON.stringify(r).includes('term_outside'))
  assert.ok(JSON.stringify(r).includes('term_two'))
})

test('git runs without locks, prompts or a long wait', () => {
  const o = gitExecOptions()
  assert.equal(o.env.GIT_OPTIONAL_LOCKS, '0')
  assert.equal(o.env.GIT_TERMINAL_PROMPT, '0')
  assert.ok(o.timeout > 0 && o.timeout <= 10_000)
})

test('Cost has one Antigravity line with no workspace', () => {
  const t = buildTree({ worktrees: [worktree({ agents: [] })], terminals: [], dispatches: [], runs: [] })
  const v = costView({ tree: t, worktrees: [], price: null, agentTokens: {}, sessions: [{ sessionId: 'agy:c1', workspaceId: null, totalTokens: 900 }, { sessionId: 'agy:c2', workspaceId: null, totalTokens: 100 }] })
  assert.deepEqual(v.workspaces.filter((w) => w.label === 'Antigravity').map((w) => w.tokens), [1000])
})

test('the digest counts as done only agents whose state time is since the start', () => {
  const since = 1_800_000_000_000
  const t = buildTree({ worktrees: [worktree({ agents: [
    agent({ paneKey: 'tA:l', address: 'term_a', state: 'done', stateStartedAt: since + 60_000 }),
    agent({ paneKey: 'tB:l', address: 'term_b', state: 'done', stateStartedAt: since - 86_400_000 }),
  ] })], terminals: [terminal('term_a', 'tA', 'l'), terminal('term_b', 'tB', 'l')], dispatches: [], runs: [] })
  const d = buildDigest({ tree: t, tokensToday: null, accounts: [], since })
  assert.equal(d.workers.done, 1)
})

test('account fallback labels never repeat the provider', () => {
  const list = collectAccounts({ codex: { accounts: [], activeAccountId: null, systemDefault: { hasAuth: true } }, rateLimits: {} })
  assert.ok(list.length > 0)
  for (const a of list) {
    // Check that label does not start with "<word> <same word>" (case insensitive)
    const match = a.label.match(/^(\w+)\s+(\w+)/)
    if (match) {
      assert.ok(match[1].toLowerCase() !== match[2].toLowerCase(), a.label)
    }
  }
})

test('the open command runs plugin open of its own panel and nothing else; a refresh below 10 s is read as 10', async () => {
  const calls: string[][] = []
  main.setCliRunnerForTests(async (args) => { calls.push(args); if (args[0] === 'worktree') return { worktrees: [] }; if (args[0] === 'terminal') return { terminals: [] }; if (args[0] === 'orchestration') return { workers: [] }; return {} })
  const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 3 } }) })
  calls.length = 0
  await w.command('craftar-graph.open')
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].slice(0, 2), ['plugin', 'open'])
  assert.ok(calls[0].includes('--panel') && calls[0][calls[0].indexOf('--panel') + 1] === 'tree')
  assert.equal(main.currentRefreshSecondsForTests(), 10)
  await w.deactivate()
})

test('graph.cleanup.scan answers rows from the stub, and Antigravity unreadable is the fixed sentence', async () => {
  const home = tempDir()
  const conv = join(home, '.gemini', 'antigravity', 'conversations')
  mkdirSync(conv, { recursive: true })
  writeFileSync(join(conv, 'broken-acme.db'), 'not sqlite')
  main.setHomeForTests(home)
  main.setAntigravityForTests({ open: () => { throw new Error(`cannot open ${join(conv, 'broken-acme.db')}`) } })
  main.setCliRunnerForTests(async (args) => {
    const key = `${args[0]} ${args[1]}`
    if (key === 'worktree ps') return { worktrees: [] }
    if (key === 'terminal list') return { terminals: [] }
    if (key === 'workspace cleanup') return { rows: [] }
    return {}
  })
  const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 20 }, results: { 'agent.listSessions': () => ({ sessions: [], truncated: false }) } as never }) })
  const s = (await w.request('graph.snapshot', { fresh: true })) as { cost: { note: string | null } }
  assert.equal(s.cost.note, 'An Antigravity conversation could not be read')
  assert.ok(!JSON.stringify([s, w.logs]).includes('broken-acme'))
  const c = (await w.request('graph.cleanup.scan', {})) as { rows: unknown[]; error: string | null }
  assert.ok(Array.isArray(c.rows))
  main.setHomeForTests(null)
  main.setAntigravityForTests({ open: null })
  await w.deactivate()
})

test('a workspace row with no address counts no session that has no workspace', () => {
  const t = buildTree({ worktrees: [], terminals: [], dispatches: [], runs: [] })
  const bare = worktree({ worktreeId: 'wt-bare', displayName: 'feat/bare', address: undefined } as never)
  const v = costView({ tree: t, worktrees: [bare], price: null, agentTokens: {}, sessions: [{ sessionId: 'agy:c1', workspaceId: null, totalTokens: 900 }] })
  assert.deepEqual(v.workspaces.map((w) => w.tokens), [900])
})
