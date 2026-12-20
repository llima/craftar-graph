// Two screens measured in a real Claude Code 2.1.353 terminal on 2026-12-19 (Orca 1.4.314), acme text only: a question
// whose text worktree ps cuts before its options, and a short pane whose form scrolls.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agent } from '../test-support/fixtures/acme'
import type { RawAgent } from './types'
import { readForm } from './question'

const screen = (tail: string[]) => ({ handle: 'term_a', status: 'running', source: 'screen', truncated: false, limited: false, tail })
const asking = (toolInput: string, message: string): RawAgent => agent({ paneKey: 'tA:l', address: 'term_a', orcaSessionId: 'sa', agentType: 'claude', state: 'waiting', toolName: 'AskUserQuestion', toolInput, stateStartedAt: 1000, programStatus: { state: 'blocked', kind: 'question', message, observedAt: 1028 } })

const RULE = '─'.repeat(100)
const LONG_Q = 'The acme warehouse team wants to move the weekly stock count from Friday afternoon to Monday morning, because the trucks now arrive on Saturday and the Friday numbers are always out of date by the time anybody reads them; at the same time the accounting team closes the month on the last Friday and needs the count then. Which plan should we follow for the next quarter?'
const CUT_ROWS = [
  '  Ask · Plan',
  '  │ The acme warehouse team wants to move the weekly stock count from Friday afternoon to Monday',
  '  │ morning, because the trucks now arrive on Saturday and the Friday numbers are always out of',
  '  │ date by the time anybody reads them; at the same time the accounting team closes the month on',
  '  │ the last Friday and needs the count then. Which plan should we follow for the next quarter?',
  '  ❯ 1. Monday count, with an extra Friday count at the end of every month',
  '       Two counts in the last week, more work for the warehouse but both teams get what they need',
  '    2. Keep Friday',
  '       Nothing changes',
  '    3. Move to Monday only',
  '       Accounting adapts',
  '    4. Type something else',
  '  ↑/↓ to navigate · enter to select · esc to cancel',
]
// worktree ps: the message is cut at 400 characters, inside the options, and the input at 160
const CUT = asking(LONG_Q.slice(0, 160), `answer: ${LONG_Q} (Monday count, with …`)

const SHORT_ROWS = [
  '  Ask · Sizes',
  '  │ Which acme shirt sizes should we stock',
  '  │ for the summer fair next month?',
  '  ❯ 1. [ ] Small',
  '           For kids and the smallest',
  '           adults who come to the fair',
  '    2. [ ] Medium',
  '           The size most visitors take, by',
  '           last year numbers',
  '    3. [ ] Large',
  '           For tall people and anyone who',
  '           likes a loose fit',
  '    4. [ ] Extra large',
  '           The biggest one, rarely asked',
  '           for',
  '    5. [ ] Type something else',
  '       Submit',
  ' ↑ 1 more line',
  '  space to toggle · esc to cancel',
]
const SHORT = asking('Which acme shirt sizes should we stock for the summer fair next month?', 'answer: Which acme shirt sizes should we stock for the summer fair next month? (Small · Medium · Large · Extra large)')

test('a question whose text worktree ps cut before its options: the options come from the screen', () => {
  const f = readForm(screen(['● Earlier acme words', RULE, ...CUT_ROWS]), CUT)
  assert.ok(f)
  assert.equal(f.typed, false)
  assert.equal(f.questions.length, 1)
  assert.equal(f.questions[0].question, LONG_Q)
  assert.equal(f.questions[0].multi, false)
  assert.deepEqual(f.questions[0].options, [
    { label: 'Monday count, with an extra Friday count at the end of every month', description: 'Two counts in the last week, more work for the warehouse but both teams get what they need' },
    { label: 'Keep Friday', description: 'Nothing changes' },
    { label: 'Move to Monday only', description: 'Accounting adapts' },
  ])
})

