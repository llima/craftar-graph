// Every place that cuts a path: on Windows both separators end a folder, elsewhere a backslash is part of a name.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterEach } from 'orca/testing'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { shortPath } from './console'
import { fileName, readDirection } from './direction'
import { expandHome } from './runs'
import { ownPluginKey } from './sources'

afterEach(removeTempDirs)

test('a plan shows its file name, not its folders, for either separator', () => {
  const cases = ['C:\\Users\\acme\\plan.md', 'C:/Users/acme/plan.md', 'C:\\Users/acme\\docs/plan.md', 'C:/Users/acme\\plan.md', 'C:\\Users\\acme\\plan.md\\', 'C:\\plan.md', 'C:plan.md', '\\\\acme-srv\\docs\\plan.md']
  for (const p of cases) assert.equal(fileName(p, 'win32'), 'plan.md', p)
  // A drive root has no name: nothing of the path is shown in its place.
  for (const p of ['C:\\', 'C:/']) assert.equal(fileName(p, 'win32'), '', p)
})

test('off Windows a backslash is part of the name', () => {
  for (const os of ['linux', 'darwin'] as const) {
    assert.equal(fileName('/home/acme/a\\b.md', os), 'a\\b.md')
    assert.equal(fileName('/home/acme/plan.md/', os), 'plan.md')
  }
})

test('Direction hands the panel and the Canvas no folder of a Windows plan path', { skip: process.platform === 'win32' }, () => {
  // Off Windows the whole Windows path can be one file name, so the real read runs on it.
  const f = join(tempDir(), 'C:\\Users\\acme\\plan.md')
  writeFileSync(f, 'Goal: ship acme\n')
  const [p] = readDirection(f, 'win32').plans
  assert.deepEqual([p.file, p.title, p.goal], ['plan.md', 'plan.md', 'ship acme'])
  assert.equal(readDirection(f, 'linux').plans[0].file, 'C:\\Users\\acme\\plan.md')
})

test('~\\ is the home folder on Windows only', () => {
  assert.equal(expandHome('~\\plans\\a.md', 'C:\\Users\\acme', 'win32'), 'C:\\Users\\acme\\plans\\a.md')
  assert.equal(expandHome('~/plans/a.md', 'C:\\Users\\acme', 'win32'), 'C:\\Users\\acme/plans/a.md')
  assert.equal(expandHome('~\\plans', '/home/acme', 'linux'), '~\\plans')
})

test('the plugin reads its own key from a Windows install path', () => {
  const hash = 'a'.repeat(64)
  assert.equal(ownPluginKey(`C:\\Users\\acme\\AppData\\Roaming\\orca\\plugins\\llima.craftar-graph\\${hash}\\src\\worker.ts`), 'llima.craftar-graph')
  assert.equal(ownPluginKey(`C:\\Users\\acme/orca\\plugins/llima.craftar-graph\\${hash}/src\\worker.ts`), 'llima.craftar-graph')
  assert.equal(ownPluginKey('C:\\src\\craftar-graph\\src\\worker.ts'), 'local.craftar-graph')
})

test('a path cut at the home folder shows no user name on Windows, for either separator', () => {
  for (const os of ['win32', 'linux'] as const) assert.equal(shortPath('…/acme/.claude/x.md', os), '~/.claude/x.md')
  assert.equal(shortPath('…\\acme\\.claude\\x.md', 'win32'), '~/.claude\\x.md')
})

test('a home folder on a WSL or network share shows no user name on Windows', () => {
  assert.equal(shortPath('\\\\wsl.localhost\\Ubuntu\\home\\acme\\p\\x.ts', 'win32'), '\\\\wsl.localhost\\Ubuntu~\\p\\x.ts')
  assert.equal(shortPath('Read \\\\wsl$\\Ubuntu\\home/acme\\x', 'win32'), 'Read \\\\wsl$\\Ubuntu~\\x')
  assert.equal(shortPath('\\\\acme-srv\\Users\\acme\\x', 'win32'), '\\\\acme-srv~\\x')
  for (const os of ['win32', 'linux'] as const) {
    assert.equal(shortPath('C:\\Users\\acme\\x and C:/Users/acme/y', os), '~\\x and ~/y')
    assert.equal(shortPath('/home/acme/x and /Users/acme/y', os), '~/x and ~/y')
  }
})

test('off Windows the shortened text is what it was: a backslash is part of a name', () => {
  assert.equal(shortPath('…/a\\b/.x', 'linux'), '~/.x')
  for (const s of ['…\\n\\.foo bar', 's/\\home\\x/y/']) assert.equal(shortPath(s, 'linux'), s)
})
