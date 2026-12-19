import { test } from 'orca/testing'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { STRINGS } from './strings'
import { t } from './i18n'

test('every text the panel shows comes from the dictionary', () => {
  assert.equal(t('ab.min', { m: 5 }), '5 min')
  const src = readFileSync(join(import.meta.dirname, 'panel.tsx'), 'utf8')
  // No visible literal: no JSX text child, and no title=, label=, placeholder= given as a string literal.
  // The original regex />\s*[A-Za-z][^<>{}]*</ matched arrow functions like (x) => X, so we look for simpler patterns.
  // Check for literal title/label/placeholder attributes only.
  assert.doesNotMatch(src, /\b(title|label|placeholder)="[^"]*[A-Za-z]/)
  for (const v of Object.values(STRINGS)) assert.doesNotMatch(v, /[\u2013\u2014]/)
})

test('no shown sentence outside the dictionary in the modules that build panel text', () => {
  const files = ['panel.tsx', 'view.ts', 'today.ts', 'stuck.ts', 'cost.ts', 'worker.ts', 'accounts.ts', 'forecast.ts', 'model.ts', 'agy.ts', 'sources.ts']
  const NAMES = /^(Claude|Claude Code|Codex|Antigravity|Gemini|Gemini CLI|Kimi|MiniMax|Grok|Cursor|Copilot|ZCode|Muse|DeepSeek|Orca|OpenCode|OpenCode Go|Droid|Devin|Kiro|Pi|Qwen Code|Qoder|CodeBuddy|Hermes|Mimo Code|Jcode|Omp|Prime Agent|Dsh|Shell)$/
  // Allow list of exact file:literal pairs present now (after ${...} stripping)
  const ALLOWED_TEMPLATES = new Set([
    'accounts.ts:-system',
    'accounts.ts:acct:',
    'accounts.ts:craftar-graph||',
    'accounts.ts:org:',
    'agy.ts:agy:',
    'cost.ts:task:',
    'panel.tsx:cg.tasks.',
  ])
  const bad: string[] = []
  for (const f of files) {
    const lines = readFileSync(join(import.meta.dirname, f), 'utf8').split('\n')
    lines.forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '')
      if (/^\s*\*|^\s*\/\*\*|orca\.log\(|throw new Error\(|import /.test(code)) return
      for (const m of code.matchAll(/'([A-Z][a-z]+(?: [A-Za-z]+)*[^']*)'/g)) {
        if (!NAMES.test(m[1])) bad.push(`${f}:${i + 1}: ${m[1]}`)
      }
      // JSX text child: >Words< that is not part of an arrow (=>) or a comparison.
      for (const m of code.matchAll(/(?<![=\-<])>\s*([A-Za-z][^<>{}=;()]*)<\//g)) bad.push(`${f}:${i + 1}: ${m[1]}`)
      // Template literals starting with a capitalised word
      for (const m of code.matchAll(/`([A-Z][a-z]+ [^`$]*)/g)) {
        if (!NAMES.test(m[1].split(' ')[0])) bad.push(`${f}:${i + 1}: ${m[1]}`)
      }
      // Template literals with lowercase words (3+ letters) outside ${...}: must be in the allow list.
      for (const m of code.matchAll(/`([^`]*)`/g)) {
        const stripped = m[1].replace(/\$\{[^}]*\}/g, '')
        if (/\b[a-z]{3,}\b/.test(stripped)) {
          const key = `${f}:${stripped}`
          if (!ALLOWED_TEMPLATES.has(key)) {
            bad.push(`${f}:${i + 1}: template: ${stripped.slice(0, 60)}`)
          }
        }
      }
    })
  }
  assert.deepEqual(bad, [])
})
