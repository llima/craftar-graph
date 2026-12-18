import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import * as main from './worker'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8')

main.setAntigravityForTests({ open: null })
const MAIL = 'ops@acme.example'
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ repo: 'acme-shop', branch: `feat/${MAIL}`, agents: [agent({ paneKey: 'tA:l', address: 'term_a' })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'repo list') return { repos: [] }
  if (key === 'bot list') return { bots: [] }
  throw new Error(`unexpected ${key}`)
})
main.setFaviconGetterForTests(async () => { throw new Error('no network in tests') })
afterEach(removeTempDirs)

function host() {
  return mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: tempDir(), refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } })
}

test('an e-mail address in a branch name is masked in the Canvas and the panel', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: host() })
  const c = JSON.stringify(await w.request('graph.canvas', { fresh: true }))
  const p = JSON.stringify(await w.request('graph.snapshot', { fresh: true }))
  assert.ok(c.includes('feat/'), 'the branch is there')
  assert.ok(!c.includes(MAIL), 'Canvas: masked')
  assert.ok(!p.includes(MAIL), 'panel: masked')
  await w.deactivate()
})

test('spec 64 §7.3: plugin open runs only from the open command; the Canvas has no graph.panel request', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: host() })
  let refused = false
  try { await w.request('graph.panel', {}) } catch { refused = true }
  assert.ok(refused, 'graph.panel is not handled')
  await w.deactivate()
  assert.ok(!src('src/canvas/app.ts').includes('graph.panel'))
})

test('the LobeHub notice is kept in docs/THIRD-PARTY.md', () => {
  const t = src('docs/THIRD-PARTY.md')
  assert.ok(t.includes('Copyright (c) 2023 LobeHub'))
  assert.ok(t.includes('Permission is hereby granted, free of charge'))
})

test('the only network module is node:https, in canvas-extras.ts only', () => {
  const t = src('src/canvas-extras.ts')
  assert.ok(t.includes("from 'node:https'"))
  assert.ok(!/from '(node:)?(http|net|tls|dgram|http2)'/.test(t))
  const h = src('src/hygiene.test.ts')
  assert.ok(!h.includes("if (r !== 'src/canvas-extras.ts')"), 'no whole-file exemption')
})

test('the Canvas imports its snapshot types from a module the custom editor may load, not from the worker', () => {
  for (const f of ['src/canvas/app.ts', 'src/canvas/model.ts', 'src/canvas/drawer.ts']) {
    assert.ok(!/from '\.\.\/worker'/.test(src(f)), f)
  }
})
