import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EventEmitter } from 'node:events'
import { makeHttpsGet, fetchFavicon, newFaviconCache, type HttpGet } from './canvas-extras'

type Call = { url: string; opts: Record<string, unknown> }

function fakeGet(calls: Call[], reply: { status: number; headers: Record<string, string>; chunks: Buffer[] } | 'hang') {
  return (url: string, opts: Record<string, unknown>, cb: (res: EventEmitter & { statusCode: number; headers: Record<string, string> }) => void) => {
    calls.push({ url, opts })
    const req = Object.assign(new EventEmitter(), { destroyed: false, destroy() { this.destroyed = true } })
    if (reply !== 'hang') {
      setImmediate(() => {
        const res = Object.assign(new EventEmitter(), { statusCode: reply.status, headers: reply.headers })
        cb(res)
        for (const c of reply.chunks) res.emit('data', c)
        res.emit('end')
      })
    }
    return req
  }
}

test('G19: the real getter sends no header, no cookie and no agent: its only option is the timeout', async () => {
  const calls: Call[] = []
  const get = makeHttpsGet(fakeGet(calls, { status: 200, headers: { 'content-type': 'image/png' }, chunks: [Buffer.from('png')] }) as never)
  const r = await get('https://icons.acme.example/a.png', { timeoutMs: 5000, maxBytes: 65536 })
  assert.equal(r.status, 200)
  assert.deepEqual(calls.map((c) => [c.url, Object.keys(c.opts).sort()]), [['https://icons.acme.example/a.png', ['timeout']]])
  assert.equal(calls[0].opts.timeout, 5000)
})

test('G19: more than maxBytes is refused at once', async () => {
  const calls: Call[] = []
  const get = makeHttpsGet(fakeGet(calls, { status: 200, headers: { 'content-type': 'image/png' }, chunks: [Buffer.alloc(40), Buffer.alloc(40)] }) as never)
  await assert.rejects(get('https://icons.acme.example/a.png', { timeoutMs: 5000, maxBytes: 64 }))
})

test('G19: a server that never answers is given up at the overall deadline', async () => {
  const calls: Call[] = []
  const get = makeHttpsGet(fakeGet(calls, 'hang') as never)
  const t0 = Date.now()
  await assert.rejects(get('https://icons.acme.example/a.png', { timeoutMs: 50, maxBytes: 64 }))
  assert.ok(Date.now() - t0 < 1000)
})

test('G19: a redirect and its target share one 5 s budget', async () => {
  const budgets: number[] = []
  const get: HttpGet = async (url, opts) => {
    budgets.push(opts.timeoutMs)
    await new Promise((r) => setTimeout(r, 30))
    return url.endsWith('/a') ? { status: 302, location: 'https://icons.acme.example/b', contentType: null, body: Buffer.alloc(0) } : { status: 200, location: null, contentType: 'image/png', body: Buffer.from('png') }
  }
  assert.ok(await fetchFavicon('https://icons.acme.example/a', get, newFaviconCache()))
  assert.equal(budgets[0], 5000)
  assert.ok(budgets[1] <= 5000 - 25, `second request gets what is left (${budgets[1]})`)
})
