import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterEach } from 'orca/testing'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { expandHome, nodeRunFs, readRunHandles, type RunFs } from './runs'

afterEach(removeTempDirs)

function scratchRuns(): string {
  const root = tempDir()
  const run = join(root, '2026-12-17-acme')
  mkdirSync(run)
  writeFileSync(join(run, 'coordinator.handle'), 'term_c\n')
  writeFileSync(join(run, 'agent-2.handle'), 'term_a2\n')
  writeFileSync(join(run, 'agent-10.handle'), 'term_a10\n')
  writeFileSync(join(run, 'agent-1.handle'), 'term_a1\n')
  writeFileSync(join(run, 'agent-1-brief.md'), 'secret brief')
  writeFileSync(join(run, 'agent-1-report.md'), 'secret report')
  writeFileSync(join(run, 'overall-state.md'), 'secret state')
  writeFileSync(join(run, 'agent-3.seen'), 'x')
  writeFileSync(join(run, 'agent-4.handle'), 'not a handle; rm -rf /')
  mkdirSync(join(root, 'empty-run'))
  return root
}

test('criterion 12: the adapter opens only coordinator.handle and agent-<N>.handle', () => {
  const root = scratchRuns()
  const opened: string[] = []
  const spy: RunFs = { ...nodeRunFs, readFile: (p) => { opened.push(p); return nodeRunFs.readFile(p) } }
  const runs = readRunHandles(root, spy)
  assert.deepEqual(runs, [{ dir: join(root, '2026-12-17-acme'), run: '2026-12-17-acme', coordinator: 'term_c', coordinatorFile: true, agents: ['term_a1', 'term_a2', 'term_a10'] }])
  assert.deepEqual(opened.map((p) => p.slice(root.length + 1)).sort(), [
    '2026-12-17-acme/agent-1.handle', '2026-12-17-acme/agent-10.handle', '2026-12-17-acme/agent-2.handle',
    '2026-12-17-acme/agent-4.handle', '2026-12-17-acme/coordinator.handle',
  ])
})

test('a missing runs directory is silent', () => {
  assert.deepEqual(readRunHandles(join(tempDir(), 'nope')), [])
})

test('~ expands to the home folder', () => {
  assert.equal(expandHome('~/.local/share/craftar/orchestration/runs', '/home/acme'), '/home/acme/.local/share/craftar/orchestration/runs')
  assert.equal(expandHome('/abs', '/home/acme'), '/abs')
})
