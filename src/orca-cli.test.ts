import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterEach } from 'orca/testing'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { findOrcaCli, orcaCliName } from './orca-cli'

afterEach(removeTempDirs)
const posix = { skip: process.platform === 'win32' }

function fakeBin(dir: string, name: string): string {
  const p = join(dir, name)
  writeFileSync(p, '#!/bin/sh\nexit 0\n')
  chmodSync(p, 0o755)
  return p
}

test('the Orca CLI is orca-ide on Linux and orca elsewhere', () => {
  assert.equal(orcaCliName('linux'), 'orca-ide')
  assert.equal(orcaCliName('darwin'), 'orca')
  assert.equal(orcaCliName('win32'), 'orca')
})

test('the CLI is found on an absolute PATH entry only, never a relative one', posix, () => {
  const abs = tempDir()
  const bin = fakeBin(abs, 'orca-ide')
  assert.equal(findOrcaCli('', `relative-dir:${abs}`, 'linux'), bin)
  assert.equal(findOrcaCli('', 'relative-dir:.', 'linux'), null)
})

test('a configured absolute path wins; a relative one is refused', posix, () => {
  const abs = tempDir()
  const mine = fakeBin(abs, 'my-orca')
  const other = tempDir()
  fakeBin(other, 'orca-ide')
  assert.equal(findOrcaCli(mine, other, 'linux'), mine)
  assert.equal(findOrcaCli('my-orca', other, 'linux'), null)
})
