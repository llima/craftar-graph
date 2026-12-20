// A Claude Code session with a name draws it in a rule below the question form: the form is still read, and nothing
// else below the footer is taken for it. Acme text only (test-support/fixtures/question.ts).
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { readForm } from './question'
import { removeTempDirs } from '../test-support/tmp'
import { terminal, worktree } from '../test-support/fixtures/acme'
import { NAMED, NAMED_RULE, screenOf } from '../test-support/fixtures/question'

const LABELS = ['Manter a ordem do portal (Recomendado)', 'Um guia por tema', 'Separar referência e tutorial']

test('a session with a name: the rule with its name below the footer is not the footer', () => {
  const f = readForm(screenOf([...NAMED.rows, NAMED_RULE]), NAMED.agent)
  assert.ok(f)
  assert.equal(f.typed, false)
  assert.equal(f.questions.length, 1)
  assert.equal(f.questions[0].header, 'Acme pages')
  assert.equal(f.questions[0].question, NAMED.question)
  assert.equal(f.questions[0].multi, false)
  assert.deepEqual(f.questions[0].options.map((o) => o.label), LABELS)
  assert.equal(f.questions[0].options[1].description, 'Reagrupa guias, exemplos e glossário por tema da Acme, com um índice por tema em `/docs/temas/` e redirecionamentos dos caminhos antigos.')
})

test('the same question in a session with no name gives the same form', () => {
  const f = readForm(screenOf(NAMED.rows), NAMED.agent)
  assert.ok(f)
  assert.deepEqual(f.questions[0].options.map((o) => o.label), LABELS)
})

test('any other line below the footer still gives no form', () => {
  assert.equal(readForm(screenOf([...NAMED.rows, NAMED_RULE, '  acme']), NAMED.agent), null)
  assert.equal(readForm(screenOf([...NAMED.rows, '  acme-coord']), NAMED.agent), null)
  assert.equal(readForm(screenOf([...NAMED.rows, NAMED_RULE, NAMED_RULE]), NAMED.agent), null)
})

let screen: unknown = screenOf([...NAMED.rows, NAMED_RULE])
main.setAntigravityForTests({ open: null })
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ agents: [NAMED.agent] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'terminal read') return { terminal: screen }
  throw new Error(`unexpected ${key}`)
})
afterEach(async () => { screen = screenOf([...NAMED.rows, NAMED_RULE]); await removeTempDirs() })

test('the worker gives the drawer the form of a session with a name, not the question text alone', async () => {
  const w = await mountWorker(main, { host: mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: '', refreshSeconds: 20, pricePerMillion: '' } }) })
  await w.request('graph.snapshot', { fresh: true })
  const read = (await w.request('graph.question.read', { id: 'tA:l', shown: 'term_a', shownSession: 'sa' })) as { form: { questions: { options: { label: string }[] }[] } | null; noForm?: unknown }
  assert.ok(read.form, 'a form, not noForm')
  assert.deepEqual(read.form.questions[0].options.map((o) => o.label), LABELS)
  await w.deactivate()
})
