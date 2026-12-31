import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { maskedType, buildTree } from './model'
import * as main from './worker'
import { agent, worktree } from '../test-support/fixtures/acme'
import { removeTempDirs } from '../test-support/tmp'
import { readWorktreeView } from './worktrees'
import type { GitRunner } from './git'

const DOTS = '\u2022\u2022\u2022'
let readTypes: string[] = []
let duplicateRows = false
let duplicateDifferentTypes = false
let unknownAfterFirst = false
let typeReads = 0
let botType = 'claude'
const sent: string[][] = []
main.setAntigravityForTests({ open: null })
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') {
    if (duplicateRows) return { worktrees: [worktree({ agents: duplicateDifferentTypes ? [agent({ paneKey: 'tA:l', address: 'term_a', agentType: 'codex' }), agent({ paneKey: 'tA:l', address: 'term_a', agentType: 'claude' })] : [{ ...agent({ paneKey: 'tA:l', address: 'term_a' }), agentType: undefined }, agent({ paneKey: 'tA:l', address: 'term_a', agentType: 'claude' })] })] }
    if (unknownAfterFirst) {
      typeReads++
      const missing = typeReads > 1
      return { worktrees: [worktree({ agents: [missing ? { ...agent({ paneKey: 'tA:l', address: 'term_a' }), agentType: undefined } : agent({ paneKey: 'tA:l', address: 'term_a', agentType: 'claude' })] })] }
    }
    const type = readTypes.shift() ?? 'claude'
    return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', agentType: type })] })] }
  }
  if (key === 'terminal list') return { terminals: [{ handle: 'term_a', tabId: 'tA', leafId: 'l' }] }
  if (key === 'bot list') return { bots: [{ id: 'b', name: 'acme bot', agent: botType }] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'terminal send') { sent.push(args); return { accepted: true } }
  throw new Error(`unexpected ${key}`)
})
afterEach(async () => { readTypes = []; duplicateRows = false; duplicateDifferentTypes = false; unknownAfterFirst = false; typeReads = 0; botType = 'claude'; sent.length = 0; await removeTempDirs() })

const host = () => mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: '', refreshSeconds: 20, pricePerMillion: '' } })

