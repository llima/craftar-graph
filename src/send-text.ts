// Pure module for validating send text. Used by both worker (sources.ts) and canvas (drawer-controller.ts).

/** Control characters that are not allowed in send text. */
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/

/** Maximum length of a send text. */
export const SEND_TEXT_MAX = 4000

/**
 * Validates text for sending. Returns null if valid, else the strings.ts key of the reason.
 * Checked in order: not a string or empty after trim (cg.chat.empty), length > 4000 (cg.chat.tooLong),
 * control characters (cg.chat.control), starts with dash (cg.chat.dash).
 */
export function checkSendText(text: unknown): string | null {
  if (typeof text !== 'string' || text.trim() === '') return 'cg.chat.empty'
  if (text.length > SEND_TEXT_MAX) return 'cg.chat.tooLong'
  if (CONTROL_CHAR_RE.test(text)) return 'cg.chat.control'
  if (text.charAt(0) === '-') return 'cg.chat.dash'
  return null
}
