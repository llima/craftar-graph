// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The Canvas's left dock: what the header's five buttons open, read only. The approved mockup draws the buttons only; the
// dock at the left follows Swarm Graph's. Groups moves the Canvas to a frame, and only Cleanup asks the
// worker for anything, once per opening.

import type { CanvasSnapshot } from '../canvas-types'
import { maskSecrets } from '../console'
import { accountsHtml, cleanupHtml, directionHtml, groupsHtml, tokensHtml, type CleanupScan, type GroupRow } from './dock-views'
import { BAR } from './icons'

export type PaneId = 'direction' | 'accounts' | 'groups' | 'cleanup' | 'tokens'

/** The mockup's button titles. */
export const PANE_TITLE: Record<PaneId, string> = {
  direction: 'Direction',
  accounts: 'Accounts by computer',
  groups: 'Groups',
  cleanup: 'Workspace cleanup, read only',
  tokens: 'Tokens per workspace, pull request and task',
}

export type Dock = {
  toggle(id: PaneId): void
  close(): void
  isOpen(): boolean
  update(s: CanvasSnapshot, groups: GroupRow[]): void
}

export function createDock(
  root: HTMLElement,
  buttons: Record<PaneId, HTMLElement>,
  o: {
    request: (name: string, input: unknown) => Promise<unknown>
    /** Where the dock's top edge goes, in pixels: under the Canvas header, as the drawer's. */
    topOf: () => number
    /** Moves the Canvas to a frame; nothing else. */
    goTo: (regionId: string) => void
  }
): Dock {
  const aside = document.createElement('aside')
  aside.className = 'dock'
  const head = document.createElement('div')
  head.className = 'dock-h'
  const title = document.createElement('h2')
  const x = document.createElement('button')
  x.className = 'ibtn dock-x'
  x.title = 'Close'
  x.innerHTML = BAR['Close']
  head.appendChild(title)
  head.appendChild(x)
  const body = document.createElement('div')
  body.className = 'dock-b'
  aside.appendChild(head)
  aside.appendChild(body)
  root.appendChild(aside)

  const ids = Object.keys(PANE_TITLE) as PaneId[]
  let open: PaneId | null = null
  let snapshot: CanvasSnapshot | null = null
  let groups: GroupRow[] = []
  let scan: CleanupScan | null = null
  let drawn: string | null = null

  function viewOf(id: PaneId): string {
    if (id === 'cleanup') return cleanupHtml(scan, Date.now())
    if (id === 'groups') return groupsHtml(groups)
    if (id === 'direction' || !snapshot) return directionHtml(snapshot?.direction)
    if (id === 'accounts') return accountsHtml(snapshot.accounts, Date.now())
    return tokensHtml(snapshot.cost, snapshot.tokensToday)
  }

  function draw(): void {
    if (!open) return
    const html = viewOf(open)
    if (html === drawn) return
    const top = body.scrollTop
    // A Groups row keeps the focus when its list is drawn again
    const focused = (document.activeElement as HTMLElement | null)?.dataset?.goto
    body.innerHTML = html
    drawn = html
    body.scrollTop = top
    if (focused !== undefined && open === 'groups') {
      body.querySelectorAll<HTMLElement>('[data-goto]').forEach((b) => { if (b.dataset.goto === focused) b.focus() })
    }
  }

  function mark(): void {
    for (const id of ids) {
      buttons[id].classList.toggle('on', open === id)
      buttons[id].setAttribute('aria-pressed', String(open === id))
    }
  }

  async function askCleanup(): Promise<void> {
    try {
      scan = (await o.request('graph.cleanup.scan', {})) as CleanupScan
    } catch (e) {
      scan = { rows: [], at: null, error: maskSecrets(e instanceof Error ? e.message : String(e)) }
    }
    if (open === 'cleanup') draw()
  }

  function close(): void {
    if (!open) return
    const was = open
    open = null
    aside.classList.remove('show')
    mark()
    buttons[was].focus()
  }

  function toggle(id: PaneId): void {
    if (open === id) return close()
    open = id
    title.textContent = PANE_TITLE[id]
    aside.style.top = `${o.topOf()}px`
    aside.classList.add('show')
    mark()
    drawn = null
    draw()
    body.scrollTop = 0
    if (id === 'cleanup') void askCleanup()
  }

  for (const id of ids) buttons[id].addEventListener('click', () => toggle(id))
  x.addEventListener('click', close)
  body.addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest('[data-goto]') as HTMLElement | null
    if (row?.dataset.goto !== undefined) o.goTo(row.dataset.goto)
  })
  mark()

  return {
    toggle,
    close,
    isOpen: () => open !== null,
    update(s, rows) {
      snapshot = s
      groups = rows
      if (!open) return
      aside.style.top = `${o.topOf()}px`
      // Cleanup changes only with a scan
      if (open !== 'cleanup') draw()
    },
  }
}
