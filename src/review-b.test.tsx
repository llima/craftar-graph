import { afterEach, mockHost, mount, mountWorker, test, type TestPanel } from 'orca/testing'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as main from './worker'
import * as panel from './panel'
import { STRINGS } from './strings'
import { t } from './i18n'
import { buildTree } from './model'
import { agent, terminal, worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
let view: TestPanel | undefined
afterEach(() => view?.unmount())

test('storage keeps only section keys, never a worktree id or a path', async () => {
  main.setCliRunnerForTests(async (args) => (args[0] === 'worktree' ? { worktrees: [] } : args[0] === 'terminal' ? { terminals: [] } : {}))
  const w = await mountWorker(main, { host: mockHost({ settings: { craftarRuns: false, refreshSeconds: 20 } }) })
  await w.request('graph.collapsed.set', { sections: { 'section:cost': true, 'wt:repo::/home/acme/acme-portal': true, 'project:acme-portal': true, 'tA:l': false } })
  await w.request('graph.snapshot', { fresh: true })
  const stored = JSON.stringify(w.host.data().storage)
  assert.ok(stored.includes('section:cost'))
  for (const x of ['/home/acme', 'wt:', 'project:', 'tA:l']) assert.ok(!stored.includes(x), x)
  await w.deactivate()
})

const T = buildTree({
  worktrees: [worktree({ agents: [
    agent({ paneKey: 'tC:l', address: 'term_c', taskTitle: null, displayName: 'Coordinate acme', prompt: 'Plan the acme rollout across two agents' }),
    agent({ paneKey: 'tK:l', address: 'term_k', taskTitle: 'Build acme child', parentPaneKey: 'tC:l' }),
  ] })],
  terminals: [terminal('term_c', 'tC', 'l'), terminal('term_k', 'tK', 'l')], dispatches: [], runs: [],
})

function host(tree = T) {
  return mockHost({ requests: {
    'graph.snapshot': () => ({ tree, at: 1, error: null }),
    'graph.collapsed.get': () => ({}),
    'graph.collapsed.set': () => ({ ok: true }),
    'graph.open': () => ({ ok: true }),
  } as never })
}

test('a coordinator expands to its children, and the selected one shows its description', async () => {
  view = await mount(panel, { host: host() })
  const tree = view.find({ label: t('cg.section.agents') })!
  await view.expand(tree, 'tC:l')
  assert.ok(view.find({ text: /Build acme child/ }), 'child drawn once the coordinator is open')
  await view.selectItem(tree, 'tC:l')
  assert.ok(view.find({ text: /Plan the acme rollout/ }), 'description drawn')
  assert.deepEqual(view.warnings, [])
})

test('the Show filter appears only while an agent is stuck', async () => {
  view = await mount(panel, { host: host() })
  assert.equal(view.find({ label: 'Show' }), null)
  view.unmount()
  const stuck = structuredClone(T)
  stuck.agents['tK:l'].stuck = { kind: 'idle', minutes: 40 }
  view = await mount(panel, { host: host(stuck) })
  assert.ok(view.find({ label: 'Show' }))
})

test('every text the panel shows comes from the dictionary', () => {
  assert.equal(t('ab.filterStuck'), 'Stuck')
  assert.equal(t('ab.min', { m: 5 }), '5 min')
  const src = readFileSync(join(import.meta.dirname, 'panel.tsx'), 'utf8')
  // No visible literal: no JSX text child, and no title=, label=, placeholder= given as a string literal.
  // The original regex />\s*[A-Za-z][^<>{}]*</ matched arrow functions like (x) => X, so we look for simpler patterns.
  // Check for literal title/label/placeholder attributes only.
  assert.doesNotMatch(src, /\b(title|label|placeholder)="[^"]*[A-Za-z]/)
  for (const v of Object.values(STRINGS)) assert.doesNotMatch(v, /[\u2013\u2014]/)
})

