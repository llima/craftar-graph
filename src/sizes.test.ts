import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { linkSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { formatBytes, groupSize, sizeOf } from './sizes'
import { removeTempDirs, tempDir } from '../test-support/tmp'

afterEach(removeTempDirs)
const fill = (p: string, kb: number) => writeFileSync(p, Buffer.alloc(kb * 1024, 97))

test('sizes: units B, KB, MB, GB, one decimal, base 1024', () => {
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(1536), '1.5 KB')
  assert.equal(formatBytes(340.2 * 1024 * 1024), '340.2 MB')
  assert.equal(formatBytes(1.25 * 1024 ** 3), '1.3 GB')
  assert.equal(formatBytes(3 * 1024 ** 4), '3072.0 GB')
})

test('sizes: a group sums its rows, and says at least when one was cut or is not read yet', () => {
  assert.equal(groupSize([{ bytes: 1024, cut: false }, { bytes: 1024, cut: false }]), '2.0 KB')
  assert.equal(groupSize([{ bytes: 1024, cut: true }, { bytes: 1024, cut: false }]), 'at least 2.0 KB')
  assert.equal(groupSize([{ bytes: 1024, cut: false }, null]), null)
  assert.equal(groupSize([]), '0 B')
})

test('sizes: blocks of every entry under the folder, a hard link once, a link never followed, node_modules said', async () => {
  const root = tempDir()
  mkdirSync(join(root, 'src'))
  fill(join(root, 'src', 'a.txt'), 64)
  const base = await sizeOf(root, { skip: [] })
  assert.ok(base.bytes >= 64 * 1024, String(base.bytes))
  assert.equal(base.cut, false)
  assert.equal(base.nodeModules, false)
  linkSync(join(root, 'src', 'a.txt'), join(root, 'src', 'b.txt'))
  const outside = tempDir()
  fill(join(outside, 'big.bin'), 2048)
  symlinkSync(outside, join(root, 'out'))
  symlinkSync(join(outside, 'big.bin'), join(root, 'big'))
  const after = await sizeOf(root, { skip: [] })
  assert.ok(after.bytes < base.bytes + 64 * 1024, `the hard link is counted once and no link is followed: ${base.bytes} then ${after.bytes}`)
  mkdirSync(join(root, 'node_modules', 'x'), { recursive: true })
  fill(join(root, 'node_modules', 'x', 'i.js'), 32)
  const nm = await sizeOf(root, { skip: [] })
  assert.equal(nm.nodeModules, true)
  assert.ok(nm.bytes >= after.bytes + 32 * 1024)
})

test('sizes: the folders it is told to skip (a main checkout\'s .git, a worktree inside it) are not counted', async () => {
  const root = tempDir()
  fill(join(root, 'readme'), 4)
  mkdirSync(join(root, '.git'))
  fill(join(root, '.git', 'pack'), 512)
  mkdirSync(join(root, '.worktrees', 'feat', 'a'), { recursive: true })
  fill(join(root, '.worktrees', 'feat', 'a', 'f'), 512)
  const all = await sizeOf(root, { skip: [] })
  const kept = await sizeOf(root, { skip: [join(root, '.git'), join(root, '.worktrees', 'feat', 'a')] })
  assert.ok(all.bytes - kept.bytes >= 1024 * 1024, `${all.bytes} then ${kept.bytes}`)
})

test('sizes: past the entry cap or the time limit it stops and says the size is at least that', async () => {
  const root = tempDir()
  for (let i = 0; i < 30; i++) fill(join(root, `f${i}`), 4)
  const few = await sizeOf(root, { skip: [], maxEntries: 10 })
  assert.equal(few.cut, true)
  let t = 0
  const slow = await sizeOf(root, { skip: [], maxMs: 5, clock: () => (t += 10) })
  assert.equal(slow.cut, true)
  const whole = await sizeOf(root, { skip: [] })
  assert.equal(whole.cut, false)
  assert.ok(few.bytes < whole.bytes)
})

test('sizes: a folder that is gone or cannot be read is 0, never a crash', async () => {
  const r = await sizeOf(join(tempDir(), 'gone'), { skip: [] })
  assert.deepEqual(r, { bytes: 0, cut: false, nodeModules: false })
})

test('sizes: the module lists folders and reads entries\' metadata only; it opens no file', () => {
  const src = readFileSync(new URL('./sizes.ts', import.meta.url), 'utf8')
  assert.ok(!/\b(readFile|open|createReadStream|realpath|stat\(|statSync|readlink|exec|spawn)\b/.test(src.replace(/\/\/.*$/gm, '').replace(/lstat/g, '')), 'only readdir and lstat')
  assert.match(src, /readdir/)
  assert.match(src, /lstat/)
})

test('review: a skip path written another way (a doubled or trailing separator, a dot) still matches', async () => {
  const root = tempDir()
  mkdirSync(join(root, '.worktrees', 'feat', 'a'), { recursive: true })
  fill(join(root, '.worktrees', 'feat', 'a', 'f'), 512)
  const all = await sizeOf(root, { skip: [] })
  const kept = await sizeOf(root, { skip: [root + '/.worktrees//feat/./a/'] })
  assert.ok(all.bytes - kept.bytes >= 512 * 1024, `${all.bytes} then ${kept.bytes}`)
})
