import { Bug, FileText, FolderOpen, Paintbrush, Sparkles, Wrench, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Api, errorText, type settings } from '../lib/api'
import type { Dict, Lang } from '../lib/i18n'
import type { TemplateId } from '../lib/templates'

export function Modal({ title, onClose, children, footer, width = 520 }: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  width?: number
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width }} role="dialog" aria-label={title}>
        <div className="modal-head">
          <span>{title}</span>
          <button className="icon-btn" onClick={onClose} aria-label="close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

const TEMPLATES: { id: TemplateId; icon: typeof Bug; key: keyof Dict }[] = [
  { id: 'blank', icon: FileText, key: 'tplBlank' },
  { id: 'bug', icon: Bug, key: 'tplBug' },
  { id: 'feature', icon: Sparkles, key: 'tplFeature' },
  { id: 'ui', icon: Paintbrush, key: 'tplUi' },
  { id: 'refactor', icon: Wrench, key: 'tplRefactor' },
]

export function NewPromptDialog({ t, project, onClose, onCreate }: {
  t: Dict
  project: string
  onClose: () => void
  onCreate: (title: string, template: TemplateId) => Promise<void>
}) {
  const [title, setTitle] = useState('')
  const [tpl, setTpl] = useState<TemplateId>('blank')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (busy) return
    setBusy(true)
    try {
      await onCreate(title.trim() || t.untitled, tpl)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title={`${t.newPrompt} · ${project}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{t.cancel}</button>
          <button className="btn btn-primary" onClick={submit} disabled={busy}>{t.create}</button>
        </>
      }
    >
      <label className="field">
        <span>{t.promptTitle}</span>
        <input autoFocus value={title} placeholder={t.promptTitleHint} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
      </label>
      <div className="field">
        <span>{t.template}</span>
        <div className="template-grid">
          {TEMPLATES.map(({ id, icon: Icon, key }) => (
            <button key={id} className={'template-card' + (tpl === id ? ' is-active' : '')} onClick={() => setTpl(id)} onDoubleClick={submit}>
              <Icon size={18} />
              <span>{t[key] as string}</span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  )
}

export function ProjectDialog({ t, initial, onClose, onSubmit }: {
  t: Dict
  initial?: { name: string; repoPath: string }
  onClose: () => void
  onSubmit: (name: string, repoPath: string) => Promise<void>
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [repo, setRepo] = useState(initial?.repoPath ?? '')
  const [error, setError] = useState('')
  const submit = async () => {
    if (!name.trim()) return
    try {
      await onSubmit(name.trim(), repo.trim())
    } catch (err) {
      setError(errorText(err))
    }
  }
  return (
    <Modal
      title={initial ? t.projectSettings : t.newProject}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{t.cancel}</button>
          <button className="btn btn-primary" onClick={submit} disabled={!name.trim()}>{initial ? t.save : t.create}</button>
        </>
      }
    >
      <label className="field">
        <span>{t.projectName}</span>
        <input autoFocus value={name} placeholder={t.projectNameHint} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
      </label>
      <label className="field">
        <span>{t.repoFolder}</span>
        <div className="input-row">
          <input value={repo} placeholder={"D:\\PyCharm\\my-app"} onChange={(e) => setRepo(e.target.value)} />
          <button className="btn" onClick={async () => { const p = await Api.PickFolder(t.repoFolder); if (p) setRepo(p) }}>
            <FolderOpen size={15} /> {t.choose}
          </button>
        </div>
        <small>{t.repoFolderHint}</small>
      </label>
      {error && <div className="form-error">{error}</div>}
    </Modal>
  )
}

export function SettingsDialog({ t, value, version, onClose, onSave }: {
  t: Dict
  value: settings.Settings
  version: string
  onClose: () => void
  onSave: (s: settings.Settings) => Promise<void>
}) {
  const [s, setS] = useState<settings.Settings>({ ...value })
  const [error, setError] = useState('')
  const set = <K extends keyof settings.Settings>(k: K, v: settings.Settings[K]) => setS((old) => ({ ...old, [k]: v }) as settings.Settings)
  const save = async () => {
    try {
      await onSave(s)
    } catch (err) {
      setError(errorText(err))
    }
  }
  return (
    <Modal
      title={t.settings}
      width={600}
      onClose={onClose}
      footer={
        <>
          <span className="muted small">{t.version} {version}</span>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>{t.cancel}</button>
          <button className="btn btn-primary" onClick={save}>{t.save}</button>
        </>
      }
    >
      <label className="field">
        <span>{t.libraryFolder}</span>
        <div className="input-row">
          <input value={s.rootDir} onChange={(e) => set('rootDir', e.target.value)} />
          <button className="btn" onClick={async () => { const p = await Api.PickFolder(t.libraryFolder); if (p) set('rootDir', p) }}>
            <FolderOpen size={15} /> {t.choose}
          </button>
        </div>
        <small>{t.libraryFolderHint}</small>
      </label>
      <div className="field-row">
        <label className="field">
          <span>{t.language}</span>
          <Segmented value={s.language} options={[['pl', 'Polski'], ['en', 'English']]} onChange={(v) => set('language', v as Lang)} />
        </label>
        <label className="field">
          <span>{t.theme}</span>
          <Segmented value={s.theme} options={[['dark', t.themeDark], ['light', t.themeLight], ['system', t.themeSystem]]} onChange={(v) => set('theme', v)} />
        </label>
      </div>
      <label className="field">
        <span>{t.editorWidth}</span>
        <Segmented value={s.editorWidth} options={[['narrow', t.narrow], ['wide', t.wide]]} onChange={(v) => set('editorWidth', v)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={s.includeHeader} onChange={(e) => set('includeHeader', e.target.checked)} />
        <span>
          {t.includeHeader}
          <small>{t.includeHeaderHint}</small>
        </span>
      </label>
      <label className="field">
        <span>{t.copyTemplate}</span>
        <textarea rows={3} value={s.copyTemplate} onChange={(e) => set('copyTemplate', e.target.value)} />
        <small>{t.copyTemplateHint}</small>
      </label>
      {error && <div className="form-error">{error}</div>}
    </Modal>
  )
}

export function Segmented({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="segmented">
      {options.map(([v, label]) => (
        <button key={v} type="button" className={value === v ? 'is-active' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  )
}

export function ConfirmDialog({ t, text, onClose, onConfirm, danger }: {
  t: Dict
  text: string
  danger?: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  const ok = useRef<HTMLButtonElement>(null)
  useEffect(() => ok.current?.focus(), [])
  return (
    <Modal
      title={t.deletePrompt}
      width={420}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{t.cancel}</button>
          <button ref={ok} className={'btn ' + (danger ? 'btn-danger' : 'btn-primary')} onClick={onConfirm}>{t.delete}</button>
        </>
      }
    >
      <p>{text}</p>
    </Modal>
  )
}
