import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { t } from './i18n'
import * as main from './worker'
import { createDrawerController, type DrawerState } from './canvas/drawer-controller'
import { shownActions, type ChatCard } from './chat'
import { removeTempDirs } from '../test-support/tmp'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

// A send Orca did not confirm may have arrived: nothing but the person's click on Send again sends it a second time.
const term: ChatCard = { id: 'tA:l', name: 'AGENT 3', engine: 'claude', state: 'waiting', project: 'acme-portal', branch: 'main', kind: 'terminal', handle: 'term_a', session: 's1' }
const NOT_CONFIRMED = 'Not confirmed. Check the session in Orca before sending again.'
const unconfirmed = { ok: false, unconfirmed: true, message: NOT_CONFIRMED }
const tick = () => new Promise((r) => setTimeout(r, 0))

function rig(send: () => unknown, read: () => unknown = () => ({ ok: true, at: 1, messages: [] })) {
  const sends: unknown[] = []
  let last!: DrawerState
  const c = createDrawerController({
    request: async (name, input) => {
      if (name === 'graph.chat.send') { sends.push((input as { text: string }).text); return send() }
      return name === 'graph.chat.read' ? read() : { ok: true }
    },
    render: (s) => { last = s },
  })
  return { c, sends, last: () => last }
}

test('G14: after an unconfirmed send, Send and Enter send nothing more; Send again sends once', async () => {
  let answer: unknown = unconfirmed
  const { c, sends, last } = rig(() => answer)
  c.open(term)
  await tick()
  c.sendAgain()
  c.input('Run the acme deploy')
  c.sendAgain()
  assert.deepEqual(sends, [], 'Send again does nothing with no unconfirmed send')
  c.send()
  await tick()
  c.send()
  c.key({ key: 'Enter', shiftKey: false })
  await tick()
  assert.deepEqual(sends, ['Run the acme deploy'])
  assert.equal(last().text, 'Run the acme deploy')
  assert.equal(last().error, NOT_CONFIRMED)
  assert.equal(shownActions({ card: term, unconfirmed: last().unconfirmed }).sendAgain, true)
  answer = { ok: true }
  c.sendAgain()
  c.sendAgain()
  await tick()
  assert.deepEqual(sends, ['Run the acme deploy', 'Run the acme deploy'])
  assert.equal(last().error, null)
  assert.equal(last().text, '')
  c.input('Next acme message')
  c.send()
  await tick()
  assert.equal(sends.length, 3)
})

test('G14: a request that fails on its way is unconfirmed too', async () => {
  const { c, sends, last } = rig(() => { throw new Error('timeout') })
  c.open(term)
  await tick()
  c.input('Run the acme deploy')
  c.send()
  await tick()
  c.send()
  await tick()
  assert.equal(sends.length, 1)
  assert.equal(last().unconfirmed, true)
})

test('G14: an edit, a refresh and a failed read keep the hold and its line; an emptied box releases it', async () => {
  let read: unknown = { ok: true, at: 1, messages: [] }
  const { c, sends, last } = rig(() => unconfirmed, () => read)
  c.open(term)
  await tick()
  c.input('Run the acme deploy')
  c.send()
  await tick()
  c.input('Run the acme deploy now')
  read = { ok: false, message: 'acme read failed' }
  c.sync({ ...term, state: 'working' })
  c.update()
  await tick()
  c.send()
  await tick()
  assert.equal(sends.length, 1)
  assert.equal(last().error, NOT_CONFIRMED)
  c.input('')
  assert.equal(last().error, null)
  c.input('Another acme message')
  c.send()
  await tick()
  assert.deepEqual(sends, ['Run the acme deploy', 'Another acme message'])
})

