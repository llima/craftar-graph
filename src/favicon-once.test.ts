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

test('G19: a getter that throws is a failure, cached, never retried', async () => {
  let calls = 0
  const boom: HttpGet = async () => { calls++; throw new Error('acme down') }
  const cache = newFaviconCache()
  assert.equal(await fetchFavicon(URL_A, boom, cache), null)
  assert.equal(await fetchFavicon(URL_A, boom, cache), null)
  assert.equal(calls, 1)
})
