import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const DIR = join(ROOT, '.github', 'workflows')

test('the only workflow is ci.yml, and it runs the four gates with read-only rights', () => {
  assert.ok(existsSync(join(DIR, 'ci.yml')))
  assert.deepEqual(readdirSync(DIR), ['ci.yml'])
  const y = readFileSync(join(DIR, 'ci.yml'), 'utf8')
  assert.match(y, /^permissions:\n  contents: read$/m)
  for (const gate of ['orca-ide plugin validate .', 'orca-ide plugin check .', 'orca-ide plugin test .', './node_modules/.bin/tsc -p .']) {
    assert.ok(y.includes(gate), gate)
  }
  assert.match(y, /ORCA_VERSION: 1\.4\.312$/m)
  assert.match(y, /ORCA_DEB_SHA256: [0-9a-f]{64}$/m)
  assert.match(y, /sha256sum -c -/)
  assert.match(y, /cancel-in-progress: \$\{\{ github\.ref != 'refs\/heads\/main' \}\}/)
})

test('no secret, no write right, no release, and every action pinned by a full SHA', () => {
  const y = readFileSync(join(DIR, 'ci.yml'), 'utf8')
  assert.doesNotMatch(y, /secrets\./)
  assert.doesNotMatch(y, /: write\b/)
  assert.doesNotMatch(y, /\b(release|workflow_run|gh release|git tag|git push)\b/)
  const uses = [...y.matchAll(/uses: ([^\s#]+)/g)].map((m) => m[1])
  assert.ok(uses.length >= 2)
  for (const u of uses) assert.match(u, /@[0-9a-f]{40}$/, u)
  assert.match(y, /persist-credentials: false/)
})
