import type { JSONContent } from '@tiptap/core'
import type { Lang } from './i18n'

export type TemplateId = 'blank' | 'bug' | 'feature' | 'ui' | 'refactor'

const h = (text: string): JSONContent => ({ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text }] })
const p = (text = ''): JSONContent => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' })
const step = (text = ''): JSONContent => (text ? { type: 'step', content: [{ type: 'text', text }] } : { type: 'step' })
const note = (text: string): JSONContent => ({ type: 'callout', content: [p(text)] })
const todo = (items: string[]): JSONContent => ({
  type: 'taskList',
  content: items.map((t) => ({ type: 'taskItem', attrs: { checked: false }, content: [p(t)] })),
})

const texts = {
  pl: {
    problem: 'Problem',
    repro: 'Jak to odtworzyć',
    expected: 'Czego oczekuję',
    bugNote: 'Napraw przyczynę, nie objaw. Po zmianie uruchom testy tego obszaru.',
    goal: 'Cel',
    how: 'Jak ma działać',
    done: 'Gotowe, gdy',
    doneItems: ['', ''],
    current: 'Jak jest teraz',
    target: 'Jak ma być',
    uiNote: 'Zachowaj obecny styl aplikacji. Sprawdź wynik na zrzucie ekranu.',
    scope: 'Zakres',
    why: 'Dlaczego',
    rules: 'Zasady',
    refactorNote: 'Bez zmiany zachowania. Testy muszą przejść przed i po.',
  },
  en: {
    problem: 'Problem',
    repro: 'How to reproduce',
    expected: 'What I expect',
    bugNote: 'Fix the cause, not the symptom. Run the tests of this area after the change.',
    goal: 'Goal',
    how: 'How it should work',
    done: 'Done when',
    doneItems: ['', ''],
    current: 'How it looks now',
    target: 'How it should look',
    uiNote: "Keep the app's current style. Check the result on a screenshot.",
    scope: 'Scope',
    why: 'Why',
    rules: 'Rules',
    refactorNote: 'No change in behaviour. Tests must pass before and after.',
  },
}

export function templateDoc(id: TemplateId, lang: Lang): JSONContent {
  const t = texts[lang]
  switch (id) {
    case 'bug':
      return { type: 'doc', content: [h(t.problem), p(), h(t.repro), step(), p(), h(t.expected), p(), note(t.bugNote)] }
    case 'feature':
      return { type: 'doc', content: [h(t.goal), p(), h(t.how), step(), p(), h(t.done), todo(t.doneItems)] }
    case 'ui':
      return { type: 'doc', content: [h(t.current), p(), h(t.target), p(), note(t.uiNote)] }
    case 'refactor':
      return { type: 'doc', content: [h(t.scope), p(), h(t.why), p(), h(t.rules), note(t.refactorNote)] }
    default:
      return { type: 'doc', content: [p()] }
  }
}