test('a cut message still has to agree with the screen, and a label that may have wrapped gives no form', () => {
  const rows = (from: string, to: string) => screen(['● Earlier acme words', RULE, ...CUT_ROWS.map((r) => r.replace(from, to))])
  // A first line so long that the next line's first word would not have fit: label or description, nobody can tell
  const wide = '  ❯ 1. Monday count, with an extra Friday count at the end of every month and one more in its middle'
  assert.equal(wide.length, 100)
  const bad: [string, unknown, RawAgent][] = [
    ['another option in the message', screen(['● Earlier acme words', RULE, ...CUT_ROWS]), asking(CUT.toolInput!, `answer: ${LONG_Q} (Tuesday count, with …`)],
    ['another question in the message', rows('next quarter?', 'next year?'), CUT],
    ['a label that may have wrapped', screen(['● Earlier acme words', RULE, ...CUT_ROWS.map((r) => (r.includes('1. Monday') ? wide : r))]), CUT],
    ['cut without its mark', screen(['● Earlier acme words', RULE, ...CUT_ROWS]), asking(CUT.toolInput!, `answer: ${LONG_Q} (Monday count, with `)],
  ]
  for (const [what, s, a] of bad) assert.equal(readForm(s, a), null, what)
  // A message that ends in the mark but is far shorter than where worktree ps cuts was not cut
  assert.equal(readForm(screen(['● Earlier acme words', RULE, ...CUT_ROWS]), asking(CUT.toolInput!, `answer: ${LONG_Q.slice(0, 300)}…`)), null)
})

test('a cut message gives no form when rows may hide below, or when a label holds wide characters', () => {
  // Rows below out of sight: the last row seen is an option, not the free text one
  const seen = CUT_ROWS.filter((r) => !r.includes('4. Type something else'))
  const hidden = [...seen.slice(0, -1), ' ↓ 2 more lines', ...seen.slice(-1)]
  assert.equal(readForm(screen(['● Earlier acme words', RULE, ...hidden]), CUT), null, 'rows hidden below')
  // Each of these characters takes two cells: the line is full on screen though short in characters
  const wide = `  ❯ 1. Monday count, with ${'東京大阪名古屋札幌福岡神戸京都横浜'.repeat(2).slice(0, 36)}`
  assert.ok(wide.length < 70)
  assert.equal(readForm(screen(['● Earlier acme words', RULE, ...CUT_ROWS.map((r) => (r.includes('1. Monday') ? wide : r))]), CUT), null, 'wide characters')
  // Emoji outside the East Asian blocks take two cells too; a combining mark or a zero width space takes none
  const emoji = `  ❯ 1. Monday count, with ${'✅'.repeat(36)}`
  assert.equal(readForm(screen(['● Earlier acme words', RULE, ...CUT_ROWS.map((r) => (r.includes('1. Monday') ? emoji : r))]), CUT), null, 'emoji')
  const marks = CUT_ROWS.map((r) => (r.includes('Two counts') ? `${r}\u0301\u0301\u200b\u200b` : r))
  assert.equal(readForm(screen(['● Earlier acme words', RULE, ...marks]), CUT), null, 'characters that draw nothing')
  // Text typed in the free text row counts towards the width too
  const typed = CUT_ROWS.map((r) => (r.includes('4. Type something else') ? `    4. acme${'\u0301'.repeat(40)}` : r))
  assert.equal(readForm(screen(['● Earlier acme words', RULE, ...typed]), CUT), null, 'drawn nothing in the free text row')
  // Accented letters, typographic quotes and the ellipsis are one cell each: still read
  const accents = CUT_ROWS.map((r) => r.replace('Nothing changes', 'Nada muda, é “assim”…'))
  assert.equal(readForm(screen(['● Earlier acme words', RULE, ...accents]), CUT)?.questions[0].options[1].description, 'Nada muda, é “assim”…')
})

test('a short pane: the line that says rows scrolled out is not part of the form', () => {
  const f = readForm(screen(SHORT_ROWS), SHORT)
  assert.ok(f)
  assert.equal(f.questions[0].multi, true)
  assert.deepEqual(f.questions[0].options.map((o) => [o.label, o.description]), [
    ['Small', 'For kids and the smallest adults who come to the fair'],
    ['Medium', 'The size most visitors take, by last year numbers'],
    ['Large', 'For tall people and anyone who likes a loose fit'],
    ['Extra large', 'The biggest one, rarely asked for'],
  ])
  assert.ok(readForm(screen(SHORT_ROWS.map((r) => r.replace('↑ 1 more line', '↓ 2 more lines'))), SHORT))
  assert.equal(readForm(screen(SHORT_ROWS.map((r) => r.replace('↑ 1 more line', '↑ 1 more line of acme'))), SHORT), null)
})

