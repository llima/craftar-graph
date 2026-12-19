import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newTodayMemory, noteStates, todayEntries } from './today'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

const now = 1_800_000_000_000
const tree = (state: string) => buildTree({
  worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme', state })] })],
  terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [],
})
test('Today: an agent that finished and waits again has both entries: one is the past, one is now', () => {
  const mem = newTodayMemory(now - 3_600_000)
  noteStates(mem, tree('working'), now - 600_000)
  noteStates(mem, tree('done'), now - 300_000)
  const t = tree('waiting')
  noteStates(mem, t, now)
  assert.deepEqual(todayEntries({ tree: t, mem, accounts: [], now }).map((e) => e.kind).sort(), ['done', 'waiting'])
})
