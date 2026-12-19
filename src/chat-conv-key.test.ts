import assert from 'node:assert/strict'
import { test } from 'node:test'
import { convKey } from './chat'

const base = { card: { id: 'tA:l' }, items: [{ kind: 'message' as const, role: 'assistant' as const, text: 'Hello acme' }], sent: [], at: 1 }

test('G14: the conversation is redrawn only when what it shows changes, not on a keystroke or a header refresh', () => {
  const k = convKey(base)
  assert.equal(convKey({ ...base, items: [...base.items] }), k, 'a copy of the same items')
  assert.notEqual(convKey({ ...base, items: [{ kind: 'message', role: 'assistant', text: 'Hello acme, more' }] }), k)
  assert.notEqual(convKey({ ...base, sent: [{ text: 'Reply to acme', at: 2 }] }), k)
  assert.notEqual(convKey({ ...base, at: 2 }), k)
  assert.notEqual(convKey({ ...base, card: { id: 'tB:l' } }), k)
  assert.notEqual(convKey({ ...base, card: null }), k)
})
