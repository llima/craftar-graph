import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detectStuck, stuckSettings, stuckText, STUCK_DEFAULTS } from './stuck'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

const now = 1_800_000_000_000
const MIN = 60_000
function one(raw: Parameters<typeof agent>[0]) {
  const t = buildTree({ worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', ...raw })] })], terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [] })
  return t.agents['tA:l']
}

test('stuck: idle and permission only, from worktree ps, with SG defaults and clamps', () => {
  assert.deepEqual(STUCK_DEFAULTS, { idleMin: 30, permissionMin: 10, loopRepeats: 4 })
  assert.deepEqual(stuckSettings({ stuckIdleMinutes: 1, stuckPermissionMinutes: 9999 }), { idleMin: 5, permissionMin: 600, loopRepeats: 4 })
  assert.deepEqual(detectStuck(one({ state: 'working', updatedAt: now - 45 * MIN }), now, STUCK_DEFAULTS), { kind: 'idle', minutes: 45 })
  assert.equal(detectStuck(one({ state: 'working', updatedAt: now - 5 * MIN }), now, STUCK_DEFAULTS), null)
  assert.equal(detectStuck(one({ state: 'working', workingMode: 'monitoring', updatedAt: now - 90 * MIN }), now, STUCK_DEFAULTS), null)
  assert.deepEqual(detectStuck(one({ state: 'waiting', toolName: 'Bash', stateStartedAt: now - 12 * MIN }), now, STUCK_DEFAULTS), { kind: 'permission', minutes: 12 })
  assert.equal(detectStuck(one({ state: 'waiting', stateStartedAt: now - 60 * MIN }), now, STUCK_DEFAULTS), null)
  assert.equal(detectStuck(one({ state: 'done', updatedAt: now - 600 * MIN }), now, STUCK_DEFAULTS), null)
  assert.match(stuckText({ kind: 'idle', minutes: 45 }), /^no activity for 45 min$/)
  assert.match(stuckText({ kind: 'permission', minutes: 12 }), /permission request/)
})
