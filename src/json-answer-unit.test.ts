import { test } from 'orca/testing'
import assert from 'node:assert/strict'
import { nonJsonAt, orcaJson } from './json-answer'
import { nonJsonPath } from '../test-support/orca-json'

test('a value Orca would refuse is logged by its top-level field and kind only, once, and sent as JSON', () => {
  const lines: string[] = []
  const answer = { cost: { total: NaN }, tree: { agents: { 'acme-secret-id': { title: 'acme-portal', tokens: Infinity } } }, today: undefined }
  const out = orcaJson(answer, (l) => lines.push(l), 'graph.snapshot')
  orcaJson(answer, (l) => lines.push(l), 'graph.snapshot')
  assert.equal(nonJsonPath(out), null)
  assert.deepEqual(out, { cost: { total: null }, tree: { agents: { 'acme-secret-id': { title: 'acme-portal', tokens: null } } } })
  assert.deepEqual(lines, ['graph.snapshot: a value Orca would refuse in $.cost (NaN), sent as JSON'])
  assert.equal(nonJsonAt({ tree: { agents: { 'acme-secret-id': { n: NaN } } } }), '$.tree (NaN)')
  assert.equal(nonJsonAt({ logs: { 'acme-portal': [{ at: undefined }] } }), '$.logs (undefined)')
  for (const l of lines) for (const x of ['acme-secret-id', 'acme-portal']) assert.ok(!l.includes(x), x)
})

test('a JSON answer passes unchanged and logs nothing', () => {
  const lines: string[] = []
  const a = { tree: { projects: [], agents: {} }, at: 1, error: null, today: null }
  assert.equal(orcaJson(a, (l) => lines.push(l), 'graph.snapshot'), a)
  assert.deepEqual(lines, [])
})
