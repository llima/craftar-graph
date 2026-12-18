import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdirSync, readFileSync, symlinkSync, utimesSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach } from 'orca/testing'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { assertAllowed } from './sources'
import { fetchFavicon, newFaviconCache, readBotAvatar, newAvatarCache, readBots, readRepoIcons, slugOf, type HttpGet } from './canvas-extras'

afterEach(removeTempDirs)

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')

test('G17 G19: repo list and bot list pass only bare; every other form is refused', () => {
  assert.doesNotThrow(() => assertAllowed(['repo', 'list']))
  assert.doesNotThrow(() => assertAllowed(['bot', 'list']))
  for (const args of [
    ['repo', 'list', '--environment', 'x'], ['repo', 'show', '--repo', 'x'], ['repo', 'add', '--path', '/tmp'],
    ['repo', 'set'], ['repo', 'hide'], ['bot', 'list', '--environment', 'x'], ['bot', 'chats'], ['bot', 'asks'],
    ['bot', 'create'], ['bot', 'item', 'list'],
  ]) assert.throws(() => assertAllowed(args), /not allowed/, args.join(' '))
})

test('G19: repo list keeps only displayName, badgeColor and repoIcon; path, hooks, remote and git user never leave', async () => {
  const raw = { repos: [{
    id: 'r1', path: '/home/acme/acme-shop', displayName: 'acme-shop', badgeColor: '#6366f1', gitUsername: 'acme-dev',
    gitRemoteIdentity: 'github.com/acme/acme-shop', hookSettings: { setup: 'npm i' }, upstream: 'origin', worktreeBasePath: '/home/acme/wt',
    repoIcon: { type: 'image', src: 'https://icons.acme.example/s2/favicons?domain=acme.example', source: 'favicon', label: 'acme.example', extra: 'x' },
  }, { id: 'r2', path: '/home/acme/acme-api', displayName: 'acme-api', badgeColor: '#10b981', repoIcon: null }] }
  const rows = await readRepoIcons(async (args) => { assert.deepEqual(args, ['repo', 'list']); return raw })
  assert.deepEqual(rows, [
    { displayName: 'acme-shop', badgeColor: '#6366f1', repoIcon: { type: 'image', src: 'https://icons.acme.example/s2/favicons?domain=acme.example', source: 'favicon', label: 'acme.example' } },
    { displayName: 'acme-api', badgeColor: '#10b981', repoIcon: null },
  ])
  assert.doesNotMatch(JSON.stringify(rows), /home\/acme|acme-dev|github\.com|npm i|worktreeBasePath|origin/)
})

test('G17: bot list keeps id, name, agent, paused and the chat count only', async () => {
  const rows = await readBots(async (args) => {
    assert.deepEqual(args, ['bot', 'list'])
    return { bots: [{ id: 'b1', name: 'Acme Desk', agent: 'claude', paused: false, linked: ['acme-link'], specialty: 'Answers ops@acme.example', chats: { count: 2, home: true } }], unreachable: [] }
  })
  assert.deepEqual(rows, [{ id: 'b1', name: 'Acme Desk', agent: 'claude', paused: false, chats: 2 }])
  assert.doesNotMatch(JSON.stringify(rows), /ops@acme|acme-link|specialty|home/)
})

test('G17: a bot folder is the slug of its name', () => {
  assert.equal(slugOf('Acme Desk'), 'acme-desk')
  assert.equal(slugOf('  Café   Bot! '), 'cafe-bot')
  assert.equal(slugOf('../../etc'), 'etc')
  assert.equal(slugOf('!!!'), null)
  assert.equal(slugOf(''), null)
})

test('G17: the avatar is read only from ~/.orca/bots/<slug>/avatar.png, a regular file of at most 256 KB, again only when it changes', () => {
  const home = tempDir()
  const dir = join(home, '.orca', 'bots', 'acme-desk')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'avatar.png')
  writeFileSync(file, PNG)
  writeFileSync(join(dir, 'bot.json'), JSON.stringify({ id: 'x1', members: [] }))
  const cache = newAvatarCache()
  const a = readBotAvatar(home, 'Acme Desk', cache)
  assert.equal(a, `data:image/png;base64,${PNG.toString('base64')}`)
  // Only avatar.png is read (members never appears in returned data)
  assert.ok(!/members/.test(a ?? ''), 'avatar data does not contain bot.json content')
  // same mtime: the cached value, even though the bytes changed
  const m = statSync(file).mtime
  writeFileSync(file, Buffer.concat([PNG, PNG]))
  utimesSync(file, m, m)
  assert.equal(readBotAvatar(home, 'Acme Desk', cache), a)
  // a new mtime: read again
  utimesSync(file, new Date(m.getTime() + 5000), new Date(m.getTime() + 5000))
  assert.notEqual(readBotAvatar(home, 'Acme Desk', cache), a)
  // missing, a link, too big, an empty slug
  assert.equal(readBotAvatar(home, 'Acme Other', newAvatarCache()), null)
  const link = join(home, '.orca', 'bots', 'acme-link')
  mkdirSync(link)
  symlinkSync(file, join(link, 'avatar.png'))
  assert.equal(readBotAvatar(home, 'Acme Link', newAvatarCache()), null)
  const big = join(home, '.orca', 'bots', 'acme-big')
  mkdirSync(big)
  writeFileSync(join(big, 'avatar.png'), Buffer.alloc(256 * 1024 + 1))
  assert.equal(readBotAvatar(home, 'Acme Big', newAvatarCache()), null)
  assert.equal(readBotAvatar(home, '!!!', newAvatarCache()), null)
  // a linked folder on the way is skipped, never followed
  const real = join(home, 'elsewhere')
  mkdirSync(real)
  writeFileSync(join(real, 'avatar.png'), PNG)
  symlinkSync(real, join(home, '.orca', 'bots', 'acme-folder'))
  assert.equal(readBotAvatar(home, 'Acme Folder', newAvatarCache()), null)
  const home2 = tempDir()
  mkdirSync(join(home2, 'real-orca', 'bots', 'acme-desk'), { recursive: true })
  writeFileSync(join(home2, 'real-orca', 'bots', 'acme-desk', 'avatar.png'), PNG)
  symlinkSync(join(home2, 'real-orca'), join(home2, '.orca'))
  assert.equal(readBotAvatar(home2, 'Acme Desk', newAvatarCache()), null)
})

