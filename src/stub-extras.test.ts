import { afterEach, assert, test } from 'orca/testing'
import { stubOrcaCli } from '../test-support/stub-orca-cli'
import { removeTempDirs } from '../test-support/tmp'
import { makeCliRunner } from './sources'
import { readBots, readRepoIcons } from './canvas-extras'

afterEach(removeTempDirs)
const posix = process.platform !== 'win32'

test('the stub answers bot list and repo list as the real CLI does, and the runner reads them', async () => {
  if (!posix) return
  const s = stubOrcaCli({
    bots: { id: 'x', ok: true, result: { bots: [{ id: 'x1', name: 'Acme Desk', agent: 'claude', paused: false, linked: [], specialty: 'acme', chats: { count: 3, home: true } }], unreachable: [] } },
    repos: { id: 'x', ok: true, result: { repos: [{ id: 'r1', path: '/home/acme/acme-shop', displayName: 'acme-shop', badgeColor: '#6366f1', repoIcon: null }] } },
  })
  const run = makeCliRunner(() => s.bin)
  assert.deepEqual(await readBots(run), [{ id: 'x1', name: 'Acme Desk', agent: 'claude', paused: false, chats: 3 }])
  assert.deepEqual(await readRepoIcons(run), [{ displayName: 'acme-shop', badgeColor: '#6366f1', repoIcon: null }])
  assert.deepEqual(s.calls(), ['bot list --json', 'repo list --json'])
})

test('by default the stub answers both with empty lists the runner accepts', async () => {
  if (!posix) return
  const run = makeCliRunner(() => stubOrcaCli().bin)
  assert.deepEqual(await readBots(run), [])
  assert.deepEqual(await readRepoIcons(run), [])
})
