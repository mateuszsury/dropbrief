// Getting screenshots, files, links, code and errors into the editor.
import type { Editor } from '@tiptap/core'
import { Api, errorText } from '../lib/api'
import { classifyPaste, dedent, isTextFile, languageFromFilename } from '../lib/classify'
import { detectLanguage } from '../lib/lowlight'
import { getEditorContext } from './context'
import { toast } from '../ui/toast'

const MAX_BYTES = 50 * 1024 * 1024
const MAX_TEXT_INLINE = 64 * 1024

function readAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => {
      const s = String(r.result)
      resolve(s.slice(s.indexOf(',') + 1))
    }
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

/** Name for a pasted screenshot: the title of the step it lands in, or "screen". */
function screenshotName(editor: Editor, original: string): string {
  const generic = !original || /^image\.(png|jpe?g|gif|bmp|webp)$/i.test(original)
  if (!generic) return original
  const ext = (original.split('.').pop() || 'png').toLowerCase()
  const { from } = editor.state.selection
  let title = ''
  editor.state.doc.nodesBetween(0, from, (node) => {
    if (node.type.name === 'step' && node.textContent.trim()) title = node.textContent.trim()
    return node.type.name === 'doc'
  })
  return `${title || 'screen'}.${ext}`
}

export function insertCodeBlock(editor: Editor, text: string, kind: 'code' | 'error', language?: string | null) {
  const code = dedent(text)
  const lang = language ?? (kind === 'code' ? detectLanguage(code) : 'plaintext')
  editor
    .chain()
    .focus()
    .insertContent([
      { type: 'codeBlock', attrs: { language: lang, kind }, content: code ? [{ type: 'text', text: code }] : [] },
      { type: 'paragraph' },
    ])
    .run()
}

export async function insertFiles(editor: Editor, files: File[]) {
  const ctx = getEditorContext(editor)
  if (!ctx) return
  for (const file of files) {
    try {
      if (file.size > MAX_BYTES) {
        toast(ctx.t.fileTooLarge, 'error')
        continue
      }
      const isImage = file.type.startsWith('image/')
      if (!isImage && isTextFile(file.name) && file.size <= MAX_TEXT_INLINE) {
        const text = await file.text()
        const kind = /\.log$/i.test(file.name) || classifyPaste(text) === 'error' ? 'error' : 'code'
        insertCodeBlock(editor, text, kind, languageFromFilename(file.name) ?? undefined)
        continue
      }
      const name = isImage ? screenshotName(editor, file.name) : file.name || 'plik'
      const asset = await Api.SaveAssetBase64(ctx.project, ctx.id, name, await readAsBase64(file))
      if (asset.isImage) editor.chain().focus().insertFigure({ src: asset.rel, caption: '' }).run()
      else editor.chain().focus().insertAttachment({ src: asset.rel, name: asset.name, size: asset.size }).run()
    } catch (err) {
      toast(`${ctx.t.pasteFailed}: ${errorText(err)}`, 'error')
    }
  }
}

/** Files picked in the Windows dialog (we get paths, so Go copies them). */
export async function insertPaths(editor: Editor, paths: string[]) {
  const ctx = getEditorContext(editor)
  if (!ctx || paths.length === 0) return
  try {
    const assets = await Api.ImportFiles(ctx.project, ctx.id, paths)
    for (const a of assets) {
      if (a.isImage) editor.chain().focus().insertFigure({ src: a.rel, caption: '' }).run()
      else editor.chain().focus().insertAttachment({ src: a.rel, name: a.name, size: a.size }).run()
    }
  } catch (err) {
    toast(`${ctx.t.pasteFailed}: ${errorText(err)}`, 'error')
  }
}

export function insertLink(editor: Editor, url: string) {
  editor
    .chain()
    .focus()
    .insertContent([{ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }, { type: 'text', text: ' ' }])
    .run()
  // Swap the raw URL for the page title once it arrives.
  Api.FetchLinkTitle(url)
    .then((title) => {
      if (!title || editor.isDestroyed) return
      let found: { from: number; to: number } | null = null
      editor.state.doc.descendants((node, pos) => {
        if (found || !node.isText || node.text !== url) return
        if (node.marks.some((m) => m.type.name === 'link' && m.attrs.href === url)) found = { from: pos, to: pos + node.nodeSize }
      })
      if (!found) return
      const { from, to } = found
      const linkMark = editor.schema.marks.link.create({ href: url })
      editor.view.dispatch(editor.state.tr.replaceWith(from, to, editor.schema.text(title, [linkMark])))
    })
    .catch(() => {})
}

/** Returns true when the paste was handled here. */
export function handleTextPaste(editor: Editor, text: string): boolean {
  const parent = editor.state.selection.$from.parent
  if (parent.type.name === 'codeBlock') return false
  const kind = classifyPaste(text)
  if (kind === 'url') {
    if (!editor.state.selection.empty) return false // let Link wrap the selection
    insertLink(editor, text.trim())
    return true
  }
  if (kind === 'code' || kind === 'error') {
    insertCodeBlock(editor, text, kind)
    return true
  }
  return false
}
