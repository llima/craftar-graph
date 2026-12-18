import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import * as panel from './panel'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'
import { buildTree } from './model'
import { collectAccounts } from './accounts'

let view: TestPanel | undefined
afterEach(() => view?.unmount())

const T0 = Date.now()
const tree = buildTree({
  worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme' })] })],
  terminals: [terminal('term_a', 'tA', 'l')], dispatches: [], runs: [],
})
const accounts = collectAccounts({
  claude: { activeAccountId: 'acc-1', accounts: [{ id: 'acc-1', email: 'ops@acme.example', planType: 'max_5x' }] },
  rateLimits: { claude: { provider: 'claude', session: { usedPercent: 36, windowMinutes: 300, resetsAt: T0 + 3 * 3600_000 }, weekly: { usedPercent: 11, windowMinutes: 10080, resetsAt: T0 + 5 * 86400_000 }, updatedAt: T0, error: null, status: 'ok', planType: 'max_5x' } },
})

test('Direction items, limit windows and every section line are drawn, with no row Orca drops', async () => {
  const host = mockHost({
    requests: {
      'graph.snapshot': () => ({
        tree, at: T0, error: null,
        direction: { path: '/home/acme/plan.md', error: null, plans: [{ file: 'plan.md', title: 'Acme rollout', goal: 'ship acme', items: ['build the portal', 'deploy the portal'], updatedAt: T0 }] },
        cost: { workspaces: [], tasks: [], price: null, money: {}, error: null },
        tokensToday: { total: null, since: null },
        accounts: { list: accounts, forecast: null, error: null },
      }),
      'graph.collapsed.get': () => ({}),
      'graph.collapsed.set': () => ({ ok: true }),
      'graph.cleanup.scan': () => ({ rows: [], at: T0, error: null }),
      'graph.open': () => ({ ok: true }),
    } as never,
  })
  view = await mount(panel, { host })
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.ok(view.find({ text: /build the portal/ }), 'plan item 1')
  assert.ok(view.find({ text: /deploy the portal/ }), 'plan item 2')
  assert.ok(view.find({ text: /64% left/ }), 'session window')
  assert.ok(view.find({ text: /89% left/ }), 'week window')
})
