import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const fav = (name: string) => ({ displayName: name, badgeColor: '#6366f1', repoIcon: { type: 'image', src: `https://icons.acme.example/${name}`, source: 'favicon', label: name } })
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [
    worktree({ worktreeId: 'wt-a', repo: 'acme-shop', agents: [agent({ paneKey: 'tA:l', address: 'term_a' })] }),
    worktree({ worktreeId: 'wt-i', repo: 'acme-shop', branch: 'feat/idle', displayName: 'feat/idle', isMainWorktree: false }),
    worktree({ worktreeId: 'wt-q', repo: 'acme-quiet' }),
    worktree({ worktreeId: 'wt-d', repo: 'acme-desk', bot: 'Acme Desk', agents: [agent({ paneKey: 'tB:l', address: 'term_b' })] }),
  ] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'repo list') return { repos: [fav('acme-shop'), fav('acme-quiet'), fav('acme-elsewhere'), fav('acme-desk')] }
  if (key === 'bot list') return { bots: [] }
  throw new Error(`unexpected ${key}`)
})
const gets: string[] = []
main.setFaviconGetterForTests(async (url) => { gets.push(url); return { status: 200, location: null, contentType: 'image/png', body: PNG } })
afterEach(async () => { gets.length = 0; await removeTempDirs() })
const host = () => mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: tempDir(), refreshSeconds: 20, planPath: '', cleanupIdleDays: 7, pricePerMillion: '' } })
const settle = () => new Promise((r) => setTimeout(r, 30))

test('the panel\'s answer never holds a worktree with no live agent, nor a project left with none', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: host() })
  const p = (await w.request('graph.snapshot', { fresh: true })) as main.Snapshot
  assert.deepEqual(p.tree.projects.map((x) => [x.name, x.worktrees.map((y) => y.id)]), [['acme-desk', ['wt-d']], ['acme-shop', ['wt-a']]])
  assert.ok(!/wt-i|wt-q|acme-quiet|feat\/idle|"idle"/.test(JSON.stringify(p.tree)))
  const c = (await w.request('graph.canvas', {})) as main.CanvasSnapshot
  assert.deepEqual(c.tree.projects.map((x) => [x.name, x.worktrees.map((y) => y.id)]), [['acme-desk', ['wt-d']], ['acme-quiet', ['wt-q']], ['acme-shop', ['wt-a', 'wt-i']]])
  await w.deactivate()
})

test('G19: the favicon of every project the Canvas shows is downloaded once, also with no live agent, and of no other', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.canvas', { fresh: true })
  await settle()
  const c = (await w.request('graph.canvas', {})) as main.CanvasSnapshot
  assert.deepEqual(gets, ['https://icons.acme.example/acme-shop', 'https://icons.acme.example/acme-quiet'])
  assert.ok(c.extras.projects['acme-quiet'].icon)
  assert.ok(c.extras.projects['acme-shop'].icon)
  await w.deactivate()
})
