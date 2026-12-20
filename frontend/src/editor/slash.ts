import { Extension, type Editor, type Range } from '@tiptap/core'
import Suggestion from '@tiptap/suggestion'
import { PluginKey } from '@tiptap/pm/state'
import type { Dict } from '../lib/i18n'
import { getEditorContext } from './context'

export type SlashIcon =
  | 'step' | 'image' | 'file' | 'code' | 'error' | 'note' | 'todo' | 'heading' | 'list' | 'numbered' | 'divider'

export interface SlashItem {
  id: SlashIcon
  title: string
  description: string
  keywords: string
  run: (editor: Editor, range: Range) => void
}

export function slashItems(t: Dict): SlashItem[] {
  return [
    {
      id: 'step', title: t.slashStep, description: t.slashStepDesc, keywords: 'krok step punkt',
      run: (e, r) => e.chain().focus().deleteRange(r).setStep().run(),
    },
    {
      id: 'image', title: t.slashImage, description: t.slashImageDesc, keywords: 'screen obraz image zdjecie png',
      run: (e, r) => {
        e.chain().focus().deleteRange(r).run()
        getEditorContext(e)?.pickImage(e)
      },
    },
    {
      id: 'code', title: t.slashCode, description: t.slashCodeDesc, keywords: 'kod code snippet',
      run: (e, r) => e.chain().focus().deleteRange(r).setCodeBlock().updateAttributes('codeBlock', { kind: 'code' }).run(),
    },
    {
      id: 'error', title: t.slashError, description: t.slashErrorDesc, keywords: 'blad error log stack wyjatek exception',
      run: (e, r) => e.chain().focus().deleteRange(r).setCodeBlock().updateAttributes('codeBlock', { kind: 'error' }).run(),
    },
    {
      id: 'note', title: t.slashNote, description: t.slashNoteDesc, keywords: 'notatka note uwaga callout',
      run: (e, r) => e.chain().focus().deleteRange(r).setCallout().run(),
    },
    {
      id: 'todo', title: t.slashTodo, description: t.slashTodoDesc, keywords: 'todo zadania checklist lista',
      run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run(),
    },
    {
      id: 'file', title: t.slashFile, description: t.slashFileDesc, keywords: 'plik file zalacznik attachment',
      run: (e, r) => {
        e.chain().focus().deleteRange(r).run()
        getEditorContext(e)?.pickFile(e)
      },
    },
    {
      id: 'heading', title: t.slashHeading, description: t.slashHeadingDesc, keywords: 'naglowek heading tytul',
      run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run(),
    },
    {
      id: 'list', title: t.slashList, description: t.slashListDesc, keywords: 'lista list punkty bullet',
      run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run(),
    },
    {
      id: 'numbered', title: t.slashNumbered, description: t.slashNumberedDesc, keywords: 'numerowana numbered ordered',
      run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run(),
    },
    {
      id: 'divider', title: t.slashDivider, description: t.slashDividerDesc, keywords: 'separator linia divider hr',
      run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run(),
    },
  ]
}

const fold = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l')

export function filterSlash(items: SlashItem[], query: string): SlashItem[] {
  const q = fold(query.trim())
  if (!q) return items
  return items.filter((i) => fold(i.title).includes(q) || fold(i.keywords).includes(q))
}

// A tiny store the React menu subscribes to.
export interface SlashState {
  open: boolean
  items: SlashItem[]
  index: number
  rect: DOMRect | null
  editor: Editor | null
  range: Range | null
}

let state: SlashState = { open: false, items: [], index: 0, rect: null, editor: null, range: null }
const listeners = new Set<() => void>()

export const slashStore = {
  get: () => state,
  subscribe: (l: () => void) => {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  set(patch: Partial<SlashState>) {
    state = { ...state, ...patch }
    listeners.forEach((l) => l())
  },
  choose(i: number) {
    const item = state.items[i]
    const { editor, range } = state
    slashStore.set({ open: false })
    if (item && editor && range) item.run(editor, range)
  },
}

export const SlashCommand = Extension.create<{ t: Dict | null }>({
  name: 'slashCommand',
  addOptions() {
    return { t: null }
  },
  addProseMirrorPlugins() {
    const all = slashItems(this.options.t!)
    return [
      Suggestion<SlashItem>({
        editor: this.editor,
        char: '/',
        pluginKey: new PluginKey('slashCommand'),
        allowSpaces: false,
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from)
          const type = $from.parent.type.name
          return type === 'paragraph' || type === 'step'
        },
        items: ({ query }) => filterSlash(all, query),
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => ({
          onStart: (p) => slashStore.set({ open: p.items.length > 0, items: p.items, index: 0, rect: p.clientRect?.() ?? null, editor: p.editor, range: p.range }),
          onUpdate: (p) => slashStore.set({ open: p.items.length > 0, items: p.items, index: 0, rect: p.clientRect?.() ?? null, editor: p.editor, range: p.range }),
          onKeyDown: ({ event }) => {
            const s = slashStore.get()
            if (!s.open) return false
            if (event.key === 'ArrowDown') {
              slashStore.set({ index: (s.index + 1) % s.items.length })
              return true
            }
            if (event.key === 'ArrowUp') {
              slashStore.set({ index: (s.index - 1 + s.items.length) % s.items.length })
              return true
            }
            if (event.key === 'Enter' || event.key === 'Tab') {
              slashStore.choose(s.index)
              return true
            }
            if (event.key === 'Escape') {
              slashStore.set({ open: false })
              return true
            }
            return false
          },
          onExit: () => slashStore.set({ open: false, editor: null, range: null }),
        }),
      }),
    ]
  },
})
