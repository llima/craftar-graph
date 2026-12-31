// Controller for the chat drawer. No DOM, pure logic.

import { askId, drawerActions, groupConversation, type ChatCard, type ChatItem, type ConvMessage } from '../chat'
import { checkSendText } from '../send-text'
import { t } from '../i18n'
import { maskSecrets, maskedLine } from '../console'
import { answered, answerText, type Answer, type Asked } from '../question'
import type { ShownQuestion } from './question-form'

export type DrawerState = {
  open: boolean
  card: ChatCard | null
  items: ChatItem[]
  at: number | null
  text: string
  inFlight: boolean
  error: string | null
  sent: { text: string; at: number }[]
  /** The card's agent is now on another session than the one this drawer was opened on. */
  moved?: boolean
  /** The last send was not confirmed and may have arrived: Send and Enter hold until Send again, or an emptied box. */
  unconfirmed?: boolean
  /** The form of the open question, with what the person chose so far. */
  question?: ShownQuestion | null
  /** The open question has no form here: only its text is shown. */
  noForm?: boolean
  /** This drawer closed the question its card may still name until the next read. */
  closedAsk?: string
  /** Close terminal: asked (waits for the second press), closing (sent), closed (Orca took it). */
  closing?: 'ask' | 'closing' | 'closed' | null
}

/** How long a Close terminal question stands before it lapses unanswered. */
export const CLOSE_ASK_MS = 30_000

type Deps = {
  request: (name: string, input: unknown) => Promise<unknown>
  render: (state: DrawerState) => void
}

