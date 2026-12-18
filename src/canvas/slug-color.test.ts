import assert from 'node:assert/strict'
import { test } from 'node:test'
import { slugSafe } from '../canvas-extras'
import { regionHtml } from './render'

test('criterion 27: the slug guard refuses a dot or a slash, directly', () => {
  assert.equal(slugSafe('acme-desk'), true)
  assert.equal(slugSafe('a.b'), false)
  assert.equal(slugSafe('a/b'), false)
  assert.equal(slugSafe('..'), false)
  assert.equal(slugSafe(''), false)
})

test('a frame colour that is not a hex colour never reaches the style, even called directly', () => {
  const h = regionHtml({ id: 'p', kind: 'project', x: 0, y: 0, w: 10, h: 10, name: 'acme-shop', meta: '', icon: { color: 'red;background:url(https://acme.example/x)', src: null } } as never)
  assert.ok(!h.includes('url('))
  assert.ok(!h.includes('red;'))
})
