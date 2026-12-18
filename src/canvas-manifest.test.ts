import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const m = JSON.parse(readFileSync(join(ROOT, 'orca-plugin.json'), 'utf8'))

test('G13: one custom editor and one + menu entry for the Canvas, on the same extension', () => {
  assert.deepEqual(m.contributes.customEditors, [
    { id: 'canvas', title: 'Craftar Graph Canvas', extensions: ['.cgcanvas'], entry: 'src/canvas/main.ts', frame: 'isolated' },
  ])
  assert.deepEqual(m.contributes.newFiles, [{ id: 'canvas', title: 'Craftar Graph Canvas', extension: '.cgcanvas' }])
})

function files(dir: string): string[] {
  const out: string[] = []
  for (const n of readdirSync(dir)) {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) out.push(...files(p))
    else out.push(p)
  }
  return out
}

test('G13: no plugin code creates or writes a file for the Canvas, or opens an editor or a workspace', () => {
  for (const f of files(join(ROOT, 'src')).filter((x) => /\.tsx?$/.test(x) && !/\.test\.tsx?$/.test(x))) {
    const t = readFileSync(f, 'utf8')
    const r = relative(ROOT, f)
    assert.doesNotMatch(t, /\.cgcanvas/, r)
    assert.doesNotMatch(t, /writeFile|appendFile|mkdir|createWriteStream|copyFile|rename\(/, r)
    assert.doesNotMatch(t, /'editor\.open'|'workspace\.open'|"editor\.open"|"workspace\.open"/, r)
  }
})
