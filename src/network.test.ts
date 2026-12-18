import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as net from 'node:net'
import * as main from './worker'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

// A test never reads the person's own ~/.gemini.
main.setAntigravityForTests({ open: null })

test('criterion 13: the worker makes no network request of its own', async () => {
  const tripped: string[] = []
  const realFetch = globalThis.fetch
  const realConnect = net.Socket.prototype.connect
  globalThis.fetch = (async () => { tripped.push('fetch'); throw new Error('network blocked') }) as typeof fetch
  net.Socket.prototype.connect = function (this: net.Socket) { tripped.push('socket'); throw new Error('network blocked') } as never
  // http.request and https.request are read only module exports in this runtime; dropped as the task allows.
  try {
    main.setCliRunnerForTests(async (args) => {
      const key = `${args[0]} ${args[1]}`
      if (key === 'worktree ps') return { worktrees: [worktree({ agents: [agent({ paneKey: 'tA:l', address: 'term_a' })] })] }
      if (key === 'terminal list') return { terminals: [terminal('term_a', 'tA', 'l')] }
      if (key === 'orchestration worker-list') return { workers: [] }
      return {}
    })
    const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 20 } }) })
    await w.request('graph.snapshot', { fresh: true })
    await w.request('graph.open', { id: 'tA:l' })
    await w.command('craftar-graph.refresh')
    await w.deactivate()
    assert.deepEqual(tripped, [])
  } finally {
    globalThis.fetch = realFetch
    net.Socket.prototype.connect = realConnect
  }
})
