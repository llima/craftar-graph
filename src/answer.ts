// The one way an answer to an open question reaches a Claude Code terminal (the user's ruling of 2026-12-19): on the
// person's click, one Esc that closes the question, then one message. No other key, no retry, nothing by itself.

import { createHash } from 'node:crypto'
import { answered, answersFor, answerText, readForm, type Form } from './question'
import { closeQuestion, readScreen, readWorktrees, isRefused, sendAdmitted, sendToTerminal, type CliRunner } from './sources'
import { checkSendText } from './send-text'
import type { RawAgent } from './types'

/** The agent a drawer was opened on. */
export type Target = { id: string; handle: string; session: string | null }
/**
 * why: the strings.ts key of what happened. closed: the Esc was sent, so the question is gone and the answer is not
 * there. unconfirmed: the message may have arrived.
 */
export type Outcome = { ok: true } | { ok: false; why: string; closed?: true; unconfirmed?: true }

/** How long the agent has to come back to its prompt after the Esc, and the pause between two looks. */
export const IDLE_MS = 5_000
const LOOK_MS = 150
/** How long after the Esc a question open for minutes may report its idle with no tool named: measured at the Esc itself. */
const ESC_LANDS_MS = 2_000

/** Tells one open question from another, also from the same one asked again. */
export function keyOf(form: Form, a: RawAgent): string {
  return createHash('sha256').update(JSON.stringify([form.questions.map((q) => [q.header, q.question, q.multi, q.options.map((o) => o.label)]), a.stateStartedAt ?? null])).digest('hex')
}

export const isClaude = (a: { agentType?: string | null }): boolean => (a.agentType ?? '').toLowerCase() === 'claude'

async function look(run: CliRunner, t: Target): Promise<RawAgent | null> {
  const a = (await readWorktrees(run)).flatMap((w) => w.agents ?? []).find((x) => x.paneKey === t.id)
  return a && a.hasLivePty !== false && a.address === t.handle && (a.orcaSessionId ?? null) === t.session && isClaude(a) ? a : null
}

const orNull = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null)

export async function answerQuestion(
  run: CliRunner,
  t: Target,
  key: unknown,
  given: unknown,
  clock: { now: () => number; wait: (ms: number) => Promise<void> } = { now: Date.now, wait: (ms) => new Promise((r) => setTimeout(r, ms)) }
): Promise<Outcome> {
  const no = (why: string): Outcome => ({ ok: false, why })
  let a: RawAgent | null
  try {
    a = await look(run, t)
  } catch {
    return no('cg.chat.checkFailed')
  }
  if (!a) return no('cg.chat.agentGone')
  if (a.programStatus?.kind === 'permission') return no('cg.ask.permission')
  if (a.programStatus?.state !== 'blocked' || a.programStatus.kind !== 'question') return no('cg.ask.none')

  // Last before the Esc: the screen. What is sent is made of what it says now, never of what the page gave back
  const form = readForm(await orNull(readScreen(run, t.handle)), a)
  if (!form) return no('cg.ask.unread')
  if (keyOf(form, a) !== key) return no('cg.ask.changed')
  if (form.typed) return no('cg.ask.typed')
  const answers = answersFor(form.questions, given)
  if (!answers || !answers.every(answered)) return no('cg.ask.incomplete')
  const text = answerText(form.questions, answers)
  const reason = checkSendText(text)
  if (reason !== null) return no(reason)
  if (!sendAdmitted(t.handle, text)) return no('cg.chat.notAdmitted')

  const escAt = clock.now()
  try {
    await closeQuestion(run, t.handle)
  } catch {
    return no('cg.ask.escLost')
  }

  const closed = (why: string): Outcome => ({ ok: false, why, closed: true })
  const until = clock.now() + IDLE_MS
  let why = 'cg.ask.notIdle'
  // Closed only once a look shows something else than this question waiting
  let open = true
  // Anything but this question or idle seen after the Esc: an idle with no tool named is then another turn's
  let strayed = false
  for (;;) {
    const now = await orNull(look(run, t))
    if (now) open = now.programStatus?.state === 'blocked' && now.programStatus.kind === 'question' && now.toolInput === a.toolInput && now.stateStartedAt === a.stateStartedAt
    if (now?.programStatus?.kind === 'permission') return closed('cg.ask.notIdle')
    if (now && !open && now.programStatus?.state !== 'idle') strayed = true
    // Still this question, now closed: idle after anything else is not the prompt this answer was for. Measured: a
    // question open some minutes comes back with no tool named, its state started at the Esc. stateStartedAt is Orca's
    // epoch milliseconds, read on this machine, as clock.now() is
    const same = now?.toolName === a.toolName && now?.toolInput === a.toolInput
    const at = now?.stateStartedAt
    const bare = !strayed && now?.toolName == null && now?.toolInput == null && typeof at === 'number' && at >= escAt && at <= escAt + ESC_LANDS_MS
    if (now?.programStatus?.state === 'idle' && (same || bare)) {
      const s = (await orNull(readScreen(run, t.handle))) as { source?: unknown; draft?: unknown; tail?: unknown } | null
      // What was typed in the terminal before would stick to the message
      if (s?.source === 'screen' && s.draft) return closed('cg.ask.draft')
      if (s?.source === 'screen' && Array.isArray(s.tail) && !s.tail.some((l) => String(l).trimEnd().endsWith('esc to cancel'))) {
        // Measured: an empty prompt is this mark alone, also when Orca names the draft apart
        const prompt = s.tail.map((l) => String(l).trim()).filter((l) => l.startsWith('❯')).pop()
        // Seen too late, it gets nothing either
        if (prompt === '❯' && clock.now() < until) break
        if (prompt && prompt !== '❯') why = 'cg.ask.draft'
      }
    }
    if (clock.now() >= until) return open ? no('cg.ask.stillOpen') : closed(why)
    await clock.wait(LOOK_MS)
  }

  try {
    await sendToTerminal(run, t.handle, text)
    return { ok: true }
  } catch (e) {
    // After any error the message may have arrived
    return { ok: false, why: isRefused(e) ? 'cg.ask.refused' : 'cg.ask.notConfirmed', closed: true, unconfirmed: true }
  }
}
