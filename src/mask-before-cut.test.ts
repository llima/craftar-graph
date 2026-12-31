import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { maskSecrets, maskedLine } from './console'
import { buildTree } from './model'
import { subCardHtml } from './canvas/render'
import type { SubCard } from './canvas/model'
import { collectAccounts, fingerprint } from './accounts'
import { costView } from './cost'
import { createDrawerController, type DrawerState } from './canvas/drawer-controller'
import { t } from './i18n'
import { parseAutonomy } from './autonomy'
import { canvasErrorText } from './canvas/app-text'
import { recordOf } from './today-store'
import { todayEntries, newTodayMemory } from './today'
import { agent, worktree } from '../test-support/fixtures/acme'
import { removeTempDirs } from '../test-support/tmp'

const DOTS = '\u2022\u2022\u2022'
const PAD = 'word '.repeat(38)
const secret = 'ana.maria@acme.example'

main.setAntigravityForTests({ open: null })
let failure = new Error(`${PAD}${secret} tail`)
let treeFails = true
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') {
    if (treeFails) throw failure
    return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_acme' })] })] }
  }
  if (key === 'account list') throw failure
  if (key === 'terminal list') return { terminals: [{ handle: 'term_acme', tabId: 'tA', leafId: 'l' }] }
  if (key === 'terminal switch') throw failure
  if (key === 'terminal close') throw Object.assign(new Error(`Command failed: ${'x'.repeat(300_000)}`), { code: 'refused' })
  if (key === 'bot list') return { bots: [{ id: 'b1', name: 'acme', agent: 'ops@acme.example' }, { id: 'b2', name: 'acme two', agent: 'claude' }] }
  if (key === 'orchestration worker-list') return { workers: [] }
  throw new Error(`unexpected ${key}`)
})
afterEach(async () => { failure = new Error(`${PAD}${secret} tail`); treeFails = true; await removeTempDirs() })
const host = () => mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: '', refreshSeconds: 20, pricePerMillion: '' } })

test('maskedLine bounds words before masking and cuts only at spaces', () => {
  for (const c of ['\u061c', '\u200b', '\u2060', '\u00ad', '\ufeff', '\u3164', '\u{e0041}']) {
    assert.equal(maskedLine(`mail ana@ac${c}me.example now`), `mail ${DOTS} now`)
    assert.equal(main.shortError(new Error(`key gh${c}p_abcdefghij0123456789 now`)), `key ${DOTS} now`)
  }
  assert.equal(maskedLine('a\u0000b\u0007c'), 'abc')
  assert.equal(maskedLine('\u200b'), '')
  assert.equal(maskedLine(`Command failed: ${'x'.repeat(300_000)} now`), 'Command failed: \u2026')
  assert.equal(maskedLine('x'.repeat(2_000)), 'x'.repeat(2_000))
  const many = maskedLine('word '.repeat(3_000))
  assert.ok(many.length <= 8_000)
  assert.ok(many.endsWith('word'))
  const before = 'word '.repeat(1_598)
  assert.equal(maskedLine(before + 'ana.maria@acme.example tail'), before.trimEnd())
  assert.equal(maskedLine('  one\n\t two  '), 'one two')
  assert.equal(maskedLine('mail ana@ac\ufeffme.example now'), `mail ${DOTS} now`)
  assert.equal(maskedLine('one \u200b two'), 'one two')
  assert.equal(maskedLine('\n--api-key acmevalue12 now'), `--api-key ${DOTS} now`)
})

test('long words end the readable line before every outside text is masked', () => {
  const blob = 'x'.repeat(2_080)
  const texts = [
    [`Command failed: {"body":"${blob}","Authorization":"Bearer abc.def-secretpiece"} end`, 'Command failed: \u2026'],
    [`request {"data":"${blob}","authorization":"Basic YW5hOmh1bnRlcjIy"}`, 'request \u2026'],
    [`run --data=${blob};password="my secret phrase"`, 'run \u2026'],
    [`password: "${blob} my pass phrase" end`, 'password: \u2026']
  ] as const
  for (const [text, expected] of texts) {
    assert.equal(main.shortError(new Error(text)), expected)
    const yaml = `---\nschema: 1\nkind: autonomy\ngranted: 2026-12-24T13:38:00Z\nscope: ["technical choices"]\nasks: ["release"]\nuntil: ${JSON.stringify(text)}\n---\n`
    assert.equal(parseAutonomy(yaml, new Date(2026, 11, 26, 12).getTime())?.until, expected)
    const note = collectAccounts({ claude: { accounts: [{ id: 'acme-id' }], activeAccountId: 'acme-id' }, rateLimits: { claude: { provider: 'claude', status: 'error', error: text } } })[0]?.note
    assert.equal(note, expected)
  }
  assert.equal(maskedLine(`key ghp_abcdefghij0123456789 ${blob} x`), `key ${DOTS} \u2026`)
})

