// Pure module for chat drawer types and helpers. No Node import, no DOM.

export type ConvMessage = { role: 'user' | 'assistant' | 'tool'; text: string; name?: string; state?: string }

export type Conversation = { at: number; messages: ConvMessage[] }

export type ConversationSource = {
  conversationOf(sessionId: string): Conversation | null
  prioritize(sessionId: string): void
}

export type ChatCard = {
  id: string
  name: string
  engine: string
  state: 'working' | 'waiting' | 'done'
  project: string | null
  branch: string | null
  kind: 'chat' | 'terminal'
  /** How the card looks on the Canvas, finer than its state: a coordinator that waits for its workers. */
  look?: 'working' | 'needs' | 'waits' | 'done'
  /** The card of a bot on the Canvas: the drawer sends as for any card, with no Open in Orca. */
  bot?: boolean
  /** The address the card's agent is reached at (term_ or orca_session_id:); null when Orca gives none. */
  handle?: string | null
  /** The agent's Orca session id, whose conversation the drawer shows; null when Orca gives none. */
  session?: string | null
  /** The question the agent has open, as Orca gives it (masked). */
  asks?: string
  /** When it began to wait: the same words asked again are another question. */
  askedAt?: number | null
  /** The card's agent is a coordinator in the tree (its role): a Close terminal question says so. */
  coordinator?: boolean
}

/** An agent type Orca gave no name for: empty, or unknown in any case. */
export const isUnknownEngine = (engine: string | null | undefined): boolean =>
  !engine || engine.trim() === '' || engine.trim().toLowerCase() === 'unknown'

/**
 * What a drawer offers for a card. Send: not for a card with no address, nor a terminal Orca does not see as an agent
 * (engine empty or unknown), which the worker refuses too. Open in Orca: a terminal agent's card only, never a bot's.
 * Close terminal: a terminal agent's card with its address, never a chat's or a bot's.
 */
export function drawerActions(card: ChatCard): { send: boolean; openInOrca: boolean; close: boolean } {
  const terminal = card.kind === 'terminal'
  return {
    // Only a terminal agent gets the drawer's Send; replying in a chat waits until its form is measured in Orca
    send: terminal && card.handle !== null && !isUnknownEngine(card.engine),
    openInOrca: terminal && !card.bot,
    close: terminal && !card.bot && typeof card.handle === 'string' && card.handle.startsWith('term_'),
  }
}

/** The question a first press on Close terminal asks: what closing ends, in the words of the agent's own program. */
export function closeAsk(card: Pick<ChatCard, 'engine' | 'state' | 'coordinator'>): { title: string; lines: string[] } {
  const title = card.state === 'working' ? 'Close this agent\u2019s terminal? It is working.' : 'Close this agent\u2019s terminal?'
  const session = card.engine.trim().toLowerCase() === 'claude'
    ? 'The process ends. Claude keeps its session on disk, and you can resume it.'
    : 'The process ends. Its session stays on disk.'
  return { title, lines: [...(card.coordinator ? ['It coordinates a run of agents.'] : []), session] }
}

export type ChatItem =
  | { kind: 'message'; role: 'user' | 'assistant'; text: string }
  | { kind: 'tools'; summary: string; lines: string[] }

/**
 * Groups conversation messages into ChatItems.
 * Consecutive tool entries become one tools item; user and assistant entries are one message item each.
 * Entries with empty text after trim are dropped.
 */
export function groupConversation(messages: ConvMessage[]): ChatItem[] {
  const items: ChatItem[] = []
  let toolBatch: ConvMessage[] = []

  const flushTools = (): void => {
    if (toolBatch.length === 0) return
    const names: string[] = []
    const lines: string[] = []
    for (const m of toolBatch) {
      const name = m.name ?? 'tool'
      if (!names.includes(name)) names.push(name)
      lines.push(`${name} ${m.text}`.trim())
    }
    const count = toolBatch.length
    const summary = `${count} tool${count === 1 ? '' : 's'}: ${names.join(', ')}`
    items.push({ kind: 'tools', summary, lines })
    toolBatch = []
  }

  for (const m of messages) {
    if (m.role === 'tool') {
      toolBatch.push(m)
    } else {
      flushTools()
      const text = m.text.trim()
      if (text === '') continue
      items.push({ kind: 'message', role: m.role, text: m.text })
    }
  }
  flushTools()

  return items
}

/**
 * Builds the header info from a ChatCard.
 * state: Working, Waiting for you, or Done.
 * where: project and branch joined by middle dot, or whichever exists, or empty.
 */
export function headerOf(card: ChatCard): { name: string; engine: string; state: string; where: string } {
  let state: string
  switch (card.state) {
    case 'working':
      state = card.look === 'waits' ? 'Waits for workers' : 'Working'
      break
    case 'waiting':
      state = 'Waiting for you'
      break
    case 'done':
      state = 'Done'
      break
  }

  let where = ''
  if (card.project && card.branch) {
    where = `${card.project} \u00B7 ${card.branch}`
  } else if (card.project) {
    where = card.project
  } else if (card.branch) {
    where = card.branch
  }

  return { name: card.name, engine: card.engine, state, where }
}

/** The reply box's placeholder and hint: only a terminal agent's drawer has one. */
export function composeOf(): { placeholder: string; hint: string } {
  return {
    placeholder: 'Reply to this agent',
    hint: "Goes to the agent's terminal only when you press Send. Enter sends, Shift+Enter breaks the line.",
  }
}

/**
 * Formats the read time label. Returns empty string for null, else "Read at HH:MM" in local time.
 */
export function readAtLabel(at: number | null): string {
  if (at === null) return ''
  const d = new Date(at)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `Read at ${hh}:${mm}`
}

/**
 * What the drawer draws: Send and Open in Orca as drawerActions offers them, neither once the drawer has moved (its
 * card is on another session now). Send again: only after a send Orca did not confirm. The line that says why sits
 * outside the reply box.
 */
export function shownActions(s: { card: ChatCard; moved?: boolean; unconfirmed?: boolean; question?: unknown }): { send: boolean; sendAgain: boolean; openInOrca: boolean; close: boolean } {
  const can = drawerActions(s.card)
  // The question's form has its own button; Orca refuses a message while a question is open
  const send = can.send && !s.moved && !s.question
  return { send, sendAgain: send && s.unconfirmed === true, openInOrca: can.openInOrca && !s.moved, close: can.close && !s.moved }
}

/**
 * What the drawer's conversation shows, as one key: the card, the items, the sent echoes and the read time. The drawer
 * redraws the conversation only when it changes, so a keystroke or a header refresh keeps the scroll and the open
 * tool groups.
 */
export function convKey(s: { card: { id: string } | null; items: ChatItem[]; sent: { text: string; at: number }[]; at: number | null }): string {
  return JSON.stringify([s.card?.id ?? null, s.items, s.sent, s.at])
}

/** One open question of a card, told from the next one even when the words are the same; undefined when none is open. */
export const askId = (c: Pick<ChatCard, 'asks' | 'askedAt'>): string | undefined => (c.asks ? `${c.askedAt ?? ''} ${c.asks}` : undefined)
