// The question form of the drawer: what a Claude Code terminal shows of an open question, read from its screen, and the
// message that answers it. Pure: no Node import, no DOM. Used by the worker and by the Canvas.

import type { RawAgent } from './types'

export type AskedOption = { label: string; description: string }
/** options: empty when the terminal does not show them (it shows those of one question at a time). */
export type Asked = { header: string; question: string; options: AskedOption[]; multi: boolean }
/** typed: the terminal's own free text line holds text, or is ticked. */
export type Form = { questions: Asked[]; typed: boolean }
/** What the person chose and wrote for one question: the places of the options, and free text. */
export type Answer = { picks: number[]; text: string }

const flat = (s: string): string => s.replace(/\s+/g, ' ').trim()
/** worktree ps cuts a tool's input at 160 characters. */
const INPUT_CUT = 160
/** and a question's message at 400, its last character then the mark. */
const MESSAGE_CUT = 400
/** A character a terminal draws one cell wide, for sure: the wrap check counts characters, so a row holding any other
 * (two cell East Asian or emoji, or a combining mark or a zero width one that draws nothing) gives no cut form. The
 * dashes, the bullet, the four arrows and the two check marks were measured one cell each, both in Orca's terminal and
 * where Claude Code wraps a row; each is named, never a range around it. The soft hyphen, drawn in no cell, is left out. */
const ONE_CELL = /^[\x20-\x7e\u00a0-\u00ac\u00ae-\u024f\u2013\u2014\u2018-\u201f\u2022\u2026\u2190-\u2193\u2713\u2714]*$/

const RULE = /^\s*─{8,}\s*$/
const ROW = /^ {2}(?:❯| ) (\d+)\. (?:\[([ ✔])\] )?(.*)$/
const FOOTER = /enter to (?:select|submit)|space to toggle/
/** A short pane: the line that says how many rows of the form scrolled out of sight. */
const SCROLLED = /^\s*[↑↓] \d+ more lines?$/
/** A session with a name (`claude --name`): Claude Code draws it in one more rule below the footer, from the first
 * column, the name closed by one rule character. */
const NAMED_RULE = /^─{8,} \S.* ─$/

/** An open question, as worktree ps gives it: its text, or null when none is open. */
export function askedText(a: RawAgent): string | null {
  const p = a.programStatus
  return p?.state === 'blocked' && p.kind === 'question' && typeof p.message === 'string' ? flat(p.message).replace(/^answer: /, '') : null
}

/**
 * The form on a terminal's screen; null unless all of it is understood. The question and every label must also be, word
 * for word, what worktree ps says, so a half drawn or wrapped screen never gives an option another name. When worktree
 * ps cut its message, what it kept must start what the screen says, and each label is its row's first line, only when
 * that line cannot have wrapped and no row can hide below.
 */
