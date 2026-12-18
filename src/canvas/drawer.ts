// DOM module for the chat drawer. Uses textContent only.

import { createDrawerController, type DrawerState } from './drawer-controller'
import { headerOf, composeOf, readAtLabel, type ChatCard } from '../chat'
import { checkSendText } from '../send-text'

declare const orca: { plugin: { request: <T>(name: string, input: unknown) => Promise<T> } }

export function createDrawer(
  root: HTMLElement,
  request: (name: string, input: unknown) => Promise<unknown> = (name, input) =>
    orca.plugin.request(name as never, input as never)
): { open(card: ChatCard): void; update(snapshot?: unknown): void; close(): void } {
  // Build DOM structure
  const aside = document.createElement('aside')
  aside.className = 'chat'

  // Header
  const header = document.createElement('div')
  header.className = 'ch'

  const sicon = document.createElement('div')
  sicon.className = 'sicon'

  const who = document.createElement('div')
  who.className = 'who'

  const nameB = document.createElement('b')
  const stateSmall = document.createElement('small')
  const stb = document.createElement('span')
  stb.className = 'stb'
  const stbDot = document.createElement('i')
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

  header.appendChild(sicon)
  header.appendChild(who)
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

  compose.appendChild(textarea)
  compose.appendChild(crow)
  compose.appendChild(errDiv)

  aside.appendChild(header)
  aside.appendChild(conv)
  aside.appendChild(readAtDiv)
  aside.appendChild(compose)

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

  textarea.addEventListener('input', () => {
    controller.input(textarea.value)
  })

  textarea.addEventListener('keydown', (e) => {
    if (controller.key({ key: e.key, shiftKey: e.shiftKey })) {
      e.preventDefault()
    }
  })

  sendBtn.addEventListener('click', () => {
    controller.send()
  })

  function render(state: DrawerState): void {
    // Show/hide
    if (state.open) {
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
      sicon.textContent = h.engine.charAt(0).toUpperCase()
      nameB.textContent = h.name
      stb.className = `stb ${state.card.state}`
      // Update the text node after the dot
      stbText.textContent = ' ' + h.state
      wtl.textContent = h.where

      // Open in Orca visibility
      const info = composeOf(state.card.kind)
      openInOrcaBtn.style.display = info.openInOrca ? '' : 'none'
      textarea.placeholder = info.placeholder
      hint.textContent = info.hint
    }

    // Conversation
    conv.textContent = ''
    for (const item of state.items) {
      if (item.kind === 'message') {
        const msgDiv = document.createElement('div')
        msgDiv.className = `msg ${item.role === 'user' ? 'u' : 'a'}`
        msgDiv.textContent = item.text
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
      timeEl.textContent = `${hh}:${mm} \u00B7 sent`
      sentDiv.appendChild(timeEl)
      conv.appendChild(sentDiv)
    }

    // Read time
    readAtDiv.textContent = readAtLabel(state.at)

    // Textarea sync
    if (textarea.value !== state.text) {
      textarea.value = state.text
    }

    // Send button disabled state
    const reason = checkSendText(state.text)
    sendBtn.disabled = reason !== null || state.inFlight

    // Error
    errDiv.textContent = state.error ?? ''
    errDiv.style.display = state.error ? '' : 'none'
  }

  return {
    open(card: ChatCard): void {
      controller.open(card)
    },
    update(snapshot?: unknown): void {
      // snapshot is ignored per spec
      controller.update()
    },
    close(): void {
      controller.close()
    },
  }
}
