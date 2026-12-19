import assert from 'node:assert/strict'
import { test } from 'node:test'
import { headerOf } from './model'
import { lineHtml } from './render'
import { canvasErrorText } from './app-text'
import type { CanvasSnapshot } from '../canvas-types'

const H = 3_600_000

function snap(now: number): CanvasSnapshot {
  return {
    tree: { projects: [], agents: {} }, at: now, error: null, tokensToday: { total: null, since: null },
    accounts: {
      list: [{ key: 'k', provider: 'claude', label: 'Claude', active: true, plan: null, windows: [{ label: 'week', used: 58, resetsAt: now + 68 * H }], note: null }],
      forecast: { rows: [{ key: 'k', provider: 'claude', label: 'Claude', active: true, main: 0, windows: [{ label: 'week', used: 58, resetsAt: now + 68 * H, ratePerHour: 2, learnMin: 0, exhaustAt: now + 18 * H + 60_000, beforeReset: true, hint: false }] }], hintMinutes: 15, at: now },
      error: null,
    },
    cost: { workspaces: [], tasks: [], price: null, money: {}, note: null, error: null },
    logs: {}, extras: { bots: [], projects: {}, tokens: {} }, today: null,
  } as unknown as CanvasSnapshot
}

test('G16: the busiest window says when it runs out at this pace, from the forecast rows', () => {
  const h = headerOf(snap(Date.now()))
  assert.equal(h.busiest?.runsOut, 'in ~18 h')
})

test('G16: a window that lasts past its reset has no runs out', () => {
  const s = snap(Date.now())
  ;(s.accounts.forecast as unknown as { rows: { windows: { beforeReset: boolean }[] }[] }).rows[0].windows[0].beforeReset = false
  assert.equal(headerOf(s).busiest?.runsOut, null)
})

test('G15: a shell line shows its command, as the mockup draws it; other tools show the mockup mark', () => {
  assert.equal(lineHtml({ k: 'tool', t: 'Bash', d: 'npm test -- acme' }), '<div class="ln tool run"><b>$</b><span>npm test -- acme</span></div>')
  assert.equal(lineHtml({ k: 'tool', t: 'Bash' }), '<div class="ln tool run"><b>$</b><span>Bash</span></div>')
  assert.equal(lineHtml({ k: 'tool', t: 'Read', d: 'src/acme.ts', n: 2 }), '<div class="ln tool run"><b>\u25b8</b><span><em>Read</em> src/acme.ts</span><i>\u00d72</i></div>')
})

test('a failed read is said masked, as text', () => {
  assert.equal(canvasErrorText(null), null)
  assert.equal(canvasErrorText('orca-ide not found'), 'Could not read Orca: orca-ide not found')
  assert.ok(!(canvasErrorText(new Error('denied for ops@acme.example')) ?? '').includes('ops@acme.example'))
})

test('a reset less than an hour away is said in minutes, never as 0 h', () => {
  const s = snap(Date.now())
  s.accounts.list[0].windows[0].resetsAt = Date.now() + 40 * 60_000 + 5_000
  assert.equal(headerOf(s).busiest?.resets, '40 min')
  s.accounts.list[0].windows[0].resetsAt = Date.now() + 20_000
  assert.equal(headerOf(s).busiest?.resets, '1 min')
})
