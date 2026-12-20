import { mergeAttributes, Node } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { lowlight } from '../lib/lowlight'
import { FigureView } from './views/FigureView'
import { AttachmentView } from './views/AttachmentView'
import { CodeBlockView } from './views/CodeBlockView'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    step: { setStep: () => ReturnType }
    callout: { setCallout: () => ReturnType }
    figure: { insertFigure: (attrs: { src: string; caption?: string }, pos?: number) => ReturnType }
    attachment: { insertAttachment: (attrs: { src: string; name: string; size?: number }, pos?: number) => ReturnType }
  }
}

/** Numbered step heading: "Krok 1", "Krok 2"… numbers come from CSS counters and the markdown writer. */
export const Step = Node.create<{ label: string }>({
  name: 'step',
  group: 'block',
  content: 'inline*',
  defining: true,
  addOptions() {
    return { label: 'Step' }
  },
  parseHTML() {
    return [{ tag: 'h2[data-step]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['h2', mergeAttributes(HTMLAttributes, { 'data-step': '', 'data-label': this.options.label, class: 'db-step' }), 0]
  },
  addCommands() {
    return {
      setStep:
        () =>
        ({ commands }) =>
          commands.setNode(this.name),
    }
  },
  addKeyboardShortcuts() {
    return {
      'Mod-Alt-s': () => this.editor.commands.setStep(),
      Backspace: () => {
        const { $from, empty } = this.editor.state.selection
        if (!empty || $from.parent.type.name !== this.name || $from.parentOffset !== 0) return false
        return this.editor.commands.setNode('paragraph')
      },
    }
  },
})

export const Callout = Node.create<{ label: string }>({
  name: 'callout',
  group: 'block',
  content: 'paragraph+',
  defining: true,
  addOptions() {
    return { label: 'Note' }
  },
  parseHTML() {
    return [{ tag: 'div[data-callout]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '', 'data-label': this.options.label, class: 'db-callout' }), 0]
  },
  addCommands() {
    return {
      setCallout:
        () =>
        ({ commands }) =>
          commands.wrapIn(this.name),
    }
  },
  addKeyboardShortcuts() {
    return {
      // Leave the note with Enter on an empty last line.
      Enter: () => {
        const { $from, empty } = this.editor.state.selection
        if (!empty || $from.depth < 2) return false
        const callout = $from.node($from.depth - 1)
        if (callout.type.name !== this.name) return false
        const isLast = $from.index($from.depth - 1) === callout.childCount - 1
        if (!isLast || $from.parent.content.size !== 0) return false
        return this.editor.commands.lift('paragraph')
      },
    }
  },
})

export const pendingCaptionFocus = new Set<string>()

export const Figure = Node.create({
  name: 'figure',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      src: { default: '' },
      caption: { default: '' },
    }
  },
  parseHTML() {
    return [
      {
        tag: 'figure[data-figure]',
        getAttrs: (el) => ({ src: (el as HTMLElement).getAttribute('data-src') ?? '', caption: (el as HTMLElement).getAttribute('data-caption') ?? '' }),
      },
    ]
  },
  renderHTML({ node }) {
    return ['figure', { 'data-figure': '', 'data-src': node.attrs.src, 'data-caption': node.attrs.caption }]
  },
  addNodeView() {
    return ReactNodeViewRenderer(FigureView)
  },
  addCommands() {
    return {
      insertFigure:
        (attrs, pos) =>
        ({ commands }) => {
          pendingCaptionFocus.add(attrs.src)
          const content = [{ type: this.name, attrs }, { type: 'paragraph' }]
          return pos === undefined ? commands.insertContent(content) : commands.insertContentAt(pos, content)
        },
    }
  },
})

export const Attachment = Node.create({
  name: 'attachment',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      src: { default: '' },
      name: { default: '' },
      size: { default: 0 },
    }
  },
  parseHTML() {
    return [{ tag: 'div[data-attachment]' }]
  },
  renderHTML({ node }) {
    return ['div', { 'data-attachment': '', 'data-src': node.attrs.src }, node.attrs.name]
  },
  addNodeView() {
    return ReactNodeViewRenderer(AttachmentView)
  },
  addCommands() {
    return {
      insertAttachment:
        (attrs, pos) =>
        ({ commands }) => {
          const content = [{ type: this.name, attrs }, { type: 'paragraph' }]
          return pos === undefined ? commands.insertContent(content) : commands.insertContentAt(pos, content)
        },
    }
  },
})

export const CodeBlock = CodeBlockLowlight.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      kind: {
        default: 'code',
        parseHTML: (el) => el.getAttribute('data-kind') ?? 'code',
        renderHTML: (attrs) => ({ 'data-kind': attrs.kind }),
      },
    }
  },
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView)
  },
}).configure({ lowlight, defaultLanguage: null, enableTabIndentation: true, HTMLAttributes: { spellcheck: 'false' } })
