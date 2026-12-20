// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The chat drawer of the approved Canvas mockup (2026-12-18), spec 64 G14. Every text goes in as text: by textContent,
// or, for a message of the conversation, as text nodes of Markdown's fixed elements (markdown.ts); the header's mark is a clone of the mark the card itself shows.

import { drawMarkdown } from './markdown'
import { createDrawerController, type DrawerState } from './drawer-controller'
import { askId, closeAsk, headerOf, composeOf, readAtLabel, shownActions, convKey } from '../chat'
import { checkSendText } from '../send-text'
import { t } from '../i18n'
import { createQuestionForm } from './question-form'
import { cardOf, type CanvasCard } from './model'
import { markNode, type Mark } from './marks'
import type { CanvasSnapshot } from '../canvas-types'

declare const orca: { plugin: { request: <T>(name: string, input: unknown) => Promise<T> } }

/** A card the drawer opens: a Canvas card, marked when it is a bot's. */
export type DrawerCard = CanvasCard & { bot?: boolean; handle?: string | null; session?: string | null }

export type Drawer = {
  /** mark: the icon the card shows on the Canvas (its engine's, or the bot's avatar); the drawer draws a copy. */
  open(card: DrawerCard, mark?: Element | null): void
  /** A card's Close terminal chip: the drawer asks the question; only its own second press closes. */
  askClose(): void
  update(s: CanvasSnapshot): void
  close(): void
}

