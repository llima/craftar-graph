import { test } from 'orca/testing'
import assert from 'node:assert/strict'
import { nonJsonAt, orcaJson } from './json-answer'
import { nonJsonPath } from '../test-support/orca-json'

test('a value Orca would refuse is logged by field names only and sent as JSON', () => {
  const lines: string[] = []
  const out = orcaJson({ today: undefined, cost: { total: NaN }, tree: { agents: { 'acme-secret-id': { tokens: Infinity } } } }, (l) => lines.push(l), 'graph.snapshot')
  assert.equal(nonJsonPath(out), null)
  assert.deepEqual(out, { cost: { total: null }, tree: { agents: { 'acme-secret-id': { tokens: null } } } })
  assert.equal(lines.length, 1)
  assert.ok(lines[0].startsWith('graph.snapshot: a value Orca would refuse at $.today'))
  assert.equal(nonJsonAt({ tree: { agents: { 'acme-secret-id': { n: NaN } } } }), '$.tree.agents.*.n (NaN)')
})

test('a JSON answer passes unchanged and logs nothing', () => {
  const lines: string[] = []
  const a = { tree: { projects: [], agents: {} }, at: 1, error: null, today: null }
  assert.equal(orcaJson(a, (l) => lines.push(l), 'graph.snapshot'), a)
  assert.deepEqual(lines, [])
})
