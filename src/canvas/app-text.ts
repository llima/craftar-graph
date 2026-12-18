// Craftar Graph's Canvas: the words of a failed read, masked like every other session text.

import { maskSecrets } from '../console'

/** The one line said at the top of the Canvas when a read fails; null when nothing failed. */
export function canvasErrorText(e: unknown): string | null {
  if (e == null || e === '') return null
  const message = e instanceof Error ? e.message : String(e)
  return `Could not read Orca: ${maskSecrets(message)}`
}
