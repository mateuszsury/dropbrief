import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import DragHandle from '@tiptap/extension-drag-handle-react'
import type { JSONContent } from '@tiptap/core'
import { GripVertical } from 'lucide-react'
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Api, errorText, type store } from '../lib/api'
import type { Dict } from '../lib/i18n'
import { docStats, estimateTokens, toMarkdown } from '../lib/markdown'
import { toast } from '../ui/toast'
import { setEditorContext } from './context'
import { handleTextPaste, insertFiles, insertPaths } from './ingest'
import { Attachment, Callout, CodeBlock, Figure, Step } from './nodes'
import { SlashCommand } from './slash'

export type SaveState = 'saved' | 'saving' | 'dirty'

export interface EditorInfo {
  title: string
  status: string
  file: string
  dir: string
  save: SaveState
  words: number
  tokens: number
  images: number
}

export interface PromptEditorHandle {
  flush: () => Promise<void>
  markdown: () => string
  setStatus: (status: string) => void
  focus: () => void
}

interface Props {
  project: string
  id: string
  t: Dict
  includeHeader: boolean
  active: boolean
  onInfo: (info: EditorInfo) => void
  onSaved: (meta: store.PromptMeta) => void
}

function markdownToDoc(md: string): JSONContent {
  const paras = md.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  return { type: 'doc', content: paras.length ? paras.map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })) : [{ type: 'paragraph' }] }
}

