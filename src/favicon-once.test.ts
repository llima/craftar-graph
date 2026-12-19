import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fetchFavicon, newFaviconCache, type HttpGet } from './canvas-extras'

const URL_A = 'https://icons.acme.example/a.png'

test('G19: a download still under way is never started again, even when it never ends', async () => {
  let calls = 0
  const hang: HttpGet = () => { calls++; return new Promise(() => {}) }
  const cache = newFaviconCache()
  void fetchFavicon(URL_A, hang, cache)
  void fetchFavicon(URL_A, hang, cache)
  await new Promise((r) => setTimeout(r, 10))
  void fetchFavicon(URL_A, hang, cache)
  assert.equal(calls, 1)
  assert.equal(cache.get(URL_A) ?? null, null) // nothing to show while it runs
})

test('G19: a failed download gets one new try after five minutes, never a third', async () => {
  let calls = 0
  const boom: HttpGet = async () => { calls++; throw new Error('acme down') }
  const cache = newFaviconCache()
  const at = async (minutes: number) => { assert.equal(await fetchFavicon(URL_A, boom, cache, minutes * 60_000), null); return calls }
  assert.deepEqual([await at(0), await at(4.9), await at(5), await at(6), await at(60), await at(6000)], [1, 1, 2, 2, 2, 2])
  let tries = 0
  const back: HttpGet = async () => { if (tries++ === 0) throw new Error('acme down'); return { status: 200, location: null, contentType: 'image/png', body: Buffer.from('acme') } }
  const again = newFaviconCache()
  assert.equal(await fetchFavicon(URL_A, back, again, 0), null)
  assert.match(String(await fetchFavicon(URL_A, back, again, 300_000)), /^data:image\/png/)
  // An address that is never asked for is not tried again either.
  assert.equal(await fetchFavicon('http://icons.acme.example/a.png', back, again, 0), null)
  assert.equal(await fetchFavicon('http://icons.acme.example/a.png', back, again, 300_000), null)
  assert.equal(tries, 2)
})

test('G19: a favicon URL carrying a user name or password is never requested', async () => {
  let calls = 0
  const get: HttpGet = async () => { calls++; return { status: 200, location: null, contentType: 'image/png', body: Buffer.from('png') } }
  assert.equal(await fetchFavicon('https://acme:secret@icons.acme.example/a.png', get, newFaviconCache()), null)
  assert.equal(await fetchFavicon('https://icons.acme.example/r', async (u) => { calls++; return u.endsWith('/r') ? { status: 302, location: 'https://acme@icons.acme.example/b', contentType: null, body: Buffer.alloc(0) } : { status: 200, location: null, contentType: 'image/png', body: Buffer.from('png') } }, newFaviconCache()), null)
  assert.equal(calls, 1, 'only the first request of the second case')
})