export function readForm(screen: unknown, a: RawAgent): Form | null {
  const s = screen as { source?: unknown; tail?: unknown; truncated?: unknown; limited?: unknown } | null
  const said = askedText(a)
  if (said === null || a.toolName !== 'AskUserQuestion' || typeof a.toolInput !== 'string') return null
  if (!s || s.source !== 'screen' || s.truncated || s.limited || !Array.isArray(s.tail)) return null
  const all = s.tail.map((l) => String(l).replace(/\u00a0/g, ' ').trimEnd())
  const drawn = all.slice(all.map((l) => RULE.test(l)).lastIndexOf(true) + 1)
  const below = drawn.some((l) => SCROLLED.test(l) && l.trim().startsWith('↓'))
  const lines = drawn.filter((l) => l !== '' && !SCROLLED.test(l))
  // Only the very last line, and only once: anything else below the footer still gives no form
  if (NAMED_RULE.test(lines[lines.length - 1] ?? '')) lines.pop()
  const footer = lines.pop() ?? ''
  if (!footer.endsWith('esc to cancel') || !FOOTER.test(footer)) return null

  // "Ask · Colour" for one question, "Ask  Colour   Sizes ✔   Submit" for tabs
  const head = (lines.shift() ?? '').match(/^ {2}Ask( · | {2,})(.+)$/)
  if (!head) return null
  let headers = [head[2].trim()]
  if (head[1] !== ' · ') {
    headers = head[2].split(/ {2,}/).map((h) => h.replace(/ ✔$/, '').trim())
    if (headers.pop() !== 'Submit' || headers.length === 0) return null
  }

  const first = lines.findIndex((l) => ROW.test(l))
  if (first < 1) return null
  const question = flat(lines.slice(0, first).map((l) => l.replace(/^ {2}│ /, '')).join(' '))

  const rows: { box: string | undefined; text: string[]; first: number }[] = []
  // The widest row drawn: no line of the options is wider than where Claude Code wraps them
  let width = 0
  for (const l of lines.slice(first)) {
    const row = l.match(ROW)
    if (row) {
      if (Number(row[1]) !== rows.length + 1) return null
      rows.push({ box: row[2], text: [row[3].trim()], first: l.length })
      width = Math.max(width, l.length)
    } else if (/^ {5,}\S/.test(l) || /^ {2}❯ {4}\S/.test(l)) {
      rows[rows.length - 1].text.push(l.replace('❯', ' ').trim())
      width = Math.max(width, l.length)
    }
    else return null
  }
  const multi = rows[0].box !== undefined
  if (rows.some((r) => (r.box !== undefined) !== multi)) return null
  const own = rows.pop()
  if (!own || rows.length === 0) return null
  if (multi && !/^(?:Next|Submit)$/.test(own.text.pop() ?? '')) return null

  // The labels, one by one, along what worktree ps says; the rest of a row is its description
  const before = `${question} (`
  const options: AskedOption[] = []
  if (said.startsWith(before) && said.endsWith(')')) {
    let rest = said.slice(before.length, -1)
    for (const [i, r] of rows.entries()) {
      const end = i === rows.length - 1
      const n = r.text.findIndex((_, k) => {
        const label = flat(r.text.slice(0, k + 1).join(' '))
        return label !== '' && (end ? rest === label : rest.startsWith(`${label} · `))
      })
      if (n < 0) return null
      const label = flat(r.text.slice(0, n + 1).join(' '))
      options.push({ label, description: flat(r.text.slice(n + 1).join(' ')) })
      rest = rest.slice(label.length + 3)
    }
  } else {
    // worktree ps cuts the message at 400 characters and marks it: the labels are then the screen's, each its row's
    // first line, and only when the next line's first word would have fit on it, so that the label cannot have wrapped
    const stem = said.endsWith('…') && (a.programStatus?.message ?? '').length >= MESSAGE_CUT ? said.slice(0, -1).trimEnd() : ''
    if (stem === '' || below) return null
    // The free text row too: its lines count towards the width
    if (![...rows, own].every((r) => r.text.every((l) => ONE_CELL.test(l)))) return null
    for (const r of rows) {
      const next = r.text[1]?.split(' ')[0]
      if (next !== undefined && r.first + 1 + next.length > width) return null
      options.push({ label: flat(r.text[0]), description: flat(r.text.slice(1).join(' ')) })
    }
    // What worktree ps kept must be the start of what the screen says
    if (!`${question} (${options.map((o) => o.label).join(' · ')})`.startsWith(stem)) return null
  }

  const input = flat(a.toolInput)
  // Measured before flat: a cut that ends in a space would otherwise look one character short of it
  const cut = a.toolInput.length >= INPUT_CUT || input.endsWith('…')
  const whole = input.replace(/…$/, '')
  if (headers.length === 1 ? whole !== question && !(cut && question.startsWith(whole)) : !whole.startsWith(`${question}, `) && !(cut && `${question}, `.startsWith(whole))) return null
  // The other questions' texts run together there: told apart only when there is one
  const second = headers.length === 2 && !cut ? whole.slice(question.length + 2) : ''
  return {
    questions: headers.map((header, i) => (i === 0 ? { header, question, options, multi } : { header, question: second, options: [], multi: false })),
    typed: own.text.join(' ') !== 'Type something else' || own.box === '✔',
  }
}

/** The answers as the page sends them; null when they do not fit the form. */
export function answersFor(questions: readonly Asked[], x: unknown): Answer[] | null {
  if (!Array.isArray(x) || x.length !== questions.length) return null
  const out: Answer[] = []
  for (const [i, q] of questions.entries()) {
    const a = x[i] as { picks?: unknown; text?: unknown } | null
    if (!a || typeof a.text !== 'string' || !Array.isArray(a.picks)) return null
    const picks = a.picks as number[]
    if (picks.some((p) => !Number.isInteger(p) || p < 0 || p >= q.options.length) || new Set(picks).size !== picks.length || (!q.multi && picks.length > 1)) return null
    out.push({ picks: [...picks].sort((m, n) => m - n), text: a.text.trim() })
  }
  return out
}

export const answered = (a: Answer): boolean => a.picks.length > 0 || a.text.trim() !== ''

/** The one message that carries every question and its answer. What has no answer is left out, and so are the plugin's own lines when this answer did not close the question. */
export function answerText(questions: readonly Asked[], answers: readonly Answer[], closedHere = true): string {
  const parts = questions.flatMap((q, i) => {
    const a = answers[i]
    if (!a || !answered(a)) return []
    const labels = a.picks.map((p) => q.options[p].label).join('; ')
    const text = a.text.trim()
    return [`Question: ${q.question || q.header}\nMy answer: ${labels && text ? `${labels}\nI add: ${text}` : labels || text}`]
  })
  if (!closedHere) return parts.join('\n\n')
  return ['I answered your question outside the terminal, so it was closed there. I did not decline it.', ...parts, 'Please go on with this answer. When you need another decision from me, ask with AskUserQuestion again: I see those questions and answer them this way.'].join('\n\n')
}