function getter(responses: Record<string, { status: number; location?: string; contentType?: string; body?: Buffer }>) {
  const calls: { url: string; timeoutMs: number; maxBytes: number }[] = []
  const get: HttpGet = async (url, opts) => {
    calls.push({ url, ...opts })
    const r = responses[url]
    if (!r) throw new Error('unreachable')
    return { status: r.status, location: r.location ?? null, contentType: r.contentType ?? null, body: r.body ?? Buffer.alloc(0) }
  }
  return { get, calls }
}

test('G19 favicons: https only, 5 s, 64 KB, images only, once per URL, failures not retried', async () => {
  const u = 'https://icons.acme.example/a.png'
  const g = getter({ [u]: { status: 200, contentType: 'image/png', body: PNG } })
  const cache = newFaviconCache()
  assert.equal(await fetchFavicon(u, g.get, cache), `data:image/png;base64,${PNG.toString('base64')}`)
  assert.equal(await fetchFavicon(u, g.get, cache), `data:image/png;base64,${PNG.toString('base64')}`)
  assert.equal(g.calls.length, 1)
  assert.deepEqual(g.calls[0], { url: u, timeoutMs: 5000, maxBytes: 65536 })

  const h = getter({})
  assert.equal(await fetchFavicon('http://icons.acme.example/a.png', h.get, cache), null)
  assert.equal(await fetchFavicon('file:///etc/passwd', h.get, cache), null)
  assert.equal(await fetchFavicon('data:image/png;base64,AAAA', h.get, cache), null)
  assert.equal(h.calls.length, 0)

  const bad = 'https://icons.acme.example/bad'
  const b = getter({ [bad]: { status: 200, contentType: 'text/html', body: Buffer.from('<html>') } })
  assert.equal(await fetchFavicon(bad, b.get, cache), null)
  assert.equal(await fetchFavicon(bad, b.get, cache), null)
  assert.equal(b.calls.length, 1)

  const big = 'https://icons.acme.example/big'
  const bg = getter({ [big]: { status: 200, contentType: 'image/png', body: Buffer.alloc(65537) } })
  assert.equal(await fetchFavicon(big, bg.get, cache), null)

  const down = 'https://icons.acme.example/down'
  const d = getter({})
  assert.equal(await fetchFavicon(down, d.get, cache), null)
  assert.equal(await fetchFavicon(down, d.get, cache), null)
  assert.equal(d.calls.length, 1)
})

test('G19 favicons: one redirect, to https only', async () => {
  const a = 'https://icons.acme.example/r1'
  const b = 'https://cdn.acme.example/r1.png'
  const g = getter({ [a]: { status: 302, location: b }, [b]: { status: 200, contentType: 'image/x-icon', body: PNG } })
  assert.match(String(await fetchFavicon(a, g.get, newFaviconCache())), /^data:image\/x-icon;base64,/)
  assert.deepEqual(g.calls.map((c) => c.url), [a, b])

  const c = 'https://icons.acme.example/r2'
  const h = getter({ [c]: { status: 301, location: 'http://cdn.acme.example/r2.png' } })
  assert.equal(await fetchFavicon(c, h.get, newFaviconCache()), null)
  assert.equal(h.calls.length, 1)

  const e = 'https://icons.acme.example/r3'
  const f = 'https://cdn.acme.example/r3'
  const k = getter({ [e]: { status: 302, location: f }, [f]: { status: 302, location: 'https://cdn.acme.example/r3b' } })
  assert.equal(await fetchFavicon(e, k.get, newFaviconCache()), null)
  assert.equal(k.calls.length, 2)
})

test('G19 favicons: the real getter sends no header and no cookie, and writes nothing to disk', () => {
  const src = readFileSync(join(import.meta.dirname, 'canvas-extras.ts'), 'utf8')
  assert.doesNotMatch(src, /headers\s*:|[Cc]ookie|setHeader|Authorization/)
  assert.doesNotMatch(src, /writeFile|appendFile|mkdir|createWriteStream/)
  assert.match(src, /from 'node:https'/)
})
