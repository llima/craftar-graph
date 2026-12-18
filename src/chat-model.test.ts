import assert from 'node:assert/strict'
import { test } from 'node:test'
import { composeOf, groupConversation, headerOf, readAtLabel, type ChatCard } from './chat'

test('G14: tool runs fold into one group, messages stay one each, empty ones go', () => {
  const items = groupConversation([
    { role: 'user', text: 'Start acme' },
    { role: 'tool', name: 'Read', text: 'src/acme.ts' },
    { role: 'tool', name: 'Bash', text: 'npm test' },
    { role: 'tool', name: 'Read', text: 'README.md' },
    { role: 'assistant', text: '  ' },
    { role: 'assistant', text: 'All green.' },
    { role: 'tool', text: 'x' },
  ])
  assert.deepEqual(items, [
    { kind: 'message', role: 'user', text: 'Start acme' },
    { kind: 'tools', summary: '3 tools: Read, Bash', lines: ['Read src/acme.ts', 'Bash npm test', 'Read README.md'] },
    { kind: 'message', role: 'assistant', text: 'All green.' },
    { kind: 'tools', summary: '1 tool: tool', lines: ['tool x'] },
  ])
})

const card: ChatCard = { id: 'tA:l', name: 'AGENT 3: acme coupons', engine: 'claude', state: 'waiting', project: 'acme-portal', branch: 'feat/coupons', kind: 'terminal' }

test('G14: the header says name, state and where', () => {
  assert.deepEqual(headerOf(card), { name: 'AGENT 3: acme coupons', engine: 'claude', state: 'Waiting for you', where: 'acme-portal · feat/coupons' })
  assert.equal(headerOf({ ...card, state: 'working', project: null }).where, 'feat/coupons')
  assert.equal(headerOf({ ...card, state: 'done', project: null, branch: null }).state, 'Done')
  assert.equal(headerOf({ ...card, project: null, branch: null }).where, '')
})

test('G14: a terminal agent offers Open in Orca, a chat does not', () => {
  assert.deepEqual(composeOf('terminal'), { placeholder: 'Reply to this agent', hint: "Goes to the agent's terminal only when you press Send. Enter sends, Shift+Enter breaks the line.", openInOrca: true })
  assert.deepEqual(composeOf('chat'), { placeholder: 'Reply in this chat', hint: 'Goes to this chat only when you press Send. Enter sends, Shift+Enter breaks the line.', openInOrca: false })
})

test('G14: the read time is the batch time', () => {
  assert.equal(readAtLabel(null), '')
  assert.match(readAtLabel(new Date(2026, 11, 18, 9, 5).getTime()), /^Read at 09:05$/)
})
