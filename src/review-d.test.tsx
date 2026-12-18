import { test } from 'orca/testing'
import assert from 'node:assert/strict'
import { formatResetTime } from './view'

test('reset times are local hours and minutes under a day', () => {
  const now = Date.now()
  const at = now + 3 * 3_600_000
  const d = new Date(at)
  assert.equal(formatResetTime(at, now), `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
})
