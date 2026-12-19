import { test } from 'orca/testing'
import assert from 'node:assert/strict'
import { formatResetTime } from './view'

test('reset times are local hours and minutes under a day, outside UTC too', () => {
  const before = process.env.TZ
  process.env.TZ = 'America/Sao_Paulo'
  try {
    const now = Date.UTC(2026, 11, 18, 12, 0, 0)
    const at = Date.UTC(2026, 11, 18, 15, 30, 0)
    assert.equal(formatResetTime(at, now), '12:30')
  } finally {
    if (before === undefined) delete process.env.TZ
    else process.env.TZ = before
  }
})
