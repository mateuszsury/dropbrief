import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { AlertOctagon, Check, Code2, Copy } from 'lucide-react'
import { useState } from 'react'
import { LANGUAGE_CHOICES } from '../../lib/lowlight'
import { getEditorContext } from '../context'

export function CodeBlockView({ node, editor, updateAttributes }: ReactNodeViewProps) {
  const ctx = getEditorContext(editor)
  const kind = node.attrs.kind === 'error' ? 'error' : 'code'
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    await navigator.clipboard.writeText(node.textContent)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  return (
    <NodeViewWrapper className={`db-code db-code-${kind}`}>
      <div className="db-code-head" contentEditable={false}>
        <button
          className="db-code-kind"
          title={kind === 'error' ? ctx?.t.code : ctx?.t.error}
          onClick={() => updateAttributes({ kind: kind === 'error' ? 'code' : 'error' })}
        >
          {kind === 'error' ? <AlertOctagon size={13} /> : <Code2 size={13} />}
          <span>{kind === 'error' ? ctx?.t.error : ctx?.t.code}</span>
        </button>
        <span className="spacer" />
        <select
          value={node.attrs.language ?? 'plaintext'}
          onChange={(e) => updateAttributes({ language: e.target.value === 'plaintext' ? null : e.target.value })}
        >
          {LANGUAGE_CHOICES.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
        <button className="db-code-copy" onClick={copy} title="Copy">
          {copied ? <Check size={13} /> : <Copy size={13} />}
        </button>
      </div>
      <pre spellCheck={false}>
        <NodeViewContent<'code'> as="code" />
      </pre>
    </NodeViewWrapper>
  )
}
