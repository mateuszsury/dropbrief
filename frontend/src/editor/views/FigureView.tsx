import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { ExternalLink, FolderOpen, ImageOff, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { absAsset, assetUrl, getEditorContext } from '../context'
import { pendingCaptionFocus } from '../nodes'

export function FigureView({ node, editor, updateAttributes, deleteNode, getPos, selected }: ReactNodeViewProps) {
  const ctx = getEditorContext(editor)
  const src = String(node.attrs.src)
  const [caption, setCaption] = useState<string>(String(node.attrs.caption ?? ''))
  const [broken, setBroken] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)

  useEffect(() => setCaption(String(node.attrs.caption ?? '')), [node.attrs.caption])

  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = el.scrollHeight + 'px'
  }, [caption])

  useEffect(() => {
    if (pendingCaptionFocus.has(src)) {
      pendingCaptionFocus.delete(src)
      setTimeout(() => area.current?.focus(), 30)
    }
  }, [src])

  const leaveCaption = () => {
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (pos === undefined) return
    const after = pos + node.nodeSize
    const next = editor.state.doc.nodeAt(after)
    if (next && next.isTextblock) {
      editor.chain().focus().setTextSelection(after + 1).run()
    } else {
      editor.chain().insertContentAt(after, { type: 'paragraph' }).focus().setTextSelection(after + 1).run()
    }
  }

  const abs = absAsset(ctx, src)
  return (
    <NodeViewWrapper className={'db-figure' + (selected ? ' is-selected' : '')} data-drag-handle="">
      <div className="db-figure-frame" contentEditable={false}>
        {broken ? (
          <div className="db-figure-missing">
            <ImageOff size={20} />
            <span>{src}</span>
          </div>
        ) : (
          <img src={assetUrl(ctx, src)} alt={caption || src} draggable={false} onError={() => setBroken(true)} />
        )}
        <div className="db-figure-tools">
          <button title={ctx?.t.openFile} onClick={() => ctx?.openPath(abs)}>
            <ExternalLink size={14} />
          </button>
          <button title={ctx?.t.revealInExplorer} onClick={() => ctx?.reveal(abs)}>
            <FolderOpen size={14} />
          </button>
          <button title={ctx?.t.delete} className="danger" onClick={() => deleteNode()}>
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <textarea
        ref={area}
        className="db-figure-caption"
        rows={1}
        value={caption}
        placeholder={ctx?.t.captionPlaceholder}
        spellCheck
        onChange={(e) => {
          setCaption(e.target.value)
          updateAttributes({ caption: e.target.value })
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            leaveCaption()
          }
        }}
      />
    </NodeViewWrapper>
  )
}
