import { test } from 'node:test'
import { afterEach, mockHost, mountWorker } from 'orca/testing'
import assert from 'node:assert/strict'
import * as main from './worker'
import { gitAllowed, type GitRunner } from './git'
import { worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
const cli: string[][] = []
const git: { cwd: string; args: string[] }[] = []
main.setCliRunnerForTests(async (args) => {
  cli.push(args)
  if (args[0] === 'worktree') return { worktrees: [{ ...worktree({ path: process.cwd(), repo: 'acme-shop' }), hostId: 'local' }] }
  return {}
})
main.setGitRunnerForTests((allowed): GitRunner => async (cwd, args) => {
  assert.ok(gitAllowed(args))
  assert.ok(allowed.has(cwd), cwd)
  git.push({ cwd, args: [...args] })
  if (args[0] === 'worktree') return { code: 0, out: `worktree ${process.cwd()}\0HEAD a\0branch refs/heads/main\0\0` }
  return { code: 0, out: args[0] === 'rev-list' ? '0\n' : '' }
})
afterEach(() => { cli.length = 0; git.length = 0 })

test('git runs only when the panel asks for the Worktrees tab, never on the snapshot reads', async () => {
  const w = await mountWorker(main, { host: mockHost() })
  await w.request('graph.snapshot', { fresh: true, watching: true, opened: true })
  assert.equal(git.length, 0, 'the snapshot reads no git')
  const view = (await w.request('graph.worktrees', {})) as { rows: { group: string; inOrca: boolean }[] }
  assert.equal(view.rows.length, 1)
  assert.equal(view.rows[0].inOrca, true)
  assert.ok(git.length > 0)
  assert.ok(cli.some((c) => c[0] === 'worktree' && c[1] === 'ps'))
  await w.deactivate()
})

test('two presses at once share one read', async () => {
  const w = await mountWorker(main, { host: mockHost() })
  await Promise.all([w.request('graph.worktrees', {}), w.request('graph.worktrees', {})])
  assert.equal(git.filter((c) => c.args[0] === 'worktree').length, 1)
  await w.deactivate()
})
