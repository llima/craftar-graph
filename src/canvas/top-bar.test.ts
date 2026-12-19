import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CSS } from './styles'

test('the top bar\'s five icons stand in one group, one step apart', () => {
  const app = readFileSync(join(import.meta.dirname, 'app.ts'), 'utf8')
  const group = app.slice(app.indexOf('<nav class="navs">'), app.indexOf('</nav>'))
  assert.deepEqual([...group.matchAll(/class="ibtn" id="(\w+)"/g)].map((m) => m[1]), ['navAccounts', 'navGroups', 'navTokens', 'fit', 'refresh'])
  assert.match(CSS, /\.navs \{ display: flex; gap: 4px; margin-left: auto; \}/)
})
