import { describe, expect, it } from 'vitest'
import { docStats, toMarkdown } from './markdown'
import type { JSONContent } from '@tiptap/core'

const labels = { step: 'Krok', error: 'Błąd', note: 'Notatka', attachment: 'Załącznik', headerTitle: 'Załączniki', headerIntro: 'Otwórz każdy obraz:' }
const txt = (text: string, marks?: JSONContent['marks']): JSONContent => ({ type: 'text', text, ...(marks ? { marks } : {}) })

const doc: JSONContent = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [txt('Popraw '), txt('logowanie', [{ type: 'bold' }]), txt(' w '), txt('LoginForm', [{ type: 'code' }])] },
    { type: 'step', content: [txt('Otwieram stronę')] },
    { type: 'figure', attrs: { src: 'assets/01-otwieram-strone.png', caption: 'Przycisk jest szary' } },
    { type: 'step', content: [txt('Klikam Zaloguj')] },
    { type: 'codeBlock', attrs: { language: null, kind: 'error' }, content: [txt('TypeError: x is undefined')] },
    { type: 'callout', content: [{ type: 'paragraph', content: [txt('Nie ruszaj API.')] }] },
    { type: 'attachment', attrs: { src: 'assets/03-log.zip', name: '03-log.zip', size: 10 } },
    { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [txt('testy')] }] }] },
    { type: 'paragraph', content: [txt('Docs', [{ type: 'link', attrs: { href: 'https://example.com' } }])] },
  ],
}

describe('toMarkdown', () => {
  const md = toMarkdown(doc, { title: 'Błąd logowania', dir: 'D:\\Prompts\\app\\2026-12-20-x', includeHeader: true, labels })

  it('lists attachments with absolute paths so Claude opens them', () => {
    expect(md).toContain('> - `D:\\Prompts\\app\\2026-12-20-x\\assets\\01-otwieram-strone.png` — Krok 1: Przycisk jest szary')
    expect(md).toContain('> - `D:\\Prompts\\app\\2026-12-20-x\\assets\\03-log.zip` — Krok 2')
  })

  it('writes the body as readable markdown', () => {
    expect(md.startsWith('# Błąd logowania\n')).toBe(true)
    expect(md).toContain('Popraw **logowanie** w `LoginForm`')
    expect(md).toContain('## Krok 1. Otwieram stronę\n\n![Przycisk jest szary](assets/01-otwieram-strone.png)\n*Przycisk jest szary*')
    expect(md).toContain('## Krok 2. Klikam Zaloguj')
    expect(md).toContain('**Błąd:**\n\n```text\nTypeError: x is undefined\n```')
    expect(md).toContain('> **Notatka:** Nie ruszaj API.')
    expect(md).toContain('📎 Załącznik: [03-log.zip](assets/03-log.zip)')
    expect(md).toContain('- [x] testy')
    expect(md).toContain('[Docs](https://example.com)')
  })

  it('leaves the header out when disabled or without attachments', () => {
    const off = toMarkdown(doc, { title: 't', dir: 'D:\\x', includeHeader: false, labels })
    expect(off).not.toContain('Załączniki')
    const none = toMarkdown({ type: 'doc', content: [{ type: 'paragraph', content: [txt('hej')] }] }, { title: '', dir: 'D:\\x', includeHeader: true, labels })
    expect(none).toBe('hej\n')
  })

  it('uses a longer fence when the code contains backticks', () => {
    const d: JSONContent = { type: 'doc', content: [{ type: 'codeBlock', attrs: { language: 'markdown', kind: 'code' }, content: [txt('```js\nx\n```')] }] }
    expect(toMarkdown(d, { title: '', dir: '', includeHeader: false, labels })).toBe('````markdown\n```js\nx\n```\n````\n')
  })

  it('nests list items', () => {
    const d: JSONContent = {
      type: 'doc',
      content: [{
        type: 'bulletList',
        content: [{
          type: 'listItem',
          content: [
            { type: 'paragraph', content: [txt('a')] },
            { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [txt('b')] }] }] },
          ],
        }],
      }],
    }
    expect(toMarkdown(d, { title: '', dir: '', includeHeader: false, labels })).toBe('- a\n  - b\n')
  })
})

describe('docStats', () => {
  it('counts words and images', () => {
    const s = docStats(doc)
    expect(s.images).toBe(1)
    expect(s.files).toBe(1)
    expect(s.words).toBeGreaterThan(10)
  })
})
