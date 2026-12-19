import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { nonJsonPath } from '../test-support/orca-json'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
main.setFaviconGetterForTests(async () => { throw new Error('no network in tests') })
const calls: string[] = []
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  calls.push(args.join(' '))
  await new Promise((r) => setTimeout(r, 5))
  if (key === 'worktree ps') return { worktrees: [
    worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a' })] }),
    worktree({ worktreeId: 'wt-old', repo: 'acme ops@acme.example', isMainWorktree: false, branch: 'fix/ops@acme.example', displayName: 'feat/acme-old', path: tmpdir(), lastActivityAt: Date.now() - 30 * 86_400_000 } as never),
  ].map((w) => ({ ...w, ...(w.worktreeId === 'wt-old' ? { lastActivityAt: Date.now() - 30 * 86_400_000 } : {}) })) }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'repo list') return { repos: [] }
  if (key === 'bot list') return { bots: [] }
  if (key === 'workspace cleanup') return { rows: [] }
  throw new Error(`unexpected ${key}`)
})
afterEach(async () => { calls.length = 0; await removeTempDirs() })
const host = (planPath = '') => mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: tempDir(), refreshSeconds: 20, planPath, cleanupIdleDays: 7, pricePerMillion: '' } })

test('the panel gets Direction masked; the Canvas, with no pane for it, gets none and never scans', async () => {
  main.setHomeForTests(tempDir())
  const plan = join(tempDir(), 'acme-secret-folder.md')
  writeFileSync(plan, '# Acme plan\n\nGoal: ship the portal for ops@acme.example\n')
  const w = await mountWorker(main, { host: host(plan) })
  const s = (await w.request('graph.snapshot', { fresh: true })) as { direction: { plans: { title: string }[] } }
  assert.equal(s.direction.plans[0].title, 'Acme plan')
  assert.ok(!JSON.stringify(s.direction).includes('ops@acme.example'))
  const canvas = JSON.stringify(await w.request('graph.canvas', { fresh: true }))
  assert.ok(!canvas.includes('Acme plan') && !canvas.includes('"direction"'))
  assert.equal(calls.filter((c) => c.startsWith('workspace cleanup')).length, 0, 'the Canvas never scans by itself')
  await w.deactivate()
})

test('two Cleanup requests at once share one scan and both get its rows, masked and valid JSON', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: host() })
  const before = JSON.stringify(w.host.data().storage)
  const [a, b] = (await Promise.all([w.request('graph.cleanup.scan', {}), w.request('graph.cleanup.scan', {})])) as { rows: { name: string }[]; at: number | null }[]
  assert.equal(a.rows.length, 2)
  assert.deepEqual(b, a)
  assert.ok(a.at)
  assert.equal(nonJsonPath(a), null)
  assert.equal(calls.filter((c) => c.startsWith('workspace cleanup')).length, 1)
  assert.ok(!JSON.stringify(a).includes('ops@acme.example'))
  assert.ok(calls.every((c) => /^(worktree ps|workspace cleanup preview|terminal list)\b/.test(c)), calls.join('; '))
  assert.equal(JSON.stringify(w.host.data().storage), before)
  await w.deactivate()
})