export function createDrawerController(deps: Deps): {
  open(card: ChatCard): void
  update(): void
  sync(card: ChatCard | null): void
  close(): void
  input(text: string): void
  key(e: { key: string; shiftKey: boolean; isComposing?: boolean }): boolean
  send(): void
  sendAgain(): void
  openInOrca(): void
  pick(question: number, option: number): void
  write(question: number, text: string): void
  sendAnswer(): void
  askClose(): void
  confirmClose(): void
  cancelClose(): void
  state(): DrawerState
} {
  const { request, render } = deps

  let state: DrawerState = {
    open: false,
    card: null,
    items: [],
    at: null,
    text: '',
    inFlight: false,
    error: null,
    sent: [],
  }

  // The error a read put up, which the next successful read takes down (a send's error stays)
  let readError: string | null = null
  // When the Close terminal question was asked; it lapses after CLOSE_ASK_MS
  let askedCloseAt = 0

  /** Why a drawer offers no reply box, said from the moment it opens; null when it can send. */
  function cannotSendLine(card: ChatCard): string | null {
    if (drawerActions(card).send) return null
    if (card.kind === 'chat') return t('cg.chat.chatNotYet')
    return t(card.handle === null ? 'cg.chat.noSession' : 'cg.chat.noAgent')
  }

  function emit(): void {
    render({ ...state, items: [...state.items], sent: [...state.sent] })
  }

  function doRead(cardId: string): void {
    // The answer belongs to this drawer state only: after a close or another open it paints nothing
    const readFrom = state
    const session = state.card?.id === cardId ? state.card.session : undefined
    const fail = (message: string): void => {
      // The reason a drawer cannot send stays: a failed read of such a card says less than it does
      if (readFrom.card && cannotSendLine(readFrom.card) !== null) return
      // So does a send's own line: only a read's error gives way to another
      if (readFrom.error !== null && readFrom.error !== readError) return
      readFrom.error = message
      readError = message
      if (state === readFrom) emit()
    }
    request('graph.chat.read', { id: cardId, ...(session !== undefined ? { session } : {}) })
      .then((r) => {
        const res = r as { ok: boolean; at?: number | null; messages?: ConvMessage[]; message?: string }
        if (state !== readFrom || state.card?.id !== cardId) return
        if (res.ok) {
          state.items = groupConversation(res.messages ?? [])
          state.at = res.at ?? null
          // A sent message the batch read after it already holds leaves the local list
          const readAt = state.at
          if (readAt !== null) state.sent = state.sent.filter((s) => s.at > readAt)
          if (readError !== null && state.error === readError) state.error = null
          readError = null
          emit()
        } else {
          fail(res.message ?? 'Unknown error')
        }
      })
      .catch((e) => {
        if (state !== readFrom || state.card?.id !== cardId) return
        fail(maskedLine(e instanceof Error ? e.message : String(e)))
      })
  }

  // Reads of the form can come back out of order: one older than the last seen says nothing
  let asking = 0
  let seen = 0

  /** The form goes; what the person had answered moves to the reply box, after what that already holds. */
  function dropQuestion(s: DrawerState, text: string): void {
    s.question = null
    s.text = s.text.trim() === '' ? text : `${s.text}\n\n${text}`
  }

  /** The question on the form is no longer the one that is open. */
  function letGo(): void {
    const q = state.question
    state.question = null
    if (!q || !q.answers.some(answered)) return
    dropQuestion(state, answerText(q.questions, q.answers, false))
    if (!state.moved) state.error = held(state, t(q.unsure ? 'cg.ask.notConfirmed' : 'cg.ask.dropped'))
    if (q.unsure) state.unconfirmed = true
  }

  /** Follows the card's open question: its form is read while it is open, and goes when it is not. */
  function followQuestion(): void {
    const card = state.card
    if (!card || state.inFlight) return
    if (!card.asks || state.moved) {
      letGo()
      state.closedAsk = undefined
      state.noForm = false
      return
    }
    const asks = askId(card)!
    if (state.question && state.question.asks !== asks) {
      letGo()
      state.noForm = false
    }
    // Closed from here: the card names it until the next read
    if (state.closedAsk === asks) return
    if (card.engine !== 'claude' || !drawerActions(card).send) {
      state.noForm = true
      return
    }
    const readFrom = state
    const mine = ++asking
    request('graph.question.read', { id: card.id, shown: card.handle, shownSession: card.session ?? null })
      .then((r) => {
        const form = (r as { form?: { key: string; askedAt?: number | null; questions: Asked[] } | null } | null)?.form
        if (state !== readFrom || state.inFlight || state.moved || askId(state.card!) !== asks || mine < seen) return
        // The worker can be one snapshot ahead: the form of a newer question waits for its card
        if (form && (form.askedAt ?? null) !== (state.card?.askedAt ?? null)) return
        seen = mine
        // A screen caught half drawn takes no form down: the answer is checked against the terminal again before it goes
        if (!form && !state.question && !state.noForm) {
          state.noForm = true
          emit()
        }
        if (!form || form.key === state.question?.key) return
        letGo()
        state.closedAsk = undefined
        state.noForm = false
        state.question = { key: form.key, asks, questions: form.questions, answers: form.questions.map(() => ({ picks: [], text: '' })) }
        emit()
      })
      .catch(() => { /* the drawer keeps showing the question's text */ })
  }

  /** A change to one answer; it sends nothing. */
  function change(i: number, f: (a: Answer, q: Asked) => Answer): void {
    const q = state.question
    if (!q?.answers[i] || state.inFlight) return
    state.question = { ...q, answers: q.answers.map((a, k) => (k === i ? f(a, q.questions[i]) : a)) }
    if (!state.unconfirmed) state.error = null
    emit()
  }

  /** An unconfirmed send holds the drawer, unless the box was emptied while it was on its way. */
  function hold(sentFrom: DrawerState): void {
    if (sentFrom.text.trim() !== '') sentFrom.unconfirmed = true
  }

  /** A later line while held keeps saying that the earlier text may have arrived. */
  function held(s: DrawerState, line: string): string {
    return s.unconfirmed ? t('cg.chat.earlier', { line }) : line
  }

  /** One send of the box's text, on the person's own action. */
  function deliver(): void {
    if (!state.open || !state.card) return
    if (state.inFlight) return
    if (state.moved) {
      state.error = held(state, t('cg.chat.moved'))
      emit()
      return
    }
    if (!drawerActions(state.card).send) {
      state.error = held(state, t(state.card.handle === null ? 'cg.worker.agentNotFound' : 'cg.chat.notRecognized'))
      emit()
      return
    }

    const reason = checkSendText(state.text)
    if (reason !== null) {
      state.error = held(state, t(reason))
      emit()
      return
    }

    const cardId = state.card.id
    const text = state.text
    // The answer belongs to this drawer state only: after a close or another open it changes nothing
    const sentFrom = state

    state.inFlight = true
    emit()

    const shown = state.card.handle
    const shownSession = state.card.session
    request('graph.chat.send', {
      id: cardId,
      text,
      ...(typeof shown === 'string' ? { shown } : {}),
      ...(shownSession !== undefined ? { shownSession } : {}),
    })
      .then((r) => {
        const res = r as { ok: boolean; message?: string; unconfirmed?: boolean }
        if (res.ok) {
          sentFrom.unconfirmed = false
          // The echo is masked like every session text the Canvas shows
          sentFrom.sent.push({ text: maskSecrets(text), at: Date.now() })
          if (sentFrom.text === text) sentFrom.text = ''
          sentFrom.error = null
        } else {
          if (res.unconfirmed) {
            hold(sentFrom)
            sentFrom.error = res.message ?? t('cg.chat.notConfirmed')
          } else {
            sentFrom.error = held(sentFrom, res.message ?? t('cg.chat.notConfirmed'))
          }
        }
      })
      .catch(() => {
        hold(sentFrom)
        sentFrom.error = t('cg.chat.notConfirmed')
      })
      .finally(() => {
        sentFrom.inFlight = false
        if (state === sentFrom) emit()
      })
  }

  return {
    open(card: ChatCard): void {
      state = {
        open: true,
        card,
        items: [],
        at: null,
        text: '',
        inFlight: false,
        error: cannotSendLine(card),
        sent: [],
      }
      readError = null
      followQuestion()
      emit()
      doRead(card.id)
    },

    update(): void {
      // A moved drawer reads nothing more: the card's conversation now belongs to another session
      if (!state.open || !state.card || state.moved) return
      doRead(state.card.id)
    },

    /** A new snapshot: the open card with its new header, the draft kept; null when its agent is gone. */
    sync(card: ChatCard | null): void {
      if (!state.open || !state.card) return
      if (card === null) {
        this.close()
        return
      }
      if (card.id !== state.card.id) return
      // The drawer stays on the session it was opened on: another session under the same card is said, never adopted
      const opened = state.card.handle
      const openedSession = state.card.session
      const moved =
        (opened !== undefined && card.handle !== undefined && card.handle !== opened) ||
        (openedSession !== undefined && card.session !== undefined && card.session !== openedSession)
      state.card = {
        ...card,
        ...(state.card.bot ? { bot: true } : {}),
        ...(opened !== undefined ? { handle: opened } : {}),
        ...(openedSession !== undefined ? { session: openedSession } : {}),
      }
      if (moved) {
        state.moved = true
        // A question asked about the session this drawer opened on is not one about the session there now
        if (state.closing === 'ask') state.closing = null
        state.error = held(state, t('cg.chat.moved'))
      } else if (!state.moved) {
        // The reason line follows the card: set while it cannot send, taken down once it can
        const before = state.error
        const line = cannotSendLine(state.card)
        // A read error says less than the reason: the reason takes its place
        if (line !== null && (before === null || before === readError)) state.error = line
        if (line === null && (before === t('cg.chat.noSession') || before === t('cg.chat.noAgent'))) state.error = null
      }
      followQuestion()
      emit()
    },

    close(): void {
      state = {
        open: false,
        card: null,
        items: [],
        at: null,
        text: '',
        inFlight: false,
        error: null,
        sent: [],
      }
      readError = null
      emit()
    },

    input(text: string): void {
      state.text = text
      // An emptied box gives that message up; any other edit keeps the hold and its line
      if (text.trim() === '') state.unconfirmed = false
      if (!state.unconfirmed) state.error = null
      emit()
    },

    key(e: { key: string; shiftKey: boolean; isComposing?: boolean }): boolean {
      // An Enter that commits an input method's composition is not a send
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        this.send()
        return true
      }
      return false
    },

    send(): void {
      // The last one may have arrived: a second copy goes only by the person's click on Send again
      if (state.unconfirmed) return
      deliver()
    },

    sendAgain(): void {
      if (state.unconfirmed) deliver()
    },

    openInOrca(): void {
      if (!state.open || !state.card) return
      // A moved drawer's card now leads to another session's terminal: nothing to focus from here
      if (state.moved || !drawerActions(state.card).openInOrca) return
      request('graph.open', { id: state.card.id }).catch(() => {
        // Open in Orca is a focus change only; a failure leaves the drawer as it is
      })
    },

    pick(i: number, option: number): void {
      change(i, (a, q) => {
        const on = a.picks.includes(option)
        // Picked again, an option is let go, in a single choice too
        return { ...a, picks: on ? a.picks.filter((p) => p !== option) : q.multi ? [...a.picks, option] : [option] }
      })
    },

    write(i: number, text: string): void {
      change(i, (a) => ({ ...a, text }))
    },

    /** The one action of the form that reaches the terminal, on the person's click. */
    sendAnswer(): void {
      const q = state.question
      const card = state.card
      if (!q || !card || state.inFlight || state.moved || !q.answers.every(answered)) return
      const from = state
      from.inFlight = true
      emit()
      request('graph.question.answer', { id: card.id, shown: card.handle, shownSession: card.session ?? null, key: q.key, answers: q.answers })
        .then((r) => {
          const res = r as { ok: boolean; message?: string; closed?: boolean; unconfirmed?: boolean }
          if (res.ok) {
            from.closedAsk = q.asks
            from.question = null
            from.sent.push({ text: maskSecrets(answerText(q.questions, q.answers)), at: Date.now() })
            if (!from.unconfirmed) from.error = null
            return
          }
          if (res.closed) {
            from.closedAsk = q.asks
            dropQuestion(from, answerText(q.questions, q.answers))
          }
          const line = res.message ?? t('cg.chat.notConfirmed')
          from.error = q.unsure && !res.closed ? t('cg.chat.earlier', { line }) : held(from, line)
          if (res.unconfirmed) from.unconfirmed = true
        })
        .catch(() => {
          // Nothing says how far it came. The form stays while the question does: a second Send answer looks at the terminal first
          from.question = { ...q, unsure: true }
          from.error = t('cg.ask.unknown')
        })
        .finally(() => {
          from.inFlight = false
          if (state === from) emit()
        })
    },

    /** The first press on Close terminal: only asks. */
    askClose(): void {
      if (!state.open || !state.card || state.moved || state.inFlight || state.closing === 'closing' || !drawerActions(state.card).close) return
      state.closing = 'ask'
      askedCloseAt = Date.now()
      state.error = null
      emit()
    },

    /** The second press: one close of the card's terminal, the address and session this drawer shows. */
    confirmClose(): void {
      const card = state.card
      if (!state.open || !card || state.closing !== 'ask' || state.inFlight) return
      if (state.moved || !drawerActions(card).close || Date.now() - askedCloseAt > CLOSE_ASK_MS) {
        state.closing = null
        if (Date.now() - askedCloseAt > CLOSE_ASK_MS) state.error = t('cg.close.lapsed')
        emit()
        return
      }
      const from = state
      from.closing = 'closing'
      emit()
      request('graph.agent.close', { id: card.id, shown: card.handle, shownSession: card.session ?? null })
        .then((r) => {
          const res = r as { ok: boolean; message?: string }
          from.closing = res.ok ? 'closed' : null
          from.error = res.ok ? null : res.message ?? t('cg.close.checkFailed')
        })
        .catch(() => {
          from.closing = null
          from.error = t('cg.close.checkFailed')
        })
        .finally(() => {
          if (state === from) emit()
        })
    },

    cancelClose(): void {
      if (state.closing !== 'ask') return
      state.closing = null
      emit()
    },

    state(): DrawerState {
      return { ...state, items: [...state.items], sent: [...state.sent] }
    },
  }
}
