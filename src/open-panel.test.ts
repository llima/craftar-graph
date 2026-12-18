import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertAllowed, ownPluginKey, setOwnPluginKey } from './sources'

test('the plugin key comes from its own install folder, else the development key', () => {
  const hash = 'a'.repeat(64)
  assert.equal(ownPluginKey(`/home/acme/.config/orca/plugins/llima.craftar-graph/${hash}/src/worker.ts`), 'llima.craftar-graph')
  assert.equal(ownPluginKey('/home/acme/src/craftar-graph/src/worker.ts'), 'local.craftar-graph')
  assert.equal(ownPluginKey(`/home/acme/.config/orca/plugins/acme.other-plugin/${hash}/src/worker.ts`), 'local.craftar-graph')
})

test('only plugin open of its own key and its own panel is allowed', () => {
  setOwnPluginKey('llima.craftar-graph')
  assert.doesNotThrow(() => assertAllowed(['plugin', 'open', 'llima.craftar-graph', '--panel', 'tree']))
  for (const args of [
    ['plugin', 'open', 'local.craftar-graph', '--panel', 'tree'],
    ['plugin', 'open', 'purp1le.swarm-graph', '--panel', 'who'],
    ['plugin', 'open', 'llima.craftar-graph', '--panel', 'other'],
    ['plugin', 'open', 'llima.craftar-graph'],
    ['plugin', 'open', 'llima.craftar-graph', '--editor', 'x.swarm'],
    ['plugin', 'open', 'llima.craftar-graph', '--panel', 'tree', '--environment', 'x'],
    ['plugin', 'install', 'llima.craftar-graph'],
    ['plugin', 'enable', 'llima.craftar-graph'],
  ]) assert.throws(() => assertAllowed(args), /not allowed/, args.join(' '))
  assert.throws(() => setOwnPluginKey('purp1le.swarm-graph'))
  setOwnPluginKey('local.craftar-graph')
})
