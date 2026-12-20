// What Orca gave for questions open in a real Claude Code 2.1.353 terminal on 2026-12-19 (Orca 1.4.314): the rows of the
// screen below its last rule, and the agent's fields in worktree ps. Only acme text; what stood above was left out.
import type { RawAgent } from '../../src/types'
import { agent } from './acme'

export const RULE = '─'.repeat(64)
/** The answer of `terminal read --screen` with these rows below a line of the conversation. */
export const screenOf = (rows: string[], over: Record<string, unknown> = {}) => ({ handle: 'term_a', status: 'running', source: 'screen', truncated: false, limited: false, tail: ['● Earlier acme words', RULE, ...rows], ...over })
const asking = (toolInput: string, message: string): RawAgent => agent({ paneKey: 'tA:l', address: 'term_a', orcaSessionId: 'sa', agentType: 'claude', state: 'waiting', toolName: 'AskUserQuestion', toolInput, stateStartedAt: 1000, programStatus: { state: 'blocked', kind: 'question', message, observedAt: 1028 } })

export const ONE = {
  rows: [
  "  Ask · Colour",
  "  Which acme colour should the shop use?",
  "  ❯ 1. Red",
  "       The acme classic, bold and loud",
  "    2. Green (Recommended)",
  "       Calm, for the acme garden shop, which opens in spring and needs a colour that stays readable on wood, glass and the long paper signs by the door of the old harbour hall",
  "    3. Blue",
  "       The acme harbour shop",
  "    4. Type something else",
  "  ↑/↓ to navigate · enter to select · esc to cancel"
],
  agent: asking("Which acme colour should the shop use?", "answer: Which acme colour should the shop use? (Red · Green (Recommended) · Blue)"),
}

export const TYPED = {
  rows: [
  "  Ask · Colour",
  "  Which acme colour should the shop use?",
  "    1. Red",
  "       The acme classic, bold and loud",
  "    2. Green (Recommended)",
  "       Calm, for the acme garden shop, which opens in spring and needs a colour that stays readable on wood, glass and the long paper signs by the door of the old harbour hall",
  "    3. Blue",
  "       The acme harbour shop",
  "  ❯ 4. teal",
  "  ↑/↓ to navigate · enter to submit · ctrl+g to edit in VS Code · esc to cancel"
],
  agent: asking("Which acme colour should the shop use?", "answer: Which acme colour should the shop use? (Red · Green (Recommended) · Blue)"),
}

export const TWO = {
  rows: [
  "  Ask  Colour   Sizes   Submit",
  "  Which acme colour should the shop use?",
  "  ❯ 1. Red",
  "       The acme classic, bold and loud",
  "    2. Green (Recommended)",
  "       Calm, for the acme garden shop, which opens in spring and needs a colour that stays readable on wood, glass and the long paper signs by the door of the old harbour hall",
  "    3. Blue",
  "       The acme harbour shop",
  "    4. Type something else",
  "  ↑/↓ to navigate · ←/→ to switch · enter to select · esc to cancel"
],
  agent: asking("Which acme colour should the shop use?, Which acme sizes should we stock?", "answer: Which acme colour should the shop use? (Red · Green (Recommended) · Blue)"),
}

export const TWO_SECOND = {
  rows: [
  "  Ask  Colour   Sizes   Submit",
  "  Which acme sizes should we stock?",
  "  ❯ 1. [ ] Small",
  "           acme S",
  "    2. [ ] Medium",
  "           acme M",
  "    3. [ ] Large",
  "           acme L",
  "    4. [ ] Type something else",
  "       Next",
  "  ↑/↓ to navigate · ←/→ to switch · space to toggle · esc to cancel"
],
  agent: asking("Which acme colour should the shop use?, Which acme sizes should we stock?", "answer: Which acme colour should the shop use? (Red · Green (Recommended) · Blue)"),
}

export const LONG = {
  rows: [
  "  Ask  Colour   Sizes   Submit",
  "  │ Which acme colour should the shop by the old harbour use for its long winter season this year?",
  "  ❯ 1. Red",
  "       The acme classic, bold and loud",
  "    2. Green (Recommended)",
  "       Calm, for the acme garden shop, which opens in spring and needs a colour that stays readable on wood, glass and the long paper signs by the door of the old harbour hall",
  "    3. Blue",
  "       The acme harbour shop",
  "    4. Keep the colour of last year's acme garden shop, with a fresh coat of the same paint",
  "       No change",
  "    5. Type something else",
  "  ↑/↓ to navigate · ←/→ to switch · enter to select · esc to cancel"
],
  agent: asking("Which acme colour should the shop by the old harbour use for its long winter season this year?, Which acme sizes should we stock?", "answer: Which acme colour should the shop by the old harbour use for its long winter season this year? (Red · Green (Recommended) · Blue · Keep the colour of last year's acme garden shop, with a fresh coat of the same paint)"),
}

/** Several choices in one question, at 64 columns. */
export const MANY = {
  rows: [
    '  Ask · Sizes', '  Which acme sizes should we stock?', '  ❯ 1. [ ] Small', '           acme S', '    2. [ ] Medium', '           acme M',
    '    3. [ ] Large', '           acme L', '    4. [ ] Type something else', '       Submit', '  ↑/↓ to navigate · space to toggle · esc to cancel',
  ],
  agent: asking('Which acme sizes should we stock?', 'answer: Which acme sizes should we stock? (Small · Medium · Large)'),
}

/** A session started with a name (`claude --name acme-coord`): Claude Code draws the name in one more rule below the
 * footer. Measured in a real Claude Code 2.1.353 terminal on 2026-12-20 (Orca 1.4.314), acme text only. */
export const NAMED_RULE = `${'─'.repeat(120)} acme-coord ─`
const NAMED_Q = 'Para o portal da Acme (docs.acme.test), como organizar as páginas de referência? Hoje: guias = 12 arquivos (formato: markdown com front-matter); exemplos = curtos (estilo: código e saída); glossário = alfabético (ordem: termo, definição, links relacionados).'
export const NAMED = {
  question: NAMED_Q,
  rows: [
  "  Ask · Acme pages",
  "  │ Para o portal da Acme (docs.acme.test), como organizar as páginas de referência? Hoje: guias = 12 arquivos (formato: markdown com front-matter); exemplos = curtos (estilo: código e saída); glossário =",
  "  │ alfabético (ordem: termo, definição, links relacionados).",
  "  ❯ 1. Manter a ordem do portal (Recomendado)",
  "       Menor mudança: a ordem atual de guias, exemplos e glossário continua, e só os títulos ganham o prefixo `acme/` para casar com a busca.",
  "    2. Um guia por tema",
  "       Reagrupa guias, exemplos e glossário por tema da Acme, com um índice por tema em `/docs/temas/` e redirecionamentos dos caminhos antigos.",
  "    3. Separar referência e tutorial",
  "       Divide o portal em duas árvores, `/ref/` e `/tutorial/`, com o glossário comum às duas e um aviso no topo de cada página movida.",
  "    4. Type something else",
  "  ↑/↓ to navigate · enter to select · esc to cancel"
],
  // worktree ps: the whole message (358 characters), the tool input cut at 160
  agent: asking(NAMED_Q.slice(0, 160), `answer: ${NAMED_Q} (Manter a ordem do portal (Recomendado) · Um guia por tema · Separar referência e tutorial)`),
}
