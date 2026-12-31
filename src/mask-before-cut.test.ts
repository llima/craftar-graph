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
import { readRecord, recordOf } from './today-store'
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
  for (const text of ['password:\u200b SECRET22 ok', 'cmd --token \u200b SECRET22', 'password:\u200b \u200b SECRET22 ok', 'sshpass -p \u200b SECRET22', '\u001b[1mpassword:\u001b[0m SECRET22 ok', 'token: \u001b[1;33mSECRET22 done', '\u001b(Bghp_abcdefghij0123456789', '\u009b32mghp_abcdefghij0123456789', 'gh\u0001p_abcdefghij0123456789', 'ana.maria@ac\u001bme.example', '\u001b[32mghp_abcdefghij0123456789\u001b[0m ok', 'gh\u001b]0;acme\u0007p_abcdefghij0123456789', 'a\u200bghp_abcdefghij0123456789', 'ghp_abcdefghij01\u200b23456789', 'ghp_abcdefghij01\ufeff23456789', 'mail ana@ac\u200bme.example now', 'passw\u200bord="my ana@x.example phrase" end']) {
    assert.equal(maskedLine(text), DOTS)
    assert.equal(main.shortError(new Error(text)), DOTS)
  }
  const first = 'password:\u200b SECRET22 ok'
  const firstYaml = `---\nschema: 1\nkind: autonomy\ngranted: 2026-12-24T13:38:00Z\nscope: [\"technical choices\"]\nasks: [\"release\"]\nuntil: ${JSON.stringify(first)}\n---\n`
  assert.equal(parseAutonomy(firstYaml, new Date(2026, 11, 26, 12).getTime())?.until, DOTS)
  const splitUntil = 'see password=\u0001\"SECRET my SECRET\" ok'
  const splitYaml = `---\nschema: 1\nkind: autonomy\ngranted: 2026-12-24T13:38:00Z\nscope: [\"technical choices\"]\nasks: [\"release\"]\nuntil: ${JSON.stringify(splitUntil)}\n---\n`
  assert.equal(parseAutonomy(splitYaml, new Date(2026, 11, 26, 12).getTime())?.until, DOTS)
  for (const text of [first, '\u001b[1mpassword:\u001b[0m SECRET22 ok']) {
    const note = collectAccounts({ claude: { accounts: [{ id: 'acme-id' }], activeAccountId: 'acme-id' }, rateLimits: { claude: { provider: 'claude', status: 'error', error: text } } })[0]?.note
    assert.equal(note, DOTS)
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
  assert.equal(maskedLine('mail ana@ac\ufeffme.example now'), DOTS)
  assert.equal(maskedLine('one \u200b two'), 'one two')
  assert.equal(maskedLine('curl -u a\u0085na:acmevalue1 ok'), DOTS)
  assert.equal(maskedLine('https://ana:acmevalue1\u0085@acme.example/x'), DOTS)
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
  assert.equal(maskedLine(`${'x'.repeat(1_500)}\ufeff${'x'.repeat(1_500)} tail`), '\u2026')
  assert.equal(maskedLine(`key gh\u200bp_abcdefghij0123456789 ${blob} tail`), DOTS)
})

test('invisible splits and terminal controls are masked before display', () => {
  // each is known by one form only
  for (const value of ['\n-u\u001b[0mtoken\nsshpass\u0001', '\nsk-\u0001acme ', '\u0001-u ana:acmevalue1', 'x\ufeffsk-acme\u0001']) assert.equal(maskedLine(value), DOTS)
  for (const value of ['gh\u0001p_abcdefghij0123456789', 'ana.maria@ac\u001bme.example', '\u001b[32mghp_abcdefghij0123456789\u001b[0m ok', '\u001b]8;;https://acme.example\u0007ghp_abcdefghij0123456789\u001b]8;;\u0007']) {
    assert.equal(maskedLine(value), DOTS)
    assert.equal(main.shortError(new Error(value)), DOTS)
  }
  assert.equal(maskedLine('\u001b]0;acme title\u001b\\ready'), 'ready')
  assert.equal(maskedLine('one\ttwo\nthree\u0085four'), 'one two three four')
  assert.equal(maskedLine('\u001b[31mfailed:\u001b[0m no such file'), 'failed: no such file')
  assert.equal(maskedLine('the Persian word \u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645'), 'the Persian word \u0645\u06cc\u062e\u0648\u0627\u0647\u0645')
  assert.equal(maskedLine('mail ana@acme.example now'), `mail ${DOTS} now`)
})

test('invisible joins hide split secrets and are removed without one', () => {
  for (const value of ['x\u001b(Bghp_abcdefghij01', '\u001b(Bghp_abcdefghij01', '\u001b(Bsk-acme ', '\n--api-key\u200b acmevalue12 now', 'token\u200b=\u001b[0m']) assert.equal(maskedLine(value), DOTS)
  assert.equal(maskedLine('\u001b(Bready'), 'ready')
  for (const value of ['a\u200bghp_abcdefghij0123456789', 'ghp_abcdefghij01\u200b23456789', 'ghp_abcdefghij01\ufeff23456789', 'ana@ac\u200bme.example', 'ana.\u200bmaria@acme.example']) assert.equal(maskedLine(value), DOTS)
  assert.equal(maskedLine('passw\u200bord="my ana@x.example phrase" end'), DOTS)
  assert.equal(maskedLine('hello \u{1f468}\u200d\u{1f469}\u200d\u{1f467}'), 'hello \u{1f468}\u{1f469}\u{1f467}')
})

test('variation selectors stay with emoji but remain unsafe elsewhere', () => {
  assert.equal(maskedLine('\u26a0\ufe0f build failed, sign in again'), '\u26a0\ufe0f build failed, sign in again')
  assert.equal(maskedLine('\u26a0\ufe0e build failed'), '\u26a0\ufe0e build failed')
  assert.equal(maskedLine('\u2714\ufe0f merge once it is done'), '\u2714\ufe0f merge once it is done')
  assert.equal(maskedLine('gh\ufe0fp_abcdefghij0123456789'), DOTS)
  assert.equal(maskedLine('pass\ufe0eword: acmevalue1'), DOTS)
  assert.equal(maskedLine('\u26a0\ufe0f password: acmevalue1'), '\u26a0\ufe0f password: ' + DOTS)
  assert.equal(maskedLine('\u26a0\ufe0f pass\u200bword: acmevalue1'), DOTS)
  assert.equal(maskedLine('1\ufe0f\u20e3 done'), '1\u20e3 done')
  assert.equal(maskedLine('mail ana@acme\u2139\ufe0f.example now'), DOTS)
})

test('C1 terminal strings hide split secrets and leave harmless text', () => {
  for (const start of ['\u0090', '\u0098', '\u009d', '\u009e', '\u009f', ...[']', 'P', 'X', '^', '_'].map((c) => '\u001b' + c)]) {
    for (const end of ['\u0007', '\u001b\\', '\u009c']) {
      assert.equal(maskedLine('gh' + start + '0;acme' + end + 'p_abcdefghij01'), DOTS)
      assert.equal(maskedLine(start + '0;acme' + end + 'ready'), 'ready')
    }
  }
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

test('Today storage masks invisible email splits on entry and read', () => {
  const raw = { kind: 'waiting' as const, id: 'id', at: 2, title: 'Write to ana@ac\u200bme.example', line: '', agentId: null }
  assert.equal(recordOf(1, [raw], 2).entries[0]?.title, DOTS)
  assert.equal(readRecord({ v: 1, since: 1, entries: [raw] }, 2)?.entries[0]?.title, DOTS)
})