export function createDrawer(
  root: HTMLElement,
  request: (name: string, input: unknown) => Promise<unknown> = (name, input) =>
    orca.plugin.request(name as never, input as never),
  /** Where the drawer's top edge goes, in pixels: under the Canvas header, as the mockup places it. */
  topOf: () => number = () => 0
): Drawer {
  // Build DOM structure
  const aside = document.createElement('aside')
  aside.className = 'chat'

  // Header
  const header = document.createElement('div')
  header.className = 'ch'

  // The mockup's chIcon: holds the card's own mark
  const iconSlot = document.createElement('span')

  const who = document.createElement('div')
  who.className = 'who'

  const nameB = document.createElement('b')
  const stateSmall = document.createElement('small')
  const stb = document.createElement('span')
  stb.className = 'stb'
  const stbDot = document.createElement('i')
  let shownMark: Mark | null = null
  stb.appendChild(stbDot)
  const stbText = document.createTextNode('')
  stb.appendChild(stbText)
  stateSmall.appendChild(stb)

  const wtl = document.createElement('div')
  wtl.className = 'wtl'

  who.appendChild(nameB)
  who.appendChild(stateSmall)
  who.appendChild(wtl)

  const openInOrcaBtn = document.createElement('button')
  openInOrcaBtn.className = 'tbtn'
  openInOrcaBtn.textContent = 'Open in Orca'

  const closeBtn = document.createElement('button')
  closeBtn.className = 'tbtn xbtn'
  closeBtn.setAttribute('aria-label', 'Close')
  closeBtn.textContent = '\u00D7'

  // Close terminal: named for the terminal, apart from the x that closes the drawer
  const closeTermBtn = document.createElement('button')
  closeTermBtn.className = 'tbtn endbtn'
  closeTermBtn.textContent = 'Close terminal'

  // Its question, asked on the first press; only the second press closes
  const askDiv = document.createElement('div')
  askDiv.className = 'closeask'
  const askTitle = document.createElement('b')
  const askLines = document.createElement('div')
  const askRow = document.createElement('div')
  askRow.className = 'row'
  const askCancel = document.createElement('button')
  askCancel.className = 'tbtn'
  askCancel.textContent = 'Cancel'
  const askYes = document.createElement('button')
  askYes.className = 'tbtn danger'
  askYes.textContent = 'Close terminal'
  askRow.appendChild(askCancel)
  askRow.appendChild(askYes)
  askDiv.appendChild(askTitle)
  askDiv.appendChild(askLines)
  askDiv.appendChild(askRow)

  header.appendChild(iconSlot)
  header.appendChild(who)
  header.appendChild(closeTermBtn)
  header.appendChild(openInOrcaBtn)
  header.appendChild(closeBtn)

  // Conversation area
  const conv = document.createElement('div')
  conv.className = 'conv'

  // Read time line
  const readAtDiv = document.createElement('div')
  readAtDiv.className = 'readat'

  // Compose area
  const compose = document.createElement('div')
  compose.className = 'compose'

  const textarea = document.createElement('textarea')

  const crow = document.createElement('div')
  crow.className = 'crow'

  const hint = document.createElement('div')
  hint.className = 'hint'

  const sendBtn = document.createElement('button')
  sendBtn.className = 'tbtn send'
  sendBtn.textContent = 'Send'

  crow.appendChild(hint)
  crow.appendChild(sendBtn)

  const errDiv = document.createElement('div')
  errDiv.className = 'err'
  const errText = document.createElement('span')
  // Apart from Send, so that a second press there never sends a second copy
  const againBtn = document.createElement('button')
  againBtn.className = 'tbtn again'
  againBtn.textContent = 'Send again'
  errDiv.appendChild(errText)
  errDiv.appendChild(againBtn)

  compose.appendChild(textarea)
  compose.appendChild(crow)

  const form = createQuestionForm({
    pick: (i, option) => controller.pick(i, option),
    write: (i, text) => controller.write(i, text),
    send: () => controller.sendAnswer(),
  })

  aside.appendChild(header)
  aside.appendChild(askDiv)
  aside.appendChild(conv)
  aside.appendChild(readAtDiv)
  aside.appendChild(form.el)
  aside.appendChild(compose)
  // Outside the box: the line a drawer that cannot send opens with stays readable
  aside.appendChild(errDiv)

  root.appendChild(aside)

  // Controller
  const controller = createDrawerController({
    request,
    render,
  })

  // Event handlers
  closeBtn.addEventListener('click', () => {
    controller.close()
  })

  openInOrcaBtn.addEventListener('click', () => {
    controller.openInOrca()
  })

  closeTermBtn.addEventListener('click', () => {
    controller.askClose()
  })

  askCancel.addEventListener('click', () => {
    controller.cancelClose()
  })

  askYes.addEventListener('click', () => {
    controller.confirmClose()
  })

  askDiv.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Escape') controller.cancelClose()
  })

  textarea.addEventListener('input', () => {
    controller.input(textarea.value)
  })

  textarea.addEventListener('keydown', (e) => {
    if (controller.key({ key: e.key, shiftKey: e.shiftKey, isComposing: e.isComposing || e.keyCode === 229 })) {
      e.preventDefault()
    }
  })

  sendBtn.addEventListener('click', () => {
    controller.send()
  })

  againBtn.addEventListener('click', () => {
    controller.sendAgain()
  })

  // What the conversation box last showed
  let shownKey = ''
  let shownCardId: string | null = null

  function drawConversation(state: DrawerState): void {
    conv.textContent = ''
    for (const item of state.items) {
      if (item.kind === 'message') {
        const msgDiv = document.createElement('div')
        msgDiv.className = `msg md ${item.role === 'user' ? 'u' : 'a'}`
        try {
          drawMarkdown(msgDiv, item.text)
        } catch {
          // Whatever the Markdown could not draw is shown as the text it is.
          msgDiv.classList.remove('md')
          msgDiv.textContent = item.text
        }
        conv.appendChild(msgDiv)
      } else {
        const details = document.createElement('details')
        details.className = 'tools'
        const summary = document.createElement('summary')
        summary.textContent = item.summary
        details.appendChild(summary)
        const ul = document.createElement('ul')
        for (const line of item.lines) {
          const li = document.createElement('li')
          li.textContent = line
          ul.appendChild(li)
        }
        details.appendChild(ul)
        conv.appendChild(details)
      }
    }

    // Sent messages
    for (const s of state.sent) {
      const sentDiv = document.createElement('div')
      sentDiv.className = 'msg u sent'
      sentDiv.textContent = s.text
      const timeEl = document.createElement('time')
      const d = new Date(s.at)
      const hh = String(d.getHours()).padStart(2, '0')
      const mm = String(d.getMinutes()).padStart(2, '0')
      // The styles add "sent to the terminal" or "sent to the chat"
      timeEl.textContent = `${hh}:${mm}`
      sentDiv.appendChild(timeEl)
      conv.appendChild(sentDiv)
    }
  }

  function render(state: DrawerState): void {
    // Show/hide
    if (state.open) {
      aside.style.top = `${Math.max(0, topOf())}px`
      aside.classList.add('show')
    } else {
      aside.classList.remove('show')
    }

    // Card-based class
    if (state.card?.kind === 'chat') {
      aside.classList.add('is-chat')
    } else {
      aside.classList.remove('is-chat')
    }

    // Header
    if (state.card) {
      const h = headerOf(state.card)
      nameB.textContent = h.name
      // The mockup's state classes: waiting reads as needs
      stb.className = `stb ${state.card.state === 'waiting' ? 'needs' : state.card.state}`
      // Drawn again only when it changes, so that its ring turns on
      const m: Mark = state.card.look ?? (state.card.state === 'waiting' ? 'needs' : state.card.state)
      if (m !== shownMark) {
        shownMark = m
        stbDot.replaceChildren(markNode(m))
      }
      // Update the text node after the mark
      stbText.textContent = ' ' + h.state
      wtl.textContent = h.where

      // Open in Orca visibility
      const info = composeOf()
      const can = shownActions({ card: state.card, moved: state.moved, unconfirmed: state.unconfirmed, question: state.question })
      openInOrcaBtn.style.display = can.openInOrca ? '' : 'none'
      // Close terminal and its question
      const closing = state.closing ?? null
      closeTermBtn.style.display = can.close && closing === null ? '' : 'none'
      askDiv.style.display = closing === null ? 'none' : ''
      if (closing === 'ask' || closing === 'closing') {
        const q = closeAsk(state.card)
        askTitle.textContent = q.title
        askLines.replaceChildren(...q.lines.map((line) => { const p = document.createElement('p'); p.textContent = line; return p }))
        askRow.style.display = ''
        askYes.disabled = closing === 'closing'
        askCancel.disabled = closing === 'closing'
      } else if (closing === 'closed') {
        askTitle.textContent = t('cg.close.done')
        const p = document.createElement('p')
        p.textContent = t('cg.close.doneLine')
        askLines.replaceChildren(p)
        askRow.style.display = 'none'
      }
      compose.style.display = can.send ? '' : 'none'
      form.render({ question: state.question ?? null, asks: state.moved || state.closedAsk === askId(state.card) ? null : state.card.asks ?? null, noForm: state.noForm === true, held: state.inFlight || state.moved === true, busy: state.inFlight, openInOrca: can.openInOrca })
      againBtn.style.display = can.sendAgain ? '' : 'none'
      textarea.placeholder = info.placeholder
      hint.textContent = info.hint
    }

    // Conversation: redrawn only when what it shows changed, keeping the scroll and the open tool groups
    const key = convKey(state)
    if (key !== shownKey) {
      const sameCard = shownCardId !== null && shownCardId === (state.card?.id ?? null)
      const atBottom = conv.scrollHeight - conv.scrollTop - conv.clientHeight < 8
      const scrollTop = conv.scrollTop
      const openGroups = new Set<number>()
      conv.querySelectorAll('details.tools').forEach((d, i) => { if ((d as HTMLDetailsElement).open) openGroups.add(i) })
      drawConversation(state)
      if (sameCard) {
        conv.querySelectorAll('details.tools').forEach((d, i) => { if (openGroups.has(i)) (d as HTMLDetailsElement).open = true })
        conv.scrollTop = atBottom ? conv.scrollHeight : scrollTop
      } else {
        conv.scrollTop = conv.scrollHeight
      }
      shownKey = key
      shownCardId = state.card?.id ?? null
    }

    // Read time
    readAtDiv.textContent = readAtLabel(state.at)

    // Textarea sync
    if (textarea.value !== state.text) {
      textarea.value = state.text
    }

    // Send button disabled state
    const reason = checkSendText(state.text)
    sendBtn.disabled = reason !== null || state.inFlight || state.moved === true || state.unconfirmed === true
    againBtn.disabled = reason !== null || state.inFlight

    // Error
    errText.textContent = state.error ?? ''
    errDiv.style.display = state.error ? '' : 'none'
  }

  return {
    open(card: DrawerCard, mark?: Element | null): void {
      iconSlot.replaceChildren(...(mark ? [mark.cloneNode(true)] : []))
      controller.open(card)
    },
    askClose(): void {
      controller.askClose()
    },
    update(snapshot: CanvasSnapshot): void {
      const open = controller.state().card
      if (!open) return
      const agent = snapshot.tree.agents[open.id]
      controller.sync(agent ? { ...cardOf(snapshot.tree, agent), handle: agent.handle ?? null, session: agent.orcaSessionId ?? null } : null)
      controller.update()
    },
    close(): void {
      controller.close()
    },
  }
}
