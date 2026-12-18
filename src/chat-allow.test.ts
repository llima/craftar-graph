import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterEach } from 'orca/testing'
import { removeTempDirs } from '../test-support/tmp'
import { stubOrcaCli } from '../test-support/stub-orca-cli'
import { assertAllowed, checkSendText, makeCliRunner, sendToChat, sendToTerminal, SEND_TEXT_MAX } from './sources'

afterEach(removeTempDirs)
const posix = { skip: process.platform === 'win32' }
const SID = 'orca_session_id:3540ecf3-47c3-4876-b825-81bf5d6b3595'
const chat = (text: string) => ['agent', 'send', '--id', SID, '--text', text]
const term = (text: string) => ['terminal', 'send', '--terminal', 'term_acme1', '--text', text, '--enter']

test('G14: the two send forms pass the allow list', () => {
  for (const args of [
    chat('Run the acme tests again'),
    term('Run the acme tests again'),
    chat('line one\nline two\twith a tab'),
    term('- not first'.slice(2)),
    chat('a'.repeat(4000)),
    chat('use -x and --now inside the text'),
  ]) assert.doesNotThrow(() => assertAllowed(args), args.slice(0, 3).join(' '))
  assert.equal(SEND_TEXT_MAX, 4000)
})

test('G14: every other send form, flag, id or text is refused', () => {
  for (const args of [
    [...chat('hi'), '--now'],
    [...chat('hi'), '--retry-request', 'r1'],
    [...chat('hi'), '--environment', 'x'],
    [...chat('hi'), '--pairing-code', 'c'],
    [...chat('hi'), '--json'],
    ['agent', 'send', SID, 'hi'],
    ['agent', 'send', '--text', 'hi', '--id', SID],
    ['agent', 'send', '--id', 'term_acme1', '--text', 'hi'],
    ['agent', 'send', '--id', 'orca_session_id:', '--text', 'hi'],
    ['agent', 'send', '--id', 'orca_session_id:abc; touch /tmp/x', '--text', 'hi'],
    ['agent', 'send', '--id', SID, '--text', 'hi', '--text', 'again'],
    ['agent', 'send', '--id', SID],
    ['terminal', 'send', '--terminal', 'term_acme1', '--text', 'hi'],
    [...term('hi'), '--interrupt'],
    [...term('hi'), '--wait-submit', '5'],
    [...term('hi'), '--environment', 'x'],
    [...term('hi'), '--retry-request', 'r1'],
    ['terminal', 'send', '--terminal', 'term_acme1', '--enter', '--text', 'hi'],
    ['terminal', 'send', '--terminal', SID, '--text', 'hi', '--enter'],
    ['terminal', 'send', '--terminal', '; touch /tmp/x', '--text', 'hi', '--enter'],
    ['terminal', 'send', '--text', 'hi', '--terminal', 'term_acme1', '--enter'],
    ['orchestration', 'send', '--to', 'term_acme1', '--text', 'hi'],
    chat(''),
    chat('   \n '),
    chat('a'.repeat(4001)),
    chat('red \u001b[31m text'),
    chat('bell \u0007'),
    chat('carriage\rreturn'),
    chat('c1 \u009b text'),
    chat('--now'),
    chat('- a list item'),
    term('--interrupt'),
    term(''),
    term('esc \u001b'),
  ]) assert.throws(() => assertAllowed(args), /not allowed/, JSON.stringify(args.slice(0, 4)))
})

test('G14: a refusal never repeats the text', () => {
  const secret = 'acme private words 42'
  for (const args of [[...chat(secret), '--now'], ['terminal', 'send', '--terminal', 'term_acme1', '--text', secret]]) {
    try { assertAllowed(args); assert.fail('allowed') } catch (e) {
      assert.ok(!String((e as Error).message).includes(secret))
    }
  }
})

test('G14: checkSendText names the reason', () => {
  assert.equal(checkSendText('Run the acme tests'), null)
  assert.equal(checkSendText('two\nlines\tand a tab'), null)
  assert.equal(checkSendText('a'.repeat(4000)), null)
  assert.equal(checkSendText(''), 'cg.chat.empty')
  assert.equal(checkSendText('  \n\t '), 'cg.chat.empty')
  assert.equal(checkSendText(42), 'cg.chat.empty')
  assert.equal(checkSendText(undefined), 'cg.chat.empty')
  assert.equal(checkSendText('a'.repeat(4001)), 'cg.chat.tooLong')
  assert.equal(checkSendText('esc \u001b[2J'), 'cg.chat.control')
  assert.equal(checkSendText('cr\r'), 'cg.chat.control')
  assert.equal(checkSendText('del \u007f'), 'cg.chat.control')
  assert.equal(checkSendText('--now'), 'cg.chat.dash')
  assert.equal(checkSendText('-x'), 'cg.chat.dash')
  assert.equal(checkSendText(' --now'), null)
})

test('G14: sendToChat runs agent send once through the CLI, by argument array', posix, async () => {
  const s = stubOrcaCli()
  const run = makeCliRunner(() => s.bin)
  await sendToChat(run, SID, 'Run the acme tests; echo $HOME')
  assert.deepEqual(s.calls(), [`agent send --id ${SID} --text Run the acme tests; echo $HOME --json`])
})

test('G14: sendToTerminal runs terminal send with --enter once', posix, async () => {
  const s = stubOrcaCli()
  const run = makeCliRunner(() => s.bin)
  await sendToTerminal(run, 'term_acme1', 'Run the acme tests')
  assert.deepEqual(s.calls(), ['terminal send --terminal term_acme1 --text Run the acme tests --enter --json'])
})

test('G14: a failed send is not retried', posix, async () => {
  const s = stubOrcaCli()
  const calls: string[][] = []
  const run = async (args: string[]) => { calls.push(args); throw new Error('agent_unknown') }
  await assert.rejects(sendToChat(run, SID, 'hello acme'))
  await assert.rejects(sendToTerminal(run, 'term_acme1', 'hello acme'))
  assert.equal(calls.length, 2)
  assert.deepEqual(s.calls(), [])
})
