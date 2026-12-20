import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const FAV = 'https://icons.acme.example/s2/favicons?domain=acme.example'
const calls: string[][] = []
main.setCliRunnerForTests(async (args) => {
  calls.push(args)
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') return { worktrees: [worktree({ repo: 'acme-shop', agents: [agent({ paneKey: 'tA:l', address: 'term_a' })] })] }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'account list') return { claude: { accounts: [], activeAccountId: null }, rateLimits: {} }
  if (key === 'repo list') return { repos: [{ id: 'r1', path: '/home/acme/acme-shop', displayName: 'acme-shop', badgeColor: '#6366f1', gitUsername: 'acme-dev', repoIcon: { type: 'image', src: FAV, source: 'favicon', label: 'acme.example' } }] }
  if (key === 'bot list') return { bots: [{ id: 'x1', name: 'Acme Desk', agent: 'claude', paused: false, linked: [], specialty: 'acme', chats: { count: 1, home: true } }], unreachable: [] }
  throw new Error(`unexpected ${key}`)
})
const gets: string[] = []
main.setFaviconGetterForTests(async (url) => { gets.push(url); return { status: 200, location: null, contentType: 'image/png', body: PNG } })
afterEach(async () => { calls.length = 0; gets.length = 0; await removeTempDirs() })

function host() {
  return mockHost({ settings: { orcaCli: '', craftarRuns: false, craftarRunsDir: tempDir(), refreshSeconds: 20, pricePerMillion: '' } })
}
const heads = () => calls.map((a) => `${a[0]} ${a[1]}`)
const settle = () => new Promise((r) => setTimeout(r, 30))

test('G17 G19: the panel never reads repos or bots and never downloads a favicon', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: host() })
  await w.request('graph.snapshot', { fresh: true })
  await settle()
  assert.ok(!heads().includes('repo list'))
  assert.ok(!heads().includes('bot list'))
  assert.deepEqual(gets, [])
  await w.deactivate()
})

test('G17 G19: the Canvas reads repos and bots once per refreshSeconds, downloads each favicon once, and keeps no path', async () => {
  main.setHomeForTests(tempDir())
  const w = await mountWorker(main, { host: host() })
  const before = JSON.stringify({ ...w.host.data().storage, today: undefined })
  await w.request('graph.canvas', { fresh: true })
  await settle()
  await w.request('graph.canvas', {})
  await settle()
  const s = (await w.request('graph.canvas', {})) as main.CanvasSnapshot
  assert.equal(heads().filter((h) => h === 'repo list').length, 1)
  assert.equal(heads().filter((h) => h === 'bot list').length, 1)
  assert.deepEqual(gets, [FAV])
  assert.equal(s.extras.projects['acme-shop'].color, '#6366f1')
  assert.equal(s.extras.projects['acme-shop'].icon, `data:image/png;base64,${PNG.toString('base64')}`)
  assert.deepEqual(s.extras.bots.map((b) => [b.name, b.chats, b.avatar]), [['Acme Desk', 1, null]])
  assert.ok(!/home\/acme\/acme-shop|acme-dev|icons\.acme\.example/.test(JSON.stringify(s)))
  assert.equal(JSON.stringify({ ...w.host.data().storage, today: undefined }), before)
  await w.deactivate()
})