test('engine identifiers stay typed while invalid types are masked at every tree boundary', async () => {
  const allowed = ['secrets-audit:scan', 'password-manager:auditor', 'hf-agent', 'sk-reviewer', 'claude', 'general-purpose']
  for (const value of allowed) {
    assert.equal(maskedType(value), value)
    const tree = buildTree({ worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', agentType: value, subagents: [{ id: 's', agentType: value, description: null, state: 'working', startedAt: 1 }] })] })], terminals: [], dispatches: [], runs: [] })
    assert.equal(tree.agents['tA:l'].agentType, value)
    assert.equal(tree.agents['tA:l'].subagents[0]?.agentType, value)
  }
  for (const value of ['ops@acme.example', 'ghp_abcdefghij0123456789', `sk-${'a'.repeat(70)}`]) assert.equal(maskedType(value), DOTS)
  assert.equal(maskedType('a:b token=acme12345678'), `a:b token=${DOTS}`)
  assert.equal(maskedType('a:b:sk-reviewer'), `a:b:${DOTS}`)
  const tree = buildTree({ worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', agentType: 'ops@acme.example', subagents: [{ id: 's', agentType: 'ghp_abcdefghij0123456789', description: null, state: 'working', startedAt: 1 }] })] })], terminals: [], dispatches: [], runs: [] })
  assert.equal(tree.agents['tA:l'].agentType, DOTS)
  assert.equal(tree.agents['tA:l'].shellLabel, DOTS)
  assert.equal(tree.agents['tA:l'].subagents[0]?.agentType, DOTS)
  for (const value of allowed) {
    botType = value
    const w = await mountWorker(main, { host: host() })
    await w.request('graph.snapshot', { fresh: true })
    const canvas = await w.request('graph.canvas', {}) as { extras: { bots: { agent: string }[] } }
    assert.equal(canvas.extras.bots[0]?.agent, value)
    await w.deactivate()
  }
})

test('masked unsafe agent types are compared raw before a send', async () => {
  readTypes = ['ops@acme.example', 'ops@acme.example']
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  let result = await w.request('graph.chat.send', { id: 'tA:l', text: 'Keep the acme route one more release', shown: 'term_a', shownSession: null }) as { ok: boolean }
  assert.equal(result.ok, true)
  assert.equal(sent.length, 1)
  await w.deactivate()

  sent.length = 0
  readTypes = ['ops@acme.example', 'dev@acme.example']
  const next = await mountWorker(main, { host: host() })
  await next.request('graph.snapshot', { fresh: true })
  result = await next.request('graph.chat.send', { id: 'tA:l', text: 'Keep the acme route one more release', shown: 'term_a', shownSession: null }) as { ok: boolean }
  assert.equal(result.ok, false)
  assert.equal(sent.length, 0)
  await next.deactivate()

  sent.length = 0
  readTypes = ['ops@acme.example', 'ops@acme.example']
  const same = await mountWorker(main, { host: host() })
  await same.request('graph.snapshot', { fresh: true })
  result = await same.request('graph.chat.send', { id: 'tA:l', text: 'Keep the acme route one more release', shown: 'term_a', shownSession: null }) as { ok: boolean }
  assert.equal(result.ok, true)
  await same.deactivate()
})

test('a missing fresh agent type blocks a known pane send', async () => {
  unknownAfterFirst = true
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  const result = await w.request('graph.chat.send', { id: 'tA:l', text: 'Keep the acme route one more release', shown: 'term_a', shownSession: null }) as { ok: boolean }
  assert.equal(result.ok, false)
  assert.equal(sent.length, 0)
  await w.deactivate()
})

test('a missing type blocks a send while the first storage read waits', async () => {
  unknownAfterFirst = true
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  const slow = { ...main, default: (orca: Parameters<typeof main.default>[0]) => main.default({ ...orca, storage: { ...orca.storage, get: async () => { await held; return null } } } as never) }
  const w = await mountWorker(slow as typeof main, { host: host() })
  let ended = false
  const first = w.request('graph.snapshot', { fresh: true }).then(() => { ended = true })
  await new Promise<void>((resolve) => setTimeout(resolve, 30))
  assert.equal(ended, false)
  const result = await w.request('graph.chat.send', { id: 'tA:l', text: 'Keep the acme route one more release', shown: 'term_a', shownSession: null }) as { ok: boolean; message?: string }
  assert.equal(result.ok, false)
  assert.equal(sent.length, 0)
  release()
  await first
  await w.deactivate()
})

test('duplicate fresh pane rows with a missing first type do not send', async () => {
  duplicateRows = true
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  const result = await w.request('graph.chat.send', { id: 'tA:l', text: 'Keep the acme route one more release', shown: 'term_a', shownSession: null }) as { ok: boolean }
  assert.equal(result.ok, false)
  assert.equal(sent.length, 0)
  await w.deactivate()
})

test('a pane listed twice with two types sends nothing', async () => {
  duplicateRows = true
  duplicateDifferentTypes = true
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  const result = await w.request('graph.chat.send', { id: 'tA:l', text: 'Keep the acme route one more release', shown: 'term_a', shownSession: null }) as { ok: boolean }
  assert.equal(result.ok, false)
  assert.equal(sent.length, 0)
  await w.deactivate()
})

test('worktree agent names use masked display names or the masked type', async () => {
  const git: GitRunner = async (_cwd, args) => {
    const cmd = args.join(' ')
    if (cmd.startsWith('worktree list')) return { code: 0, out: 'worktree /home/acme/shop\0HEAD a\0branch refs/heads/main\0\0' }
    if (cmd.startsWith('status')) return { code: 0, out: '# branch.head main\0# branch.upstream origin/main\0# branch.ab +0 -0\0' }
    if (cmd === 'remote') return { code: 0, out: 'origin\n' }
    if (cmd.startsWith('symbolic-ref')) return { code: 0, out: 'refs/remotes/origin/main\n' }
    if (cmd.startsWith('rev-list')) return { code: 0, out: '0\n' }
    if (cmd.startsWith('merge-base')) return { code: 0, out: '' }
    if (cmd.startsWith('log')) return { code: 0, out: '1\n' }
    return { code: 1, out: '' }
  }
  for (const [raw, expected] of [[agent({ paneKey: 'tA:l', agentType: 'sk-reviewer' }), 'sk-reviewer'], [agent({ paneKey: 'tA:l', agentType: 'sk-reviewer', displayName: 'ops@acme.example' }), DOTS]] as const) {
    const view = await readWorktreeView({ git, allowed: new Set(), orca: [worktree({ path: '/home/acme/shop', repo: 'acme-shop', agents: [raw] })], now: Date.now(), exists: () => true, platform: 'linux' })
    assert.equal(view.rows[0]?.facts.find((f) => f.label === 'Agents')?.value, expected)
  }
})
