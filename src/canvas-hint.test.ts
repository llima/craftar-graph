import { assert, test } from 'orca/testing'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { STRINGS } from './strings'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

test('G13: the panel says where the Canvas opens, through the dictionary', () => {
  assert.equal(STRINGS['cg.canvasHint'], "The Canvas also opens from Orca's + menu or the command palette: Craftar Graph Canvas.")
  assert.ok(readFileSync(join(ROOT, 'src/panel.tsx'), 'utf8').includes("t('cg.canvasHint')"))
})
