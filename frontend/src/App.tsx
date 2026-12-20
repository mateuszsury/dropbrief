import {
  Check, ChevronDown, ChevronRight, ClipboardCopy, Copy, FileText, Folder, FolderOpen, FolderPlus, Maximize2, Minus,
  MoreHorizontal, Play, Plus, Search, Settings as SettingsIcon, Trash2, X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PromptEditor, type EditorInfo, type PromptEditorHandle } from './editor/PromptEditor'
import { Api, errorText, Quit, WindowMinimise, WindowToggleMaximise, type settings, type store } from './lib/api'
import { dicts, type Dict, type Lang } from './lib/i18n'
import { templateDoc, type TemplateId } from './lib/templates'
import { toMarkdown } from './lib/markdown'
import { ConfirmDialog, NewPromptDialog, ProjectDialog, SettingsDialog } from './ui/Dialogs'
import { Logo } from './ui/Logo'
import { SlashMenu } from './ui/SlashMenu'
import { toast, Toasts } from './ui/toast'

interface Tab {
  project: string
  id: string
  title: string
  status: string
}
const keyOf = (project: string, id: string) => `${project}/${id}`
const splitKey = (key: string) => {
  const i = key.indexOf('/')
  return { project: key.slice(0, i), id: key.slice(i + 1) }
}

type Panel = 'project' | 'search' | null
type DialogState =
  | { kind: 'newPrompt' }
  | { kind: 'newProject' }
  | { kind: 'projectSettings' }
  | { kind: 'settings' }
  | { kind: 'delete'; project: string; id: string }
  | null

const STATUS_ORDER = ['draft', 'sent', 'done'] as const

function statusLabel(t: Dict, s: string) {
  return s === 'sent' ? t.statusSent : s === 'done' ? t.statusDone : t.statusDraft
}

function useTheme(theme: string) {
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const resolved = theme === 'system' ? (mq.matches ? 'dark' : 'light') : theme
      document.documentElement.dataset.theme = resolved
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])
}