test('invisible splits and terminal controls are masked before display', () => {
  for (const value of ['gh\u0001p_abcdefghij0123456789', 'ana.maria@ac\u001bme.example', '\u001b[32mghp_abcdefghij0123456789\u001b[0m ok', '\u001b]8;;https://acme.example\u0007ghp_abcdefghij0123456789\u001b]8;;\u0007']) {
    assert.equal(maskSecrets(value), value.includes(' ok') ? `${DOTS} ok` : DOTS)
    assert.equal(main.shortError(new Error(value)), value.includes(' ok') ? `${DOTS} ok` : DOTS)
  }
  assert.equal(maskSecrets('gh\u001b]0;acme\u0007p_abcdefghij0123456789'), DOTS)
  assert.equal(maskedLine('\u001b]0;acme title\u001b\\ready'), 'ready')
  assert.equal(maskedLine('one\ttwo\nthree\u0085four'), 'one two three four')
})

test('invisible joiners reveal split secrets while ordinary joiners stay intact', () => {
  for (const value of ['a\u200bghp_abcdefghij0123456789', 'ghp_abcdefghij01\u200b23456789', 'ghp_abcdefghij01\ufeff23456789', 'ana@ac\u200bme.example', 'ana.\u200bmaria@acme.example']) assert.equal(maskSecrets(value), DOTS)
  assert.equal(maskSecrets('passw\u200bord="my ana@x.example phrase" end'), `password=${DOTS} end`)
  const family = '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}'
  for (const value of [`hello ${family}`, `hello ${family}\ufe0f`, '\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645', '\u001b[32mplain\u001b[0m']) assert.equal(maskSecrets(value), value)
  assert.equal(maskSecrets(`${family} mail ana@acme.example`), `${family} mail ${DOTS}`)
})

test('shortError masks before its 200 character cut', () => {
  const { shortError } = main
  for (const s of [secret, 'npm_acme1234567890abcdef', 'AKIAACME1234567890']) {
    assert.equal(shortError(new Error(`${PAD}${s} tail`)), `${PAD}${DOTS} tail`)
  }
  assert.equal(shortError(new Error(`${PAD}https://ana:hunter22@acme.example/x`)), `${PAD}https://${DOTS}@acme.example/x`.slice(0, 200))
  assert.equal(shortError(new Error('z'.repeat(300))), 'z'.repeat(200))
})

test('worker error fields use the masked short line', async () => {
  const w = await mountWorker(main, { host: host() })
  const snapshot = await w.request('graph.snapshot', { fresh: true }) as { error: string | null }
  assert.equal(snapshot.error, `${PAD}${DOTS} tail`)
  const canvas = await w.request('graph.canvas', {}) as { error?: string | null; accounts: { error: string | null }; extras: { bots: { agent: string }[] } }
  assert.equal(canvas.error, `${PAD}${DOTS} tail`)
  assert.equal(canvas.accounts.error, `${PAD}${DOTS} tail`)
  treeFails = false
  await w.request('graph.snapshot', { fresh: true })
  const opened = await w.request('graph.open', { id: 'tA:l' }) as { ok: boolean; message?: string }
  assert.equal(opened.message, `${PAD}${DOTS} tail`)
  const bots = canvas.extras.bots
  assert.deepEqual(bots.map((bot) => bot.agent), [DOTS, 'claude'])
  const refusal = await w.request('graph.agent.close', { id: 'tA:l', shown: 'term_acme', shownSession: null }) as { ok: boolean; message?: string }
  assert.equal(refusal.message, t('cg.close.refused', { why: 'Command failed: \u2026' }))
  await w.deactivate()
})

