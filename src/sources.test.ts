import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterEach } from 'orca/testing'
import { removeTempDirs } from '../test-support/tmp'
import { stubOrcaCli } from '../test-support/stub-orca-cli'
import { assertAllowed, makeCliRunner, readWorktrees, switchTerminal } from './sources'

afterEach(removeTempDirs)
const posix = { skip: process.platform === 'win32' }

test('the seven read-only commands and terminal switch pass the allow list', () => {
  for (const args of [
    ['worktree', 'ps', '--limit', '500'],
    ['terminal', 'list', '--limit', '500', '--include-visual-layouts'],
    ['orchestration', 'worker-list', '--full', '--limit', '100'],
    ['account', 'list'],
    ['terminal', 'switch', '--terminal', 'term_acme1'],
    ['repo', 'list'],
    ['bot', 'list'],
  ]) assert.doesNotThrow(() => assertAllowed(args), args.join(' '))
})

test('every other command, flag or handle is refused', () => {
  for (const args of [
    ['agent', 'read', '--id', 'x'],
    ['agent', 'list'],
    ['agent', 'launch', '--agent', 'claude'],
    ['agent', 'send', '--id', 'x', '--text', 'y'],
    ['worktree', 'rm', '--worktree', 'x'],
    ['worktree', 'activate', '--worktree', 'x'],
    ['worktree', 'set', '--display-name', 'x'],
    ['worktree', 'ps', '--environment', 'x'],
    ['worktree', 'ps', '--json'],
    ['orchestration', 'dispatch', '--task', 't', '--to', 'term_acme1'],
    ['orchestration', 'send', '--to', 'term_acme1'],
    ['orchestration', 'run-show', '--id', 'r'],
    ['orchestration', 'inbox'],
    ['orchestration', 'task-list'],
    ['orchestration', 'worker-show'],
    ['terminal', 'send', '--terminal', 'term_acme1', '--text', 'x'],
    ['terminal', 'close', '--terminal', 'term_acme1'],
    ['terminal', 'switch'],
    ['terminal', 'switch', '--terminal', '; touch /tmp/x'],
    ['terminal', 'switch', '--terminal', 'term_acme1', '--environment', 'x'],
    ['account', 'select', '--agent', 'claude', '--account', 'a'],
    ['account', 'list', '--agent', 'claude', '--json'],
    ['workspace', 'cleanup', 'preview'],
    ['workspace', 'cleanup', 'run'],
    ['environment', 'list'],
    ['search', '--query', 'x'],
    ['plugin', 'dev', 'request', 'local.swarm-graph', 'swarm.collect'],
    [],
  ]) assert.throws(() => assertAllowed(args), /not allowed/, args.join(' '))
})

test('a refused command never starts the CLI', posix, async () => {
  const s = stubOrcaCli()
  const run = makeCliRunner(() => s.bin)
  await assert.rejects(run(['worktree', 'rm', '--worktree', 'x'], 1000), /not allowed/)
  assert.deepEqual(s.calls(), [])
})

test('an allowed read runs the CLI with --json appended and returns its result', posix, async () => {
  const doc = { id: 'x', ok: true, result: { worktrees: [{ path: '/home/acme/acme-portal', agents: [] }] } }
  const s = stubOrcaCli({ ps: doc })
  const rows = await readWorktrees(makeCliRunner(() => s.bin))
  assert.deepEqual(rows, doc.result.worktrees)
  assert.deepEqual(s.calls(), ['worktree ps --limit 500 --json'])
})

test('terminal switch passes the handle as one argument and nothing else', posix, async () => {
  const s = stubOrcaCli()
  await switchTerminal(makeCliRunner(() => s.bin), 'term_acme2')
  assert.deepEqual(s.calls(), ['terminal switch --terminal term_acme2 --json'])
})

test('no CLI found is an error, not a guess', async () => {
  await assert.rejects(makeCliRunner(() => null)(['worktree', 'ps'], 1000), /Orca CLI not found/)
})
