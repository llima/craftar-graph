import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const m = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'orca-plugin.json'), 'utf8'))

test('the manifest asks for exactly six capabilities: storage:own for Today only, since 0.9.4 (terminal:send for spec 64 G14)', () => {
  assert.deepEqual(m.capabilities.map((c: { kind: string }) => c.kind).sort(),
    ['agent:read', 'history:read', 'settings:own', 'storage:own', 'terminal:send', 'workspace:read'])
})

test('id, profile, floor, one editor, no hook, and not Swarm Graph\'s key', () => {
  assert.equal(m.id, 'craftar-graph')
  assert.equal(m.execution, 'trusted-worker')
  assert.equal(m.engines.orca, '>=1.4.312')
  assert.equal(m.contributes.customEditors.length, 1)
  assert.equal(m.contributes.hooks, undefined)
  assert.equal(m.contributes.panels.length, 1)
  assert.equal(m.contributes.panels[0].ui, 'html')
  for (const k of m.contributes.keybindings) assert.notEqual(k.key, 'Mod+Shift+G')
  assert.deepEqual(m.contributes.events.map((e: { on: string }) => e.on).sort(),
    ['agent.status.changed', 'workspace.created', 'workspace.removed'])
})

test('the settings are these eight, with their defaults', () => {
  const s = Object.fromEntries(m.contributes.settings.map((x: { key: string }) => [x.key, x]))
  assert.deepEqual(Object.keys(s).sort(),
    ['craftarRuns', 'craftarRunsDir', 'orcaCli', 'pricePerMillion', 'refreshSeconds', 'stuckIdleMinutes', 'stuckLoopRepeats', 'stuckPermissionMinutes'])
  assert.equal(s.refreshSeconds.default, 20)
  assert.equal(s.refreshSeconds.minimum, 10)
  assert.equal(s.refreshSeconds.maximum, 600)
  assert.equal(s.craftarRuns.default, true)
  assert.equal(s.craftarRunsDir.default, '~/.local/share/*/orchestration/runs')
  assert.equal(s.orcaCli.default, '')
  assert.equal(s.pricePerMillion.default, '')
})

test('the description fits Orca\'s store, which cuts it at 300 characters, and says what to know before installing', () => {
  assert.ok(m.description.length <= 300, String(m.description.length))
  assert.match(m.description, /\.$/)
  assert.match(m.description, /Send answer presses Esc in that agent's terminal and then sends a message\./)
  assert.match(m.description, /Open Canvas can create one empty \.cgcanvas file/)
  assert.match(m.description, /Close terminal ends an agent's terminal after you confirm\./)
})
