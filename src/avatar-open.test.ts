import { afterEach, assert, test } from 'orca/testing'
import { mkdirSync, openSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { newAvatarCache, readBotAvatar, setAvatarOpenForTests } from './canvas-extras'
import { removeTempDirs, tempDir } from '../test-support/tmp'

const PNG = Buffer.from('89504e470d0a1a0a', 'hex')
const opened: string[] = []
setAvatarOpenForTests((path, flags) => { opened.push(String(path)); return openSync(path, flags) })
afterEach(async () => { opened.length = 0; await removeTempDirs() })

function bots(): string {
  const home = tempDir()
  const put = (slug: string, size: number | Buffer) => {
    mkdirSync(join(home, '.orca', 'bots', slug), { recursive: true })
    writeFileSync(join(home, '.orca', 'bots', slug, 'avatar.png'), typeof size === 'number' ? Buffer.alloc(size) : size)
  }
  put('acme-desk', PNG)
  writeFileSync(join(home, '.orca', 'bots', 'acme-desk', 'bot.json'), JSON.stringify({ id: 'x1', members: [] }))
  put('acme-big', 256 * 1024 + 1)
  mkdirSync(join(home, '.orca', 'bots', 'acme-link'))
  symlinkSync(join(home, '.orca', 'bots', 'acme-desk', 'avatar.png'), join(home, '.orca', 'bots', 'acme-link', 'avatar.png'))
  return home
}

test('criterion 27: only avatar.png is ever opened, once, and again only when it changes', () => {
  const home = bots()
  const cache = newAvatarCache()
  assert.ok(readBotAvatar(home, 'Acme Desk', cache))
  assert.ok(readBotAvatar(home, 'Acme Desk', cache))
  assert.deepEqual(opened, [join(home, '.orca', 'bots', 'acme-desk', 'avatar.png')])
})

test('criterion 27: a file over 256 KB, a link and an empty slug are never opened', () => {
  const home = bots()
  const cache = newAvatarCache()
  assert.equal(readBotAvatar(home, 'Acme Big', cache), null)
  assert.equal(readBotAvatar(home, 'Acme Big', cache), null)
  assert.equal(readBotAvatar(home, 'Acme Link', cache), null)
  assert.equal(readBotAvatar(home, '!!!', cache), null)
  assert.deepEqual(opened, [])
})