test('model labels are masked at the tree boundary', () => {
  const tree = buildTree({
    worktrees: [worktree({ agents: [
      agent({ paneKey: 'tA:l', agentType: 'ops@acme.example', subagents: [{ id: 's', agentType: 'ops@acme.example', description: null, state: 'working', startedAt: 1 }] }),
    ] })], terminals: [], dispatches: [], runs: [],
  })
  assert.deepEqual([tree.agents['tA:l'].agentType, tree.agents['tA:l'].shellLabel], [DOTS, DOTS])
  assert.equal(tree.agents['tA:l'].subagents[0]?.agentType, DOTS)
  const known = buildTree({ worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l1', address: 'term_a', agentType: 'claude' })] })], terminals: [], dispatches: [], runs: [] })
  assert.equal(known.agents['tA:l1'].agentType, 'claude')
  assert.equal(known.agents['tA:l1'].shellLabel, 'Claude Code')
  const empty = buildTree({ worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l2', agentType: '', subagents: [{ id: 'empty', agentType: '', description: null, state: 'working', startedAt: 1 }] })] })], terminals: [], dispatches: [], runs: [] })
  assert.equal(empty.agents['tA:l2'].agentType, '')
  assert.equal(empty.agents['tA:l2'].shellLabel, 'unknown')
  assert.equal(empty.agents['tA:l2'].subagents[0]?.agentType, '')
  const html = subCardHtml({ id: 's', parent: 'tA:l', frame: 'acme', engine: 'claude', type: tree.agents['tA:l'].subagents[0].agentType, task: null, look: 'working', since: 1, link: '', x: 0, y: 0, w: 1, h: 1 } satisfies SubCard)
  assert.ok(html.includes(DOTS))
  assert.ok(!html.includes('acme.example'))
})

test('account fields are masked', () => {
  const accounts = collectAccounts({
    claude: { accounts: [{ id: 'acme-id', planType: 'token=acme12345678' }], activeAccountId: 'acme-id' },
  })
  assert.equal(accounts[0].plan, `token=${DOTS}`)
  assert.equal(accounts[0].label, `Claude ${fingerprint('claude', 'id:acme-id').slice(0, 6)}, token=${DOTS}`)
  const ratePlan = collectAccounts({ rateLimits: { claude: { provider: 'claude', status: 'ok', planType: 'token=acme12345678', session: { usedPercent: 1 } } } })
  assert.equal(ratePlan[0].plan, `token=${DOTS}`)
  assert.equal(ratePlan[0].label, `Claude system, token=${DOTS}`)
  const noteAccounts = collectAccounts({ claude: { accounts: [{ id: 'acme-id' }], activeAccountId: 'acme-id' }, rateLimits: { claude: { provider: 'claude', status: 'error', error: 'sign in failed for sk-acme1234567890abcdef' } } })
  assert.equal(noteAccounts[0].note, `sign in failed for ${DOTS}`)
})

test('cost project field is masked', () => {
  const tree = buildTree({ worktrees: [], terminals: [], dispatches: [], runs: [] })
  const cost = costView({ tree, worktrees: [worktree({ repo: 'acme ops@acme.example' })], sessions: [{ sessionId: 's', workspaceId: 'wt-main', totalTokens: 1 }], agentTokens: {}, price: null })
  assert.equal(cost.workspaces[0].project, `acme ${DOTS}`)
  for (const repo of [null, '']) {
    const empty = costView({ tree, worktrees: [{ ...worktree(), repo }], sessions: [{ sessionId: 's', workspaceId: 'wt-main', totalTokens: 1 }], agentTokens: {}, price: null })
    assert.equal(empty.workspaces[0].project, null)
  }
})

test('Canvas read errors use the bounded masked line', () => {
  assert.equal(canvasErrorText(new Error(`outside ${'x'.repeat(300_000)} now`)), 'Could not read Orca: outside \u2026')
  assert.equal(canvasErrorText(new Error('gh\u0001p_abcdefghij0123456789')), `Could not read Orca: ${DOTS}`)
})

test('drawer read errors are masked', async () => {
  let last: DrawerState | null = null
  const drawer = createDrawerController({ request: async (name) => { if (name === 'graph.chat.read') throw new Error('read failed for ops@acme.example'); return { ok: true } }, render: (s) => { last = s } })
  drawer.open({ id: 'tA:l', name: 'acme', engine: 'claude', state: 'working', project: null, branch: null, kind: 'terminal', handle: 'term_acme' })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal((last as DrawerState | null)?.error, `read failed for ${DOTS}`)
  const long = createDrawerController({ request: async (name) => { if (name === 'graph.chat.read') throw new Error('read failed ' + 'x'.repeat(300_000)); return { ok: true } }, render: (s) => { last = s } })
  long.open({ id: 'tA:l', name: 'acme', engine: 'claude', state: 'working', project: null, branch: null, kind: 'terminal', handle: 'term_acme' })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal((last as DrawerState | null)?.error, 'read failed \u2026')
})

test('task titles with invisible email splits are masked through Today storage', () => {
  const tree = buildTree({ worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', taskTitle: 'Write to ana@ac\u200bme.example', state: 'waiting' })] })], terminals: [], dispatches: [], runs: [] })
  const entries = todayEntries({ tree, mem: newTodayMemory(1), accounts: [], now: 2 })
  assert.equal(tree.agents['tA:l'].title, `Write to ${DOTS}`)
  assert.equal(entries[0]?.title, `Write to ${DOTS}`)
  assert.equal(recordOf(1, entries, 2).entries[0]?.title, `Write to ${DOTS}`)
})
