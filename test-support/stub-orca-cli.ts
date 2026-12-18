// A stub of Orca's CLI for tests: a POSIX shell script that records arguments and returns canned
// JSON responses. No test reaches the real Orca.
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { orcaCliName } from '../src/orca-cli'
import { tempDir } from './tmp'

export interface OrcaCliStub {
  dir: string
  bin: string
  calls: () => string[]
}

export interface StubOptions {
  ps?: unknown
  terminals?: unknown
  workers?: unknown
  reads?: unknown
  bots?: unknown
  repos?: unknown
}

const defaultPs = { id: 'x', ok: true, result: { worktrees: [] } }
const defaultTerminals = { id: 'x', ok: true, result: { terminals: [] } }
const defaultWorkers = { id: 'x', ok: true, result: { workers: [] } }
const defaultSwitch = { id: 'x', ok: true, result: {} }
const defaultReads = { id: 'x', ok: true, result: { entries: [] } }
const defaultBotList = { id: 'x', ok: true, result: { bots: [] } }
const defaultRepoList = { id: 'x', ok: true, result: { repos: [] } }

export function stubOrcaCli(opts: StubOptions = {}): OrcaCliStub {
  const dir = tempDir('craftar-graph-cli-')
  const ps = opts.ps ?? defaultPs
  const terminals = opts.terminals ?? defaultTerminals
  const workers = opts.workers ?? defaultWorkers
  const reads = opts.reads ?? defaultReads

  writeFileSync(join(dir, 'ps.json'), JSON.stringify(ps))
  writeFileSync(join(dir, 'tl.json'), JSON.stringify(terminals))
  writeFileSync(join(dir, 'wl.json'), JSON.stringify(workers))
  writeFileSync(join(dir, 'sw.json'), JSON.stringify(defaultSwitch))
  writeFileSync(join(dir, 'ar.json'), JSON.stringify(reads))
  writeFileSync(join(dir, 'bl.json'), JSON.stringify(opts.bots ?? defaultBotList))
  writeFileSync(join(dir, 'rl.json'), JSON.stringify(opts.repos ?? defaultRepoList))

  const q = (p: string) => `'${p.replace(/'/g, `'\\''`)}'`
  const script = [
    '#!/bin/sh',
    `printf '%s\\n' "$*" >> ${q(join(dir, 'calls.log'))}`,
    'case "$*" in',
    `  "worktree ps --limit 500 --json") /bin/cat ${q(join(dir, 'ps.json'))} ;;`,
    `  "terminal list --limit 500 --include-visual-layouts --json") /bin/cat ${q(join(dir, 'tl.json'))} ;;`,
    `  "orchestration worker-list --full --limit 100 --json") /bin/cat ${q(join(dir, 'wl.json'))} ;;`,
    `  "terminal switch --terminal "*) /bin/cat ${q(join(dir, 'sw.json'))} ;;`,
    `  "agent read --id "*) /bin/cat ${q(join(dir, 'ar.json'))} ;;`,
    `  "bot list --json") /bin/cat ${q(join(dir, 'bl.json'))} ;;`,
    `  "repo list --json") /bin/cat ${q(join(dir, 'rl.json'))} ;;`,
    `  "agent send --id "*) /bin/cat ${q(join(dir, 'sw.json'))} ;;`,
    `  "terminal send --terminal "*) /bin/cat ${q(join(dir, 'sw.json'))} ;;`,
    '  *) exit 2 ;;',
    'esac',
    '',
  ].join('\n')

  const bin = join(dir, orcaCliName())
  writeFileSync(bin, script)
  chmodSync(bin, 0o755)

  const log = join(dir, 'calls.log')
  return {
    dir,
    bin,
    calls: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((l) => l !== '') : []),
  }
}
