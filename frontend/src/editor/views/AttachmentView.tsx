import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { ExternalLink, FolderOpen, Paperclip, Trash2 } from 'lucide-react'
import { absAsset, getEditorContext } from '../context'

export function formatSize(bytes: number): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function AttachmentView({ node, editor, deleteNode, selected }: ReactNodeViewProps) {
  const ctx = getEditorContext(editor)
  const abs = absAsset(ctx, String(node.attrs.src))
  return (
    <NodeViewWrapper className={'db-attachment' + (selected ? ' is-selected' : '')} data-drag-handle="">
      <div className="db-attachment-chip" contentEditable={false}>
        <Paperclip size={15} />
        <span className="name">{String(node.attrs.name)}</span>
        <span className="size">{formatSize(Number(node.attrs.size))}</span>
        <span className="spacer" />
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
    </NodeViewWrapper>
  )
}
