// The question form of the drawer: every text through textContent. Choosing sends nothing; only its one button does.

import { answered, type Answer, type Asked } from '../question'

/** `asks` names the card's question (askId); `unsure` after a Send answer whose end is not known. */
export type ShownQuestion = { key: string; asks: string; questions: Asked[]; answers: Answer[]; unsure?: boolean }
type On = { pick(question: number, option: number): void; write(question: number, text: string): void; send(): void }

export function createQuestionForm(on: On): { el: HTMLElement; render(s: { question: ShownQuestion | null; asks: string | null; noForm: boolean; held: boolean; busy: boolean; openInOrca: boolean }): void } {
  const make = (tag: string, className: string, text = ''): HTMLElement => {
    const e = document.createElement(tag)
    e.className = className
    e.textContent = text
    return e
  }
  const el = make('section', 'ask')
  el.setAttribute('aria-label', 'Question from the agent')
  const body = make('div', 'askb')
  const row = make('div', 'crow')
  const hint = make('div', 'hint')
  const sendBtn = make('button', 'tbtn sendq', 'Send answer') as HTMLButtonElement
  sendBtn.addEventListener('click', () => on.send())
  row.appendChild(hint)
  row.appendChild(sendBtn)
  el.appendChild(body)
  el.appendChild(row)

  let drawn = ''
  let boxes: { input: HTMLInputElement; question: number; option: number; picked: boolean }[] = []
  let texts: HTMLTextAreaElement[] = []

  function draw(q: ShownQuestion): void {
    body.textContent = ''
    boxes = []
    texts = []
    for (const [i, asked] of q.questions.entries()) {
      const part = make('fieldset', 'askq')
      part.appendChild(make('legend', '', asked.question || asked.header))
      for (const [k, o] of asked.options.entries()) {
        const line = make('label', 'asko')
        const input = document.createElement('input')
        input.type = asked.multi ? 'checkbox' : 'radio'
        input.name = `cg-ask-${i}`
        const box = { input, question: i, option: k, picked: false }
        input.addEventListener('change', () => { if (input.checked !== box.picked) on.pick(i, k) })
        // A radio button alone cannot be let go: a second click or Space on it does
        if (!asked.multi) {
          input.addEventListener('click', () => { if (box.picked) on.pick(i, k) })
          input.addEventListener('keyup', (e) => {
            if (e.key !== ' ' || !box.picked) return
            e.preventDefault()
            on.pick(i, k)
          })
        }
        const words = make('span', '')
        words.appendChild(make('b', '', o.label))
        if (o.description) words.appendChild(make('small', '', o.description))
        line.appendChild(input)
        line.appendChild(words)
        part.appendChild(line)
        boxes.push(box)
      }
      if (asked.options.length === 0) part.appendChild(make('small', 'askn', 'The terminal shows the options of one question at a time, so this one takes your own words.'))
      const text = document.createElement('textarea')
      text.placeholder = asked.options.length > 0 ? 'Or in your own words' : 'Your answer'
      text.setAttribute('aria-label', `Your own words: ${asked.question || asked.header}`)
      text.addEventListener('input', () => on.write(i, text.value))
      part.appendChild(text)
      texts.push(text)
      body.appendChild(part)
    }
  }

  return {
    el,
    render({ question, asks, noForm, held, busy, openInOrca }): void {
      el.style.display = question || asks ? '' : 'none'
      sendBtn.style.display = question ? '' : 'none'
      // Drawn again only for another question, so that a refresh keeps the focus and the scroll
      const want = question ? `form ${question.key}` : `text ${asks ?? ''}`
      if (want !== drawn) {
        drawn = want
        if (question) draw(question)
        else {
          body.textContent = ''
          if (asks) body.appendChild(make('div', 'askt', asks))
        }
      }
      hint.textContent = question
        ? 'Send answer presses Esc in the terminal, which closes the question there, then sends your answer as a message that also asks the agent to go on.'
        : !noForm ? 'Reading the question from the terminal.' : `This question can only be answered in Orca.${openInOrca ? ' Open in Orca, above, shows it.' : ''}`
      if (!question) return
      for (const b of boxes) {
        b.input.checked = b.picked = question.answers[b.question].picks.includes(b.option)
        b.input.disabled = busy
      }
      for (const text of texts) text.readOnly = busy
      for (const [i, text] of texts.entries()) if (text.value !== question.answers[i].text) text.value = question.answers[i].text
      sendBtn.disabled = held || !question.answers.every(answered)
    },
  }
}