export default function App() {
  const [cfg, setCfg] = useState<settings.Settings | null>(null)
  const [version, setVersion] = useState('')
  const [projects, setProjects] = useState<store.Project[]>([])
  const [project, setProject] = useState('')
  const [prompts, setPrompts] = useState<store.PromptMeta[]>([])
  const [tabs, setTabs] = useState<Tab[]>([])
  const [active, setActive] = useState('')
  const [infos, setInfos] = useState<Record<string, EditorInfo>>({})
  const [panel, setPanel] = useState<Panel>('project')
  const [dialog, setDialog] = useState<DialogState>(null)
  const [projectMenu, setProjectMenu] = useState(false)
  const [moreMenu, setMoreMenu] = useState(false)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({ done: true })
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<store.SearchHit[]>([])
  const editors = useRef<Record<string, PromptEditorHandle | null>>({})
  const searchInput = useRef<HTMLInputElement>(null)

  const lang = (cfg?.language === 'pl' ? 'pl' : 'en') as Lang
  const t = dicts[lang]
  useTheme(cfg?.theme ?? 'dark')

  // ---------- loading ----------
  const refreshProjects = useCallback(async () => {
    const list = await Api.ListProjects()
    setProjects(list)
    return list
  }, [])

  const refreshPrompts = useCallback(async (p: string) => {
    if (!p) {
      setPrompts([])
      return
    }
    try {
      setPrompts(await Api.ListPrompts(p))
    } catch {
      setPrompts([])
    }
  }, [])

  useEffect(() => {
    ;(async () => {
      const [s, info] = await Promise.all([Api.GetSettings(), Api.GetAppInfo()])
      setCfg(s)
      setVersion(info.version)
      const list = await refreshProjects()
      const start = list.find((p) => p.name === s.lastProject)?.name ?? list[0]?.name ?? ''
      setProject(start)
      // Reopen tabs that still exist.
      const reopened: Tab[] = []
      for (const key of s.openTabs ?? []) {
        const { project: p, id } = splitKey(key)
        try {
          const d = await Api.LoadPrompt(p, id)
          reopened.push({ project: p, id, title: d.meta.title, status: d.meta.status })
        } catch {
          /* gone */
        }
      }
      setTabs(reopened)
      const act = reopened.find((x) => keyOf(x.project, x.id) === s.activeTab) ?? reopened[0]
      if (act) setActive(keyOf(act.project, act.id))
      if (list.length === 0) setDialog({ kind: 'newProject' })
    })().catch((e) => toast(errorText(e), 'error'))
  }, [refreshProjects])

  useEffect(() => {
    void refreshPrompts(project)
  }, [project, refreshPrompts])

  // Persist workspace (project, tabs) a moment after it changes.
  useEffect(() => {
    if (!cfg) return
    const h = window.setTimeout(() => {
      const next = { ...cfg, lastProject: project, openTabs: tabs.map((x) => keyOf(x.project, x.id)), activeTab: active }
      if (JSON.stringify(next) !== JSON.stringify(cfg)) void Api.SaveSettings(next as settings.Settings).then(setCfg)
    }, 500)
    return () => window.clearTimeout(h)
  }, [cfg, project, tabs, active])

  // Search
  useEffect(() => {
    if (!query.trim()) {
      setHits([])
      return
    }
    const h = window.setTimeout(() => Api.Search(query).then(setHits).catch(() => setHits([])), 180)
    return () => window.clearTimeout(h)
  }, [query])

  // ---------- actions ----------
  const activeTab = tabs.find((x) => keyOf(x.project, x.id) === active)
  const info = active ? infos[active] : undefined
  const currentProject = projects.find((p) => p.name === project)

  const openPrompt = (p: string, id: string, title = '', status = 'draft') => {
    const key = keyOf(p, id)
    setTabs((old) => (old.some((x) => keyOf(x.project, x.id) === key) ? old : [...old, { project: p, id, title, status }]))
    setActive(key)
    if (p !== project) setProject(p)
  }

  const closeTab = async (key: string) => {
    await editors.current[key]?.flush()
    setTabs((old) => {
      const idx = old.findIndex((x) => keyOf(x.project, x.id) === key)
      const next = old.filter((x) => keyOf(x.project, x.id) !== key)
      if (key === active) {
        const n = next[Math.min(idx, next.length - 1)]
        setActive(n ? keyOf(n.project, n.id) : '')
      }
      return next
    })
    setInfos((old) => {
      const { [key]: _, ...rest } = old
      return rest
    })
  }

  const createPrompt = async (title: string, tpl: TemplateId) => {
    if (!project) return
    const doc = templateDoc(tpl, lang)
    const meta = await Api.CreatePrompt(project, title, JSON.stringify(doc), '')
    // Write the markdown right away so the file is never empty.
    const md = toMarkdown(doc, {
      title, dir: meta.dir, includeHeader: cfg?.includeHeader ?? true,
      labels: { step: t.step, error: t.error, note: t.note, attachment: t.attachment, headerTitle: t.headerTitle, headerIntro: t.headerIntro },
    })
    await Api.SavePrompt(project, meta.id, title, 'draft', '', md)
    setDialog(null)
    await refreshPrompts(project)
    void refreshProjects()
    openPrompt(project, meta.id, title, 'draft')
  }

  const copyForClaude = async () => {
    if (!activeTab) return
    const key = keyOf(activeTab.project, activeTab.id)
    await editors.current[key]?.flush()
    try {
      await Api.CopyForClaude(activeTab.project, activeTab.id)
      toast(t.copied)
      markStatusIfDraft('sent')
    } catch (e) {
      toast(errorText(e), 'error')
    }
  }

  const runInClaude = async () => {
    if (!activeTab) return
    await editors.current[active]?.flush()
    try {
      await Api.OpenInClaude(activeTab.project, activeTab.id)
      toast(t.runStarted)
      markStatusIfDraft('sent')
    } catch (e) {
      if (errorText(e) === 'NO_REPO') {
        toast(t.noRepo, 'info')
        setDialog({ kind: 'projectSettings' })
      } else toast(errorText(e), 'error')
    }
  }

  const markStatusIfDraft = (s: string) => {
    if (!activeTab || activeTab.status !== 'draft') return
    editors.current[active]?.setStatus(s)
  }

  const setStatus = (s: string) => editors.current[active]?.setStatus(s)

  const onSaved = (meta: store.PromptMeta) => {
    const key = keyOf(meta.project, meta.id)
    setTabs((old) => old.map((x) => (keyOf(x.project, x.id) === key ? { ...x, title: meta.title, status: meta.status } : x)))
    setPrompts((old) => {
      if (meta.project !== project) return old
      const rest = old.filter((p) => p.id !== meta.id)
      return [meta, ...rest]
    })
  }

  const deletePrompt = async (p: string, id: string) => {
    const key = keyOf(p, id)
    setTabs((old) => old.filter((x) => keyOf(x.project, x.id) !== key))
    if (active === key) setActive('')
    try {
      await Api.DeletePrompt(p, id)
      toast(t.deleted)
    } catch (e) {
      toast(errorText(e), 'error')
    }
    setDialog(null)
    void refreshPrompts(project)
    void refreshProjects()
  }

  // ---------- keyboard ----------
  useEffect(() => {
    let lastShift = 0
    const onKey = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (ctrl && !e.shiftKey && k === 'n') {
        e.preventDefault()
        if (project) setDialog({ kind: 'newPrompt' })
      } else if (ctrl && e.shiftKey && k === 'c') {
        e.preventDefault()
        void copyForClaude()
      } else if ((ctrl && e.shiftKey && k === 'f') || (ctrl && !e.shiftKey && k === 'p')) {
        e.preventDefault()
        setPanel('search')
        setTimeout(() => searchInput.current?.select(), 20)
      } else if (e.key === 'F10' && e.shiftKey) {
        e.preventDefault()
        void runInClaude()
      } else if (ctrl && k === 'w') {
        e.preventDefault()
        if (active) void closeTab(active)
      } else if (ctrl && e.key === 'Tab' && tabs.length > 1) {
        e.preventDefault()
        const i = tabs.findIndex((x) => keyOf(x.project, x.id) === active)
        const n = tabs[(i + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length]
        setActive(keyOf(n.project, n.id))
      } else if (ctrl && e.key === ',') {
        e.preventDefault()
        setDialog({ kind: 'settings' })
      } else if (e.key === 'Shift' && !e.repeat) {
        const now = Date.now()
        if (now - lastShift < 350) {
          setPanel('search')
          setTimeout(() => searchInput.current?.select(), 20)
        }
        lastShift = now
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Dropping a file outside the editor must not navigate the window away.
  useEffect(() => {
    const stop = (e: DragEvent) => {
      if (!(e.target as HTMLElement).closest?.('.ProseMirror')) e.preventDefault()
    }
    window.addEventListener('dragover', stop)
    window.addEventListener('drop', stop)
    return () => {
      window.removeEventListener('dragover', stop)
      window.removeEventListener('drop', stop)
    }
  }, [])

  useEffect(() => {
    const close = () => {
      setProjectMenu(false)
      setMoreMenu(false)
    }
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [])

  const grouped = useMemo(() => {
    const g: Record<string, store.PromptMeta[]> = { draft: [], sent: [], done: [] }
    for (const p of prompts) (g[p.status] ?? g.draft).push(p)
    return g
  }, [prompts])

  if (!cfg) return <div className="boot"><Logo size={40} /></div>

  const groupLabel = (s: string) => (s === 'sent' ? t.sent : s === 'done' ? t.done : t.drafts)

  return (
    <div className={'app' + (cfg.editorWidth === 'wide' ? ' is-wide' : '')}>
      {/* ---------- title bar ---------- */}
      <header className="titlebar" onDoubleClick={(e) => e.target === e.currentTarget && WindowToggleMaximise()}>
        <div className="tb-left">
          <span className="tb-logo"><Logo size={20} /></span>
          <div className="tb-widget-wrap">
            <button className="tb-widget" onClick={(e) => { e.stopPropagation(); setProjectMenu((v) => !v) }} title={t.openProject}>
              <span className="project-badge">{(project || '?').slice(0, 2).toUpperCase()}</span>
              <span className="tb-widget-text">{project || t.projects}</span>
              <ChevronDown size={14} />
            </button>
            {projectMenu && (
              <div className="menu" onClick={(e) => e.stopPropagation()}>
                {projects.map((p) => (
                  <button key={p.name} className={'menu-item' + (p.name === project ? ' is-active' : '')} onClick={() => { setProject(p.name); setProjectMenu(false) }}>
                    <span className="project-badge sm">{p.name.slice(0, 2).toUpperCase()}</span>
                    <span className="grow">{p.name}</span>
                    <span className="muted small">{p.prompts}</span>
                  </button>
                ))}
                {projects.length > 0 && <div className="menu-sep" />}
                <button className="menu-item" onClick={() => { setDialog({ kind: 'newProject' }); setProjectMenu(false) }}>
                  <FolderPlus size={15} /> <span className="grow">{t.newProject}</span>
                </button>
                {currentProject && (
                  <button className="menu-item" onClick={() => { setDialog({ kind: 'projectSettings' }); setProjectMenu(false) }}>
                    <SettingsIcon size={15} /> <span className="grow">{t.projectSettings}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="tb-drag" onDoubleClick={() => WindowToggleMaximise()} />
        <div className="tb-right">
          {activeTab && (
            <>
              <div className="tb-current" title={info?.file}>
                <FileText size={14} />
                <span>{activeTab.title || t.untitled}</span>
              </div>
              <button className="tb-icon run" title={`${t.runInClaude} (Shift+F10)`} onClick={runInClaude}>
                <Play size={16} fill="currentColor" />
              </button>
              <button className="tb-primary" title={`${t.copyForClaude} (Ctrl+Shift+C)`} onClick={copyForClaude}>
                <ClipboardCopy size={15} />
                <span>{t.copyForClaude}</span>
              </button>
            </>
          )}
          <button className="tb-icon" title={`${t.search} (Ctrl+Shift+F)`} onClick={() => { setPanel('search'); setTimeout(() => searchInput.current?.select(), 20) }}>
            <Search size={16} />
          </button>
          <button className="tb-icon" title={`${t.settings} (Ctrl+,)`} onClick={() => setDialog({ kind: 'settings' })}>
            <SettingsIcon size={16} />
          </button>
          <div className="win-controls">
            <button title={t.minimize} onClick={() => WindowMinimise()}><Minus size={15} /></button>
            <button title={t.maximize} onClick={() => WindowToggleMaximise()}><Maximize2 size={13} /></button>
            <button className="win-close" title={t.close} onClick={async () => { await Promise.all(Object.values(editors.current).map((e) => e?.flush())); Quit() }}><X size={16} /></button>
          </div>
        </div>
      </header>

      <div className="workspace">
        {/* ---------- tool window stripe ---------- */}
        <nav className="stripe">
          <button className={'stripe-btn' + (panel === 'project' ? ' is-active' : '')} title={t.project} onClick={() => setPanel(panel === 'project' ? null : 'project')}>
            <Folder size={18} />
          </button>
          <button className={'stripe-btn' + (panel === 'search' ? ' is-active' : '')} title={t.search} onClick={() => { setPanel(panel === 'search' ? null : 'search'); setTimeout(() => searchInput.current?.focus(), 20) }}>
            <Search size={18} />
          </button>
          <span className="spacer" />
          <button className="stripe-btn" title={t.settings} onClick={() => setDialog({ kind: 'settings' })}>
            <SettingsIcon size={18} />
          </button>
        </nav>

        {/* ---------- side panel ---------- */}
        {panel && (
          <aside className="island side" style={{ width: cfg.sidebarWidth }}>
            {panel === 'project' ? (
              <>
                <div className="side-head">
                  <span className="side-title">{t.project}</span>
                  <span className="spacer" />
                  <button className="icon-btn" title={`${t.newPrompt} (Ctrl+N)`} disabled={!project} onClick={() => setDialog({ kind: 'newPrompt' })}>
                    <Plus size={16} />
                  </button>
                </div>
                <div className="side-body">
                  {project && (
                    <div className="tree-root" title={currentProject?.path}>
                      <FolderOpen size={15} className="tree-folder" />
                      <span className="grow strong">{project}</span>
                      {currentProject?.repoPath && <span className="muted small ellipsis" title={currentProject.repoPath}>{currentProject.repoPath.split(/[\\/]/).pop()}</span>}
                    </div>
                  )}
                  {project && prompts.length === 0 && (
                    <button className="empty-cta" onClick={() => setDialog({ kind: 'newPrompt' })}>
                      <Plus size={15} /> {t.noPrompts}
                    </button>
                  )}
                  {STATUS_ORDER.map((s) =>
                    grouped[s].length === 0 ? null : (
                      <div key={s} className="tree-group">
                        <button className="tree-group-head" onClick={() => setCollapsed((c) => ({ ...c, [s]: !c[s] }))}>
                          {collapsed[s] ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                          <span className={`dot dot-${s}`} />
                          <span className="grow">{groupLabel(s)}</span>
                          <span className="count">{grouped[s].length}</span>
                        </button>
                        {!collapsed[s] &&
                          grouped[s].map((p) => {
                            const key = keyOf(p.project, p.id)
                            return (
                              <div key={p.id} className={'tree-item' + (key === active ? ' is-active' : '')} onClick={() => openPrompt(p.project, p.id, p.title, p.status)} title={p.file}>
                                <FileText size={15} className="tree-file" />
                                <span className="grow ellipsis">{p.title || t.untitled}</span>
                                <span className="tree-date">{p.updated.slice(5, 10).replace('-', '.')}</span>
                                <button className="tree-del" title={t.deletePrompt} onClick={(e) => { e.stopPropagation(); setDialog({ kind: 'delete', project: p.project, id: p.id }) }}>
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            )
                          })}
                      </div>
                    ),
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="side-head">
                  <span className="side-title">{t.search}</span>
                </div>
                <div className="search-box">
                  <Search size={15} />
                  <input ref={searchInput} value={query} placeholder={t.searchHint} onChange={(e) => setQuery(e.target.value)} />
                  {query && <button className="icon-btn" onClick={() => setQuery('')}><X size={14} /></button>}
                </div>
                <div className="side-body">
                  {query && hits.length === 0 && <div className="muted pad">{t.noResults}</div>}
                  {hits.map((h) => (
                    <div key={h.project + h.id} className="hit" onClick={() => openPrompt(h.project, h.id, h.title)}>
                      <div className="hit-title"><FileText size={14} /> <span className="ellipsis">{h.title}</span><span className="muted small">{h.project}</span></div>
                      {h.snippet && <div className="hit-snippet">{h.snippet}</div>}
                    </div>
                  ))}
                </div>
              </>
            )}
          </aside>
        )}

        {/* ---------- editor area ---------- */}
        <main className="island main">
          {tabs.length > 0 && (
            <div className="tabs">
              {tabs.map((x) => {
                const key = keyOf(x.project, x.id)
                const dirty = infos[key]?.save === 'dirty' || infos[key]?.save === 'saving'
                return (
                  <div key={key} className={'tab' + (key === active ? ' is-active' : '')} onClick={() => setActive(key)} onMouseDown={(e) => e.button === 1 && closeTab(key)} title={`${x.project} › ${x.title}`}>
                    <span className={`dot dot-${x.status}`} />
                    <span className="tab-title">{x.title || t.untitled}</span>
                    {x.project !== project && <span className="tab-project">{x.project}</span>}
                    <button className={'tab-close' + (dirty ? ' is-dirty' : '')} onClick={(e) => { e.stopPropagation(); void closeTab(key) }}>
                      <X size={13} />
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {activeTab && (
            <div className="breadcrumbs">
              <span className="crumb" onClick={() => setProject(activeTab.project)}>{activeTab.project}</span>
              <ChevronRight size={13} />
              <span className="crumb strong">{activeTab.title || t.untitled}</span>
              <span className="spacer" />
              <div className="status-pills">
                {STATUS_ORDER.map((s) => (
                  <button key={s} className={'pill pill-' + s + (activeTab.status === s ? ' is-active' : '')} onClick={() => setStatus(s)}>
                    {activeTab.status === s && <Check size={12} />} {statusLabel(t, s)}
                  </button>
                ))}
              </div>
              <div className="tb-widget-wrap">
                <button className="icon-btn" title={t.more} onClick={(e) => { e.stopPropagation(); setMoreMenu((v) => !v) }}>
                  <MoreHorizontal size={16} />
                </button>
                {moreMenu && info && (
                  <div className="menu right" onClick={(e) => e.stopPropagation()}>
                    <button className="menu-item" onClick={() => { void Api.RevealInExplorer(info.file); setMoreMenu(false) }}><FolderOpen size={15} /><span className="grow">{t.revealInExplorer}</span></button>
                    <button className="menu-item" onClick={() => { void Api.CopyText(info.file).then(() => toast(t.copyPath)); setMoreMenu(false) }}><Copy size={15} /><span className="grow">{t.copyPath}</span></button>
                    <button className="menu-item" onClick={() => { void Api.CopyText(editors.current[active]?.markdown() ?? '').then(() => toast(t.copyMarkdown)); setMoreMenu(false) }}><ClipboardCopy size={15} /><span className="grow">{t.copyMarkdown}</span></button>
                    <div className="menu-sep" />
                    <button className="menu-item danger" onClick={() => { setDialog({ kind: 'delete', project: activeTab.project, id: activeTab.id }); setMoreMenu(false) }}><Trash2 size={15} /><span className="grow">{t.deletePrompt}</span></button>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="editors">
            {tabs.map((x) => {
              const key = keyOf(x.project, x.id)
              return (
                <PromptEditor
                  key={key + lang}
                  ref={(h) => { editors.current[key] = h }}
                  project={x.project}
                  id={x.id}
                  t={t}
                  includeHeader={cfg.includeHeader}
                  active={key === active}
                  onInfo={(i) => setInfos((old) => ({ ...old, [key]: i }))}
                  onSaved={onSaved}
                />
              )
            })}
            {!activeTab && <Welcome t={t} hasProject={!!project} onNewPrompt={() => setDialog({ kind: project ? 'newPrompt' : 'newProject' })} />}
          </div>
        </main>
      </div>

      {/* ---------- status bar ---------- */}
      <footer className="statusbar">
        {info ? (
          <>
            <button className="sb-item sb-path" title={t.revealInExplorer} onClick={() => Api.RevealInExplorer(info.file)}>
              {info.file}
            </button>
            <span className="spacer" />
            <span className={'sb-item sb-save sb-' + info.save}>{info.save === 'saved' ? t.saved : info.save === 'saving' ? t.saving : t.unsaved}</span>
            <span className="sb-item">{info.words} {t.words}</span>
            <span className="sb-item">~{info.tokens.toLocaleString()} {t.tokens}</span>
            <span className="sb-item">{info.images} {t.images}</span>
            <span className="sb-item">UTF-8</span>
            <span className="sb-item">Markdown</span>
          </>
        ) : (
          <>
            <span className="sb-item">{cfg.rootDir}</span>
            <span className="spacer" />
            <span className="sb-item">Dropbrief {version}</span>
          </>
        )}
      </footer>

      {/* ---------- dialogs ---------- */}
      {dialog?.kind === 'newPrompt' && project && <NewPromptDialog t={t} project={project} onClose={() => setDialog(null)} onCreate={createPrompt} />}
      {dialog?.kind === 'newProject' && (
        <ProjectDialog
          t={t}
          onClose={() => setDialog(null)}
          onSubmit={async (name, repo) => {
            const p = await Api.CreateProject(name)
            if (repo) await Api.SetProjectRepo(p.name, repo)
            await refreshProjects()
            setProject(p.name)
            setDialog(null)
          }}
        />
      )}
      {dialog?.kind === 'projectSettings' && currentProject && (
        <ProjectDialog
          t={t}
          initial={{ name: currentProject.name, repoPath: currentProject.repoPath }}
          onClose={() => setDialog(null)}
          onSubmit={async (name, repo) => {
            let target = currentProject.name
            if (name !== currentProject.name) {
              // Tabs of the renamed project point at old folders: flush and close them first.
              const affected = tabs.filter((x) => x.project === currentProject.name)
              for (const x of affected) await editors.current[keyOf(x.project, x.id)]?.flush()
              setTabs((old) => old.filter((x) => x.project !== currentProject.name))
              target = (await Api.RenameProject(currentProject.name, name)).name
            }
            await Api.SetProjectRepo(target, repo)
            await refreshProjects()
            setProject(target)
            setDialog(null)
          }}
        />
      )}
      {dialog?.kind === 'settings' && (
        <SettingsDialog
          t={t}
          value={cfg}
          version={version}
          onClose={() => setDialog(null)}
          onSave={async (s) => {
            const rootChanged = s.rootDir !== cfg.rootDir
            if (rootChanged) {
              await Promise.all(Object.values(editors.current).map((e) => e?.flush()))
              s = { ...s, openTabs: [], activeTab: '', lastProject: '' } as settings.Settings
            }
            const saved = await Api.SaveSettings(s)
            setCfg(saved)
            if (rootChanged) {
              setTabs([])
              setActive('')
              const list = await refreshProjects()
              setProject(list[0]?.name ?? '')
            }
            setDialog(null)
          }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog t={t} danger text={t.deleteConfirm} onClose={() => setDialog(null)} onConfirm={() => deletePrompt(dialog.project, dialog.id)} />
      )}

      <SlashMenu />
      <Toasts />
    </div>
  )
}

function Welcome({ t, hasProject, onNewPrompt }: { t: Dict; hasProject: boolean; onNewPrompt: () => void }) {
  const rows: [string, string][] = [
    ['Ctrl+N', t.scNew],
    ['Ctrl+V', t.scPaste],
    ['/', t.scSlash],
    ['Ctrl+Shift+C', t.scCopy],
    ['Shift+F10', t.scRun],
    ['Ctrl+Shift+F', t.scSearch],
  ]
  return (
    <div className="welcome">
      <Logo size={64} />
      <h1>{t.welcomeTitle}</h1>
      <p>{t.welcomeBody}</p>
      <button className="btn btn-primary btn-lg" onClick={onNewPrompt}>
        <Plus size={16} /> {hasProject ? t.newPrompt : t.firstProject}
      </button>
      <div className="shortcuts">
        {rows.map(([k, label]) => (
          <div key={k} className="shortcut">
            <span>{label}</span>
            <kbd>{k}</kbd>
          </div>
        ))}
      </div>
    </div>
  )
}
