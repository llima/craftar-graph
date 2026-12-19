import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
// Files ported from Swarm Graph: each keeps purp1le's notice. Later slices add to this list.
const PORTED = ['src/sources.ts', 'src/console.ts', 'src/model.ts', 'src/worker.ts', 'src/plan.ts', 'src/tokens.ts', 'src/cost.ts', 'src/price.ts', 'src/direction.ts', 'src/accounts.ts', 'src/forecast.ts', 'src/git.ts', 'src/cleanup.ts', 'src/stuck.ts', 'src/agy.ts', 'src/today.ts', 'src/types.ts', 'src/i18n.ts', 'src/strings.ts', 'src/canvas-console.ts', 'src/canvas/styles.ts', 'src/canvas/icons.ts', 'src/views.ts', 'src/canvas/model.ts', 'src/canvas/render.ts', 'src/canvas/drawer.ts', 'src/canvas/app.ts', 'src/canvas/main.ts', 'src/canvas/dock.ts', 'src/canvas/dock-styles.ts', 'src/canvas/dock-views.ts']

function files(dir: string): string[] {
  const out: string[] = []
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n === '.orca' || n === '.git') continue
    const p = join(dir, n)
    if (statSync(p).isDirectory()) out.push(...files(p))
    else out.push(p)
  }
  return out
}
const code = files(join(ROOT, 'src')).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))

test('no dash in any file of the repository we write', () => {
  const offenders = files(ROOT)
    .filter((f) => /\.(ts|tsx|json|md)$/.test(f) || f.endsWith('LICENSE'))
    .filter((f) => !f.endsWith('package-lock.json'))
    .filter((f) => /[\u2013\u2014]/.test(readFileSync(f, 'utf8')))
    .map((f) => relative(ROOT, f))
  assert.deepEqual(offenders, [])
})

test('every ported file keeps purp1le\'s notice', () => {
  for (const f of PORTED) {
    const head = readFileSync(join(ROOT, f), 'utf8').split('\n').slice(0, 8).join('\n')
    assert.match(head, /Ported from Swarm Graph 0\.4\.0 by purp1le/, f)
    assert.match(head, /Copyright \(c\) 2026 purp1le/, f)
  }
  const lic = readFileSync(join(ROOT, 'LICENSE'), 'utf8')
  assert.match(lic, /Copyright \(c\) 2026 purp1le/)
  assert.match(lic, /Copyright \(c\) 2026 Luiz Lima/)
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8').split('\n').slice(0, 12).join('\n')
  assert.match(readme, /Swarm Graph/)
  assert.match(readme, /purp1le/)
})

test('no child through a shell, and no network module or call, in the plugin code', () => {
  for (const f of code) {
    const t = readFileSync(f, 'utf8')
    const r = relative(ROOT, f)
    assert.doesNotMatch(t, /shell\s*:\s*true/, r)
    assert.doesNotMatch(t, /\bexecSync\b|\bexec\(|spawnSync\(|from 'node:child_process'.*\bexec\b[,}]/, r)
    // For canvas-extras.ts: only node:https is allowed, no other network module
    if (r === 'src/canvas-extras.ts') {
      assert.doesNotMatch(t, /from '(node:)?(http|net|tls|dgram|http2)'/, r)
    } else {
      assert.doesNotMatch(t, /from '(node:)?(http|https|net|tls|dgram|http2)'/, r)
    }
    assert.doesNotMatch(t, /\bfetch\(|XMLHttpRequest|WebSocket/, r)
  }
})