export const PromptEditor = forwardRef<PromptEditorHandle, Props>(function PromptEditor(props, ref) {
  const { project, id, t, includeHeader, active } = props
  const [data, setData] = useState<store.PromptData | null>(null)
  const [title, setTitle] = useState('')
  const [status, setStatusState] = useState('draft')
  const [loadError, setLoadError] = useState('')
  const titleRef = useRef(title)
  const statusRef = useRef(status)
  const timer = useRef<number | undefined>(undefined)
  const saving = useRef<Promise<void> | null>(null)
  const dirty = useRef(false)
  const editorRef = useRef<Editor | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props
  const dataRef = useRef<store.PromptData | null>(null)
  dataRef.current = data
  titleRef.current = title
  statusRef.current = status

  useEffect(() => {
    let cancelled = false
    Api.LoadPrompt(project, id)
      .then((d) => {
        if (cancelled) return
        setData(d)
        setTitle(d.meta.title)
        setStatusState(d.meta.status || 'draft')
      })
      .catch((err) => setLoadError(errorText(err)))
    return () => {
      cancelled = true
    }
  }, [project, id])

  const buildMarkdown = (ed: Editor) =>
    toMarkdown(ed.getJSON(), {
      title: titleRef.current,
      dir: dataRef.current?.meta.dir ?? '',
      includeHeader: propsRef.current.includeHeader,
      labels: { step: t.step, error: t.error, note: t.note, attachment: t.attachment, headerTitle: t.headerTitle, headerIntro: t.headerIntro },
    })

  const report = (save: SaveState) => {
    const ed = editorRef.current
    const data = dataRef.current
    if (!ed || ed.isDestroyed || !data) return
    const stats = docStats(ed.getJSON())
    propsRef.current.onInfo({
      title: titleRef.current,
      status: statusRef.current,
      file: data.meta.file,
      dir: data.meta.dir,
      save,
      words: stats.words,
      tokens: estimateTokens(stats) + Math.round(titleRef.current.length / 4),
      images: stats.images,
    })
  }

  const doSave = async () => {
    const ed = editorRef.current
    if (!ed || ed.isDestroyed || !dataRef.current || !dirty.current) return
    dirty.current = false
    report('saving')
    try {
      const meta = await Api.SavePrompt(project, id, titleRef.current.trim() || t.untitled, statusRef.current, JSON.stringify(ed.getJSON()), buildMarkdown(ed))
      propsRef.current.onSaved(meta)
      report(dirty.current ? 'dirty' : 'saved')
    } catch (err) {
      dirty.current = true
      report('dirty')
      toast(errorText(err), 'error')
    }
  }

  const scheduleSave = () => {
    dirty.current = true
    report('dirty')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      saving.current = doSave()
    }, 600)
  }

  const flush = async () => {
    window.clearTimeout(timer.current)
    if (saving.current) await saving.current
    if (dirty.current) await doSave()
  }

  const editor = useEditor(
    {
      immediatelyRender: true,
      shouldRerenderOnTransaction: false,
      extensions: [
        StarterKit.configure({
          codeBlock: false,
          heading: { levels: [1, 2] },
          link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: 'https' },
          dropcursor: { color: 'var(--accent)', width: 2 },
        }),
        Placeholder.configure({
          includeChildren: false,
          placeholder: ({ node, editor }) => {
            if (node.type.name === 'step') return t.stepPlaceholder
            if (node.type.name === 'heading') return t.slashHeading
            return editor.isEmpty ? t.editorPlaceholder : t.linePlaceholder
          },
        }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Step.configure({ label: t.step }),
        Callout.configure({ label: t.note }),
        Figure,
        Attachment,
        CodeBlock,
        SlashCommand.configure({ t }),
      ],
      editorProps: {
        attributes: { class: 'db-prose', spellcheck: 'true' },
        handlePaste: (_view, event) => {
          const ed = editorRef.current
          if (!ed || !event.clipboardData) return false
          const text = event.clipboardData.getData('text/plain')
          const files = Array.from(event.clipboardData.files ?? [])
          if (!text && files.length > 0) {
            event.preventDefault()
            void insertFiles(ed, files)
            return true
          }
          if (text && handleTextPaste(ed, text)) {
            event.preventDefault()
            return true
          }
          return false
        },
        handleDrop: (view, event, _slice, moved) => {
          const ed = editorRef.current
          if (moved || !ed) return false
          const files = Array.from((event as DragEvent).dataTransfer?.files ?? [])
          if (files.length === 0) return false
          event.preventDefault()
          const at = view.posAtCoords({ left: (event as DragEvent).clientX, top: (event as DragEvent).clientY })
          if (at) ed.commands.setTextSelection(at.pos)
          void insertFiles(ed, files)
          return true
        },
        handleClick: (_view, _pos, event) => {
          const a = (event.target as HTMLElement).closest('a')
          if (a && (event.ctrlKey || event.metaKey)) {
            void Api.OpenURL(a.getAttribute('href') ?? '')
            return true
          }
          return false
        },
      },
      onUpdate: () => scheduleSave(),
    },
    [],
  )
  editorRef.current = editor

  // Load the document once the prompt data is here.
  useEffect(() => {
    if (!editor || !data) return
    setEditorContext(editor, {
      project,
      id,
      dir: data.meta.dir,
      t,
      reveal: (p) => void Api.RevealInExplorer(p).catch((e) => toast(errorText(e), 'error')),
      openPath: (p) => void Api.OpenPath(p).catch((e) => toast(errorText(e), 'error')),
      pickImage: async (ed) => insertPaths(ed, (await Api.PickFiles(t.slashImage)) ?? []),
      pickFile: async (ed) => insertPaths(ed, (await Api.PickFiles(t.slashFile)) ?? []),
    })
    let doc: JSONContent
    try {
      doc = data.doc ? JSON.parse(data.doc) : markdownToDoc(data.markdown)
    } catch {
      doc = markdownToDoc(data.markdown)
    }
    editor.commands.setContent(doc, { emitUpdate: false })
    report('saved')
    if (!data.meta.title || data.meta.title === t.untitled) setTimeout(() => document.getElementById(`title-${project}/${id}`)?.focus(), 50)
    else editor.commands.focus('end')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, data])

  // Save when the tab is closed or the app is about to quit.
  useEffect(() => {
    const onHide = () => void flush()
    window.addEventListener('beforeunload', onHide)
    return () => {
      window.removeEventListener('beforeunload', onHide)
      void flush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (active && data) report(dirty.current ? 'dirty' : 'saved')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, includeHeader])

  useImperativeHandle(ref, () => ({
    flush,
    markdown: () => (editorRef.current ? buildMarkdown(editorRef.current) : ''),
    setStatus: (s: string) => {
      setStatusState(s)
      statusRef.current = s
      scheduleSave()
    },
    focus: () => editorRef.current?.commands.focus(),
  }))

  if (loadError) return <div className="editor-error">{loadError}</div>

  return (
    <div className="editor-scroll" style={{ display: active ? undefined : 'none' }}>
      <div className="editor-page">
        <input
          id={`title-${project}/${id}`}
          className="title-input"
          value={title}
          placeholder={t.promptTitleHint}
          onChange={(e) => {
            setTitle(e.target.value)
            titleRef.current = e.target.value
            scheduleSave()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'ArrowDown') {
              e.preventDefault()
              editor?.commands.focus('start')
            }
          }}
        />
        {editor && (
          <DragHandle editor={editor}>
            <div className="drag-handle" title="">
              <GripVertical size={16} />
            </div>
          </DragHandle>
        )}
        <EditorContent editor={editor} className="editor-content" />
      </div>
    </div>
  )
})
