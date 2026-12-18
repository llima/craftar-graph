import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectAccounts, fingerprint } from './accounts'

const T0 = 1_800_000_000_000
const RAW = {
  claude: { activeAccountId: 'acc-1-aaaa1111', accounts: [
    { id: 'acc-1-aaaa1111', email: 'ops@acme.example', organizationName: 'Acme Studio', planType: 'max_5x' },
    { id: 'acc-2-bbbb2222', email: 'dev@acme.example', organizationName: "dev@acme.example's Organization" },
  ] },
  codex: { accounts: [], activeAccountId: null, systemDefault: { hasAuth: true } },
  inactiveClaudeAccounts: [{ accountId: 'acc-2-bbbb2222', rateLimits: { planType: 'max_20x' } }],
  rateLimits: {
    claude: { provider: 'claude', session: { usedPercent: 36, windowMinutes: 300, resetsAt: T0 + 3 * 3600_000 }, weekly: { usedPercent: 11, windowMinutes: 10080, resetsAt: T0 + 5 * 86400_000 }, updatedAt: T0, error: null, status: 'ok', planType: 'max_5x' },
    codex: { provider: 'codex', session: null, weekly: { usedPercent: 100, windowMinutes: 10080, resetsAt: T0 + 4 * 86400_000 }, updatedAt: T0, error: null, status: 'ok', planType: 'promax' },
  },
}

test('Account: the account as a short hash with its windows, never an address, an id or an organization', () => {
  const list = collectAccounts(RAW)
  const text = JSON.stringify(list)
  for (const secret of ['ops@acme.example', 'dev@acme.example', 'acc-1-aaaa1111', 'acc-2-bbbb2222', 'Acme Studio', '@']) {
    assert.ok(!text.includes(secret), secret)
  }
  const active = list.find((a) => a.provider === 'claude' && a.active)!
  assert.equal(active.key, fingerprint('claude', 'ops@acme.example'))
  assert.match(active.key, /^[0-9a-f]{12}$/)
  assert.equal(active.label, `Claude ${active.key.slice(0, 6)}, max_5x`)
  assert.deepEqual(active.windows.map((w) => [w.label, w.used]), [['Session', 36], ['Week', 11]])
})