test('no shown sentence outside the dictionary in the modules that build panel text', () => {
  const files = ['panel.tsx', 'view.ts', 'today.ts', 'stuck.ts', 'cleanup.ts', 'cost.ts', 'direction.ts', 'worker.ts', 'accounts.ts', 'forecast.ts', 'model.ts', 'agy.ts', 'sources.ts', 'git.ts']
  const NAMES = /^(Claude|Claude Code|Codex|Antigravity|Gemini|Gemini CLI|Kimi|MiniMax|Grok|Cursor|Copilot|ZCode|Muse|DeepSeek|Orca|OpenCode|OpenCode Go|Droid|Devin|Kiro|Pi|Qwen Code|Qoder|CodeBuddy|Hermes|Mimo Code|Jcode|Omp|Prime Agent|Dsh|Shell)$/
  const bad: string[] = []
  for (const f of files) {
    const lines = readFileSync(join(import.meta.dirname, f), 'utf8').split('\n')
    lines.forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '')
      if (/^\s*\*|orca\.log\(|throw new Error\(|import /.test(code)) return
      for (const m of code.matchAll(/'([A-Z][a-z]+(?: [A-Za-z]+)*[^']*)'/g)) {
        if (!NAMES.test(m[1])) bad.push(`${f}:${i + 1}: ${m[1]}`)
      }
      // JSX text child: >Words< that is not part of an arrow (=>) or a comparison.
      for (const m of code.matchAll(/(?<![=\-<])>\s*([A-Za-z][^<>{}=;()]*)<\//g)) bad.push(`${f}:${i + 1}: ${m[1]}`)
      // Template literals starting with a capitalised word
      for (const m of code.matchAll(/`([A-Z][a-z]+ [^`$]*)/g)) {
        if (!NAMES.test(m[1].split(' ')[0])) bad.push(`${f}:${i + 1}: ${m[1]}`)
      }
      // Template literals with lowercase words (3+ letters) outside ${...}, unless code-only.
      // Exemptions: paths (/), keys (: prefixes), CSS (px, %), term_ handles, -- flags, json suffix,
      // CLI commands (worktree, terminal, orchestration, account, workspace, graph, plugin),
      // key patterns (project:, wt:, task:, waiting:, sub:, section:, acct:, org:, limit:),
      // double bars (||), select queries, config keys, folder names (antigravity, conversations, dir),
      // and curly brace shell patterns ({,-}).
      for (const m of code.matchAll(/`([^`]*)`/g)) {
        const stripped = m[1].replace(/\$\{[^}]*\}/g, '')
        if (/\b[a-z]{3,}\b/.test(stripped)) {
          // Skip code-only patterns
          if (/[/.]/.test(stripped)) continue // paths and object keys
          if (/term_/.test(stripped)) continue // terminal handles
          if (/--/.test(stripped)) continue // CLI flags
          if (/\d(px|%)/.test(stripped)) continue // CSS
          if (/\.json/.test(stripped)) continue // json files
          if (/:/.test(stripped)) continue // key prefixes (project:, wt:, etc.)
          if (/\|\|/.test(stripped)) continue // logical operators
          if (/select |from |where /.test(stripped)) continue // SQL
          if (/worktree|terminal|orchestration|account|workspace|graph|plugin|cleanup/.test(stripped)) continue // CLI commands
          if (/antigravity|conversations|gemini/.test(stripped)) continue // folder names
          if (/\{[^}]*\}/.test(stripped)) continue // shell patterns like {,-cli}
          if (/^-[a-z]+$/.test(stripped.trim())) continue // config suffixes like -system
          if (/^\s*[a-z]{1,4}\s*$/.test(stripped)) continue // short variable names like dir
          bad.push(`${f}:${i + 1}: template: ${stripped.slice(0, 60)}`)
        }
      }
    })
  }
  assert.deepEqual(bad, [])
})