test('G14: a refusal that sent nothing is no hold, and lifts none', async () => {
  let answer: unknown = { ok: false, message: 'Nothing was sent.' }
  const { c, sends, last } = rig(() => answer)
  c.open(term)
  await tick()
  c.input('Run the acme deploy')
  c.send()
  await tick()
  assert.ok(!last().unconfirmed)
  answer = unconfirmed
  c.send()
  await tick()
  answer = { ok: false, message: 'Nothing was sent.' }
  c.sendAgain()
  await tick()
  assert.equal(sends.length, 3)
  assert.equal(last().error, 'An earlier send was not confirmed and may have arrived. After it: Nothing was sent.')
  assert.equal(last().unconfirmed, true, 'the first one may still have arrived')
  c.input('Run the acme deploy again')
  assert.match(last().error ?? '', /may have arrived/)
})

test('G14: a moved drawer offers no Send again and sends nothing', async () => {
  const { c, sends, last } = rig(() => unconfirmed)
  c.open(term)
  await tick()
  c.input('Run the acme deploy')
  c.send()
  await tick()
  c.sync({ ...term, session: 's2' })
  assert.equal(last().error, 'An earlier send was not confirmed and may have arrived. After it: This card now shows another session. Close the drawer and open the card again.')
  c.sendAgain()
  await tick()
  assert.equal(sends.length, 1)
  assert.equal(shownActions({ card: term, moved: last().moved, unconfirmed: last().unconfirmed }).sendAgain, false)
})

test('G14: a failed read leaves the line of a send that was refused', async () => {
  let read: unknown = { ok: true, at: 1, messages: [] }
  const { c, last } = rig(() => ({ ok: false, message: 'Nothing was sent.' }), () => read)
  c.open(term)
  await tick()
  c.input('Run the acme deploy')
  c.send()
  await tick()
  read = { ok: false, message: 'acme read failed' }
  c.update()
  await tick()
  assert.equal(last().error, 'Nothing was sent.')
  c.input('Run the acme deploy now')
  c.update()
  await tick()
  assert.equal(last().error, 'acme read failed')
})

main.setAntigravityForTests({ open: null })
main.setFaviconGetterForTests(async () => { throw new Error('no network in tests') })
let psFails = false
let sendError: Error = new Error('timeout')
let sent = 0
main.setCliRunnerForTests(async (args) => {
  const key = `${args[0]} ${args[1]}`
  if (key === 'worktree ps') {
    if (psFails) throw new Error('timeout')
    return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a', taskTitle: 'Build acme' })] })] }
  }
  if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
  if (key === 'orchestration worker-list') return { workers: [] }
  if (key === 'terminal send') { sent++; throw sendError }
  return {}
})
afterEach(async () => { psFails = false; sendError = new Error('timeout'); sent = 0; await removeTempDirs() })

test('G14: the worker marks only a send that may have arrived; a terminal agent with no session says why it shows no conversation', async () => {
  const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 20, planPath: '', pricePerMillion: '' } }) })
  await w.request('graph.snapshot', { fresh: true })
  const send = () => w.request('graph.chat.send', { id: 'tA:l', text: 'Run the acme tests', shown: 'term_a', shownSession: null })
  assert.deepEqual(await send(), unconfirmed)
  psFails = true
  assert.equal('unconfirmed' in ((await send()) as object), false)
  assert.deepEqual(await w.request('graph.chat.read', { id: 'tA:l', session: null }), { ok: false, message: 'Orca gives no session for this agent, so its conversation cannot be shown here.' })
  assert.deepEqual(await w.request('graph.chat.read', { id: 'tA:l', session: 's1' }), { ok: false, message: 'This card now shows another session. Close the drawer and open the card again.' })
  await w.deactivate()
})

test('a message Orca refuses may stand typed in the terminal: the drawer holds, the words say it, and nothing more is sent', async () => {
  sendError = Object.assign(new Error('acme'), { code: 'agent_prompt_blocked' })
  const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 20, planPath: '', pricePerMillion: '' } }) })
  await w.request('graph.snapshot', { fresh: true })
  const r = (await w.request('graph.chat.send', { id: 'tA:l', text: 'Run the acme tests', shown: 'term_a', shownSession: null })) as { unconfirmed?: boolean; message: string }
  assert.equal(r.unconfirmed, true)
  for (const line of [r.message, t('cg.ask.refused')]) assert.match(line, /may stand typed in the terminal/)
  assert.equal(sent, 1)
  await w.deactivate()
})
