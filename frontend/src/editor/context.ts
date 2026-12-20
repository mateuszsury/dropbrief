// Per-editor information that node views need (where the prompt lives, labels).
import type { Editor } from '@tiptap/core'
import type { Dict } from '../lib/i18n'

export interface DropbriefContext {
  project: string
  id: string
  dir: string
  t: Dict
  pickImage: (editor: Editor) => void
  pickFile: (editor: Editor) => void
  reveal: (absPath: string) => void
  openPath: (absPath: string) => void
}

const contexts = new WeakMap<object, DropbriefContext>()

export function setEditorContext(editor: Editor, ctx: DropbriefContext) {
  contexts.set(editor, ctx)
}

export function getEditorContext(editor: Editor): DropbriefContext | undefined {
  return contexts.get(editor)
}

export function assetUrl(ctx: DropbriefContext | undefined, rel: string): string {
  if (!ctx || !rel) return ''
  return `/dbfile/${encodeURIComponent(ctx.project)}/${encodeURIComponent(ctx.id)}/${rel
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`
}

export function absAsset(ctx: DropbriefContext | undefined, rel: string): string {
  if (!ctx) return rel
  return ctx.dir.replace(/[\\/]+$/, '') + '\\' + rel.split('/').join('\\')
}