// Measured on 2026-12-20, same terminal: worktree ps cut the input at 160 characters right after a space, a label in
// parentheses, accented text and long descriptions. Only the space mattered: the cut must be seen before it is trimmed.
const SPACE_Q = 'The acme café team wants to move the weekly stock count from Friday afternoon to Monday morning, because the vans now arrive on Saturday and the Friday numbers are already old when anybody reads them; at the same time accounting closes the month on the last Friday. Which way do we go next quarter?'
const SPACE_ROWS = [
  '  Ask · Decision',
  '  │ The acme café team wants to move the weekly stock count from Friday afternoon to Monday morning, because the vans',
  '  │ now arrive on Saturday and the Friday numbers are already old when anybody reads them; at the same time accounting',
  '  │ closes the month on the last Friday. Which way do we go next quarter?',
  '  ❯ 1. Move to Monday (Recommended)',
  '       The numbers are right for the warehouse, and accounting gets one extra count on the last Friday of each month.',
  '    2. Keep Friday',
  '       Nothing changes for accounting, but the warehouse keeps working with old numbers over the whole weekend.',
  '    3. Type something else',
  '  ↑/↓ to navigate · enter to select · esc to cancel',
]

test('an input cut right after a space is still a cut input', () => {
  assert.equal(SPACE_Q.slice(0, 160).at(-1), ' ')
  const a = asking(SPACE_Q.slice(0, 160), `answer: ${SPACE_Q} (Move to Monday (Recommended) · Keep Friday)`)
  const form = readForm(screen([RULE, ...SPACE_ROWS]), a)
  assert.deepEqual(form?.questions[0].options.map((o) => o.label), ['Move to Monday (Recommended)', 'Keep Friday'])
  assert.equal(form?.questions[0].question, SPACE_Q)
  // A short input that ends in a space is not cut: it must be the whole question
  assert.equal(readForm(screen([RULE, ...SPACE_ROWS]), asking('The acme café team ', a.programStatus!.message!)), null)
})

test('a cut message reads dashes, arrows, bullets and check marks as one cell each', () => {
  // Measured on 2026-12-20 in Orca's terminal and in the wrap of Claude Code 2.1.353: each takes one cell
  for (const ch of ['\u2013', '\u2014', '\u2022', '\u2190', '\u2191', '\u2192', '\u2193', '\u2713', '\u2714']) {
    // About as long as the line it replaces (one character shorter): the widest row sets where a label could have wrapped
    const desc = `Two counts in the last week ${ch} more work for the warehouse ${ch} both teams get what they need`
    const rows = CUT_ROWS.map((r) => r.replace('Two counts in the last week, more work for the warehouse but both teams get what they need', desc))
    const f = readForm(screen(['● Earlier acme words', RULE, ...rows]), CUT)
    assert.equal(f?.questions[0].options[0].description, desc, `U+${ch.charCodeAt(0).toString(16)}`)
  }
  // In a label of the screen too, when it cannot have wrapped
  const label = CUT_ROWS.map((r) => r.replace('Keep Friday', 'Keep Friday \u2192 as now'))
  assert.equal(readForm(screen(['● Earlier acme words', RULE, ...label]), CUT)?.questions[0].options[1].label, 'Keep Friday \u2192 as now')
  // The Latin signs either side of the soft hyphen are still one cell each
  for (const ch of ['\u00ac', '\u00ae']) {
    const rows = CUT_ROWS.map((r) => r.replace('Nothing changes', `Nothing ${ch}changes`))
    assert.equal(readForm(screen(['● Earlier acme words', RULE, ...rows]), CUT)?.questions[0].options[1].description, `Nothing ${ch}changes`, `U+${ch.charCodeAt(0).toString(16)}`)
  }
})

test('a cut message still refuses what can take two cells or none, and a label that may have wrapped', () => {
  const cases: [string, string][] = [['wide', '\u6771'], ['emoji', '\u2705'], ['combining', '\u0301'], ['zero width', '\u200b'], ['variation selector', '\u2714\ufe0f'], ['soft hyphen', '\u00ad']]
  // Neighbours of the added characters that were not measured stay out: the set is exact, not a range
  for (const ch of ['\u2012', '\u2015', '\u2021', '\u2023', '\u218f', '\u2194', '\u21d2', '\u2212', '\u2712', '\u2715', '\u2028']) cases.push([`U+${ch.charCodeAt(0).toString(16)}`, ch])
  for (const [what, ch] of cases) {
    const rows = CUT_ROWS.map((r) => r.replace('Nothing changes', `Nothing ${ch}changes`))
    assert.equal(readForm(screen(['● Earlier acme words', RULE, ...rows]), CUT), null, what)
  }
  // The added characters do not loosen the wrap check: a first line as wide as the widest row still gives no form
  const wide = '  \u276f 1. Monday count, with an extra Friday count at the end of every month and one more in \u2014\u2192\u2022 middle'
  assert.equal(wide.length, 100)
  assert.equal(readForm(screen(['● Earlier acme words', RULE, ...CUT_ROWS.map((r) => (r.includes('1. Monday') ? wide : r))]), CUT), null, 'a label that may have wrapped')
})
