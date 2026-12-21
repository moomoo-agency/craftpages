import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon, arrowLeft } from '@wordpress/icons'
import Sidebar, { type ViewId } from './components/Sidebar'
import PagesView from './views/PagesView'
import PageEditor, { type EditorMode, type Viewport } from './views/PageEditor'
import BlogView from './views/BlogView'
import SeoView from './views/SeoView'
import SearchView from './views/SearchView'
import ConsentView from './views/ConsentView'
import FormsView from './views/FormsView'
import CollectionsView from './views/CollectionsView'
import ProjectsModal from './components/ProjectsModal'
import MediaView from './views/MediaView'
import SettingsView from './views/SettingsView'
import ProjectSettingsView from './views/ProjectSettingsView'
import PublishView from './views/PublishView'
import AiView from './views/AiView'
import ComponentsView from './views/ComponentsView'
import DraftBar from './components/DraftBar'
import { errorMessage, formatDate, useAppEvent, useStoredState } from './lib/api'
import { useTheme } from './lib/theme'
import { describeRun } from './lib/schedule'
import { useUpdate } from './lib/updates'
import { useSyncStatus } from './lib/sync'
import { useT } from './i18n'
import { VIEW_TITLES } from './lib/views'
import { FEATURES } from '../../shared/features'
import type { PendingPublish } from './components/DraftBar'
import { addressOfFile } from '../../shared/blog-urls'
import type { DraftState, McpStatus, ProjectTask, SaveResult, Workspace } from '../../shared/types'
import TasksView from './views/TasksView'

function App(): React.JSX.Element {
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [view, setView] = useState<ViewId>('pages')
  /** Pages: the list or the translations grid (kept while a page is open). */
  const [pagesTab, setPagesTab] = useState<'pages' | 'translations'>('pages')
  const [editing, setEditing] = useState<{ path: string; focus?: string } | null>(null)
  // Screens left by links inside the app (not the sidebar): the back arrow returns to the last.
  const [trail, setTrail] = useState<{ view: ViewId; editing: typeof editing }[]>([])
  // The shared part last opened from Shared parts, to show it again on the way back.
  const [componentFocus, setComponentFocus] = useState<{ id: string; page: string } | null>(null)
  const [drafts, setDrafts] = useState<DraftState>({ pages: [], stale: [] })
  const [lastSave, setLastSave] = useState<SaveResult | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [baseUrl, setBaseUrl] = useState('')
  const [codeEditor, setCodeEditor] = useState(false)
  /**
   * Saved changes not on the live site yet (files, and how many are pages); null while
   * unknown or when publishing isn't set up, so nothing nags a client whose agency publishes.
   */
  const [pendingPublish, setPendingPublish] = useState<PendingPublish | null>(null)
  // Only the latest ask counts: a status asked mid-publish can come back after the one asked
  // when it finished (with speed settings on it takes a while), and would bring back the old count.
  const pendingAsk = useRef(0)
  const refreshPending = useCallback((): void => {
    const ask = ++pendingAsk.current
    Promise.all([window.api.getSiteSettings(), window.api.deployStatus()]).then(
      ([site, status]) => {
        if (ask !== pendingAsk.current) return
        const { deploy } = site
        const target =
          deploy.target === 'server'
            ? deploy.remoteDir || '/'
            : deploy.target === 'pages'
              ? deploy.projectName
              : deploy.workerName
        setPendingPublish(
          deploy.connection && target
            ? { files: status.changed, pages: status.changedPages.length }
            : null
        )
      },
      () => ask === pendingAsk.current && setPendingPublish(null)
    )
  }, [])
  const [projectsOpen, setProjectsOpen] = useState(false)
  /** The open project's to-do list (the sidebar shows how many are open). */
  const [tasks, setTasks] = useState<ProjectTask[]>([])
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [editorMode, setEditorMode] = useStoredState<EditorMode>('editor.mode', 'edit')
  const [viewport, setViewport] = useStoredState<Viewport>('editor.viewport', 'desktop')
  const [mcp, setMcp] = useState<McpStatus | null>(null)
  const update = useUpdate()
  const [pendingProposals, setPendingProposals] = useState(0)
  const [theme, setTheme] = useTheme()
  const sync = useSyncStatus(workspace)
  const t = useT()

  // Other computers see which page this one has open (and in which mode).
  const announcedPage = view === 'pages' ? (editing?.path ?? null) : null
  useEffect(() => {
    if (sync && sync.mode !== 'off')
      window.api.announcePresence(announcedPage, announcedPage ? editorMode : null).catch(() => {})
  }, [announcedPage, editorMode, sync?.mode]) // eslint-disable-line react-hooks/exhaustive-deps

  // A sync that brought files in: open pages reload, like after a save elsewhere.
  const lastSync = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    const at = sync?.lastSync
    if (lastSync.current !== undefined && at && at !== lastSync.current && !sync?.busy)
      setReloadToken((n) => n + 1)
    lastSync.current = at
  }, [sync?.lastSync, sync?.busy])

  // Success messages go away on their own; errors stay until dismissed.
  useEffect(() => {
    if (toast?.kind !== 'success') return
    const timer = setTimeout(() => setToast(null), 10_000)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    window.api.getWorkspace().then((current) => current && setWorkspace(current))
    window.api.getMcpStatus().then(setMcp)
    window.api.getDrafts().then(setDrafts)
    window.api
      .listProposals()
      .then((list) => setPendingProposals(list.filter((p) => p.status === 'pending').length))
  }, [])

  useEffect(() => {
    const root = workspace?.root
    ;(root ? window.api.listTasks() : Promise.resolve([])).then(setTasks, () => setTasks([]))
  }, [workspace?.root])

  useAppEvent((event) => {
    if (event.type === 'tasks') {
      if (event.root === workspace?.root) setTasks(event.tasks)
      return
    }
    if (event.type === 'workspace') {
      setWorkspace((previous) => {
        if (previous?.root !== event.workspace?.root) {
          setEditing(null)
          setTrail([])
        }
        return event.workspace
      })
    } else if (event.type === 'scheduled') {
      const { run } = event
      const other = run.root !== workspace?.root
      const message = describeRun(run, t)
      setToast({
        kind: run.error || run.blocked.length ? 'error' : 'success',
        text: other ? t('app.scheduledOtherProject', { project: run.project, message }) : message
      })
      // Pages on screen may have just changed underneath.
      if (!other) {
        setReloadToken((n) => n + 1)
        refreshPending()
      }
    } else if (event.type === 'deploy-end' && event.root === workspace?.root) {
      // A publish finished, maybe after leaving the Publish view: the live site caught up,
      // so "saved · not online yet" from the last save isn't true any more.
      if (event.target === 'production' && !event.error) setLastSave(null)
      refreshPending()
    } else if (event.type === 'drafts') {
      setDrafts(event.drafts)
    } else if (event.type === 'mcp') {
      setMcp(event.status)
    } else if (event.type === 'proposals') {
      setPendingProposals(event.proposals.filter((p) => p.status === 'pending').length)
    }
  })

  useEffect(() => {
    if (workspace) refreshPending()
  }, [workspace?.root, refreshPending]) // eslint-disable-line react-hooks/exhaustive-deps

  // Any change to the site's files (the code editor, media, SEO, a sync, an undo, an editor
  // outside the app) rescans the workspace into a new object: "ready to publish" follows.
  // Saving from here and publishing refresh it on their own; this covers everything else.
  const lastWorkspace = useRef(workspace)
  useEffect(() => {
    if (!workspace || lastWorkspace.current === workspace) return
    const sameProject = lastWorkspace.current?.root === workspace.root
    lastWorkspace.current = workspace
    if (!sameProject) return
    const timer = setTimeout(refreshPending, 500)
    return () => clearTimeout(timer)
  }, [workspace, refreshPending])

  useEffect(() => {
    if (workspace)
      window.api.getSiteSettings().then((site) => {
        setBaseUrl(site.baseUrl)
        setCodeEditor(site.editing.codeEditor)
      })
  }, [workspace?.root, view]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Writes every draft to the site folder; false when it failed (the error is shown). */
  const saveAll = useCallback(async (): Promise<boolean> => {
    setSaving(true)
    setSaveError(null)
    try {
      setLastSave(await window.api.saveAll())
      setReloadToken((n) => n + 1)
      refreshPending()
      return true
    } catch (error) {
      setSaveError(errorMessage(error))
      return false
    } finally {
      setSaving(false)
    }
  }, [refreshPending])

  const discard = async (path: string | null): Promise<void> => {
    await window.api.discardDrafts(path)
    setReloadToken((n) => n + 1)
  }

  const undoSave = async (): Promise<void> => {
    if (!lastSave?.historyId) return
    try {
      await window.api.revertHistory(lastSave.historyId)
      setLastSave(null)
      refreshPending()
      setReloadToken((n) => n + 1)
    } catch (error) {
      setSaveError(errorMessage(error))
    }
  }

  // ⌘S / Ctrl+S saves every page with drafts, from anywhere in the app.
  const saveRef = useRef(saveAll)
  useEffect(() => {
    saveRef.current = saveAll
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        saveRef.current()
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'o') {
        event.preventDefault()
        setProjectsOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** Forms view opened from a page: that page's forms first. */
  const [formsFocus, setFormsFocus] = useState<string | undefined>(undefined)
  /** A collection to open in Collections (from the page editor's right-click). */
  const [collectionFocus, setCollectionFocus] = useState<string | null>(null)

  const show = (next: ViewId): void => {
    if (next !== 'forms') setFormsFocus(undefined)
    setCollectionFocus(null)
    // Coming back from Publish (or going there): the live site may have just caught up.
    if (next === 'publish' || view === 'publish') refreshPending()
    setView(next)
    if (next !== 'pages') setEditing(null)
  }

  /** A link inside the app: the screen it leaves is remembered for the back arrow. */
  const remember = (): void => setTrail((list) => [...list, { view, editing }].slice(-30))
  const navigate = (next: ViewId): void => {
    if (next === view && !editing) return
    remember()
    show(next)
  }
  /** The sidebar: a fresh start, like typing an address. */
  const navigateTop = (next: ViewId): void => {
    setTrail([])
    show(next)
  }
  const goBack = (): void => {
    const last = trail[trail.length - 1]
    if (!last) {
      setEditing(null)
      return
    }
    setTrail((list) => list.slice(0, -1))
    show(last.view)
    setEditing(last.editing)
  }
  const goBackRef = useRef(goBack)
  useEffect(() => {
    goBackRef.current = goBack
  })
  // ⌘[ (Ctrl+[ elsewhere) goes back, as in a browser; not while typing in a field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== '[' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
      event.preventDefault()
      goBackRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Buttons outside the views (the import report in the Projects window) ask for a view.
  const navigateRef = useRef(navigate)
  useEffect(() => {
    navigateRef.current = navigate
  })
  useEffect(() => {
    const onNavigate = (event: Event): void => navigateRef.current((event as CustomEvent<ViewId>).detail)
    window.addEventListener('cp:navigate', onNavigate)
    return () => window.removeEventListener('cp:navigate', onNavigate)
  }, [])

  const editPage = (path: string, focus?: string): void => {
    if (view === 'components' && focus) setComponentFocus({ id: focus, page: path })
    remember()
    setView('pages')
    setEditing({ path, focus })
  }

  const last = trail[trail.length - 1]
  const lastTitle = last?.editing
    ? workspace?.pages.find((page) => page.path === last.editing!.path)?.title || last.editing.path
    : null
  const backLabel = !last
    ? t('pages.backToPages')
    : t('pages.backTo', { view: lastTitle ?? t(VIEW_TITLES[last.view]) })

  const editingPage = editing
    ? workspace?.pages.find((page) => page.path === editing.path)
    : undefined
  const draftPaths = new Set(drafts.pages.map((page) => page.path))
  const editingDrafts = editing
    ? drafts.pages.find((page) => page.path === editing.path)
    : undefined

  return (
    <div className="app">
      <Sidebar
        workspace={workspace}
        view={view}
        mcp={mcp}
        pendingProposals={pendingProposals}
        update={update}
        sync={sync}
        unsaved={drafts.pages.length}
        pendingPublish={pendingPublish}
        openTasks={tasks.filter((task) => !task.done).length}
        onNavigate={navigateTop}
        onOpenProjects={() => setProjectsOpen(true)}
      />

      <main className="main">
        <header className="topbar">
          {view === 'pages' && editing ? (
            <div className="topbar__page">
              <button
                className="btn btn--ghost btn--icon"
                onClick={goBack}
                aria-label={backLabel}
                title={backLabel}
              >
                <Icon icon={arrowLeft} size={18} />
              </button>
              <div className="topbar__title">
                <h1 title={editingPage?.title || editing.path}>
                  {editingPage?.title || t('app.untitled')}
                </h1>
                <span title={editing.path}>
                  {/^index\.html?$/i.test(editing.path)
                    ? t('pages.homePage')
                    : (baseUrl ? baseUrl.replace(/^https?:\/\//, '').replace(/\/$/, '') : '') +
                      addressOfFile(editing.path)}
                </span>
              </div>
            </div>
          ) : (
            <div className="topbar__page">
              {last && (
                <button className="btn btn--ghost btn--icon" onClick={goBack} aria-label={backLabel} title={backLabel}>
                  <Icon icon={arrowLeft} size={18} />
                </button>
              )}
              <h1>{t(VIEW_TITLES[view])}</h1>
            </div>
          )}
          <div className="topbar__right">
            {saveError && (
              <span className="topbar__error" role="alert">
                <span title={saveError}>{t('app.saveFailed', { error: saveError })}</span>
                <button
                  className="btn btn--ghost btn--small btn--icon"
                  aria-label={t('app.dismissError')}
                  onClick={() => setSaveError(null)}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </span>
            )}
            <DraftBar
              drafts={drafts}
              currentPage={view === 'pages' ? editing?.path : undefined}
              pendingPublish={pendingPublish}
              lastSave={lastSave}
              busy={saving}
              onSaveAll={saveAll}
              onScheduled={(release) => {
                setReloadToken((n) => n + 1)
                setToast({
                  kind: 'success',
                  text: release.until
                    ? t('app.scheduledToastUntil', {
                        label: release.label,
                        at: formatDate(release.at),
                        until: formatDate(release.until)
                      })
                    : t('app.scheduledToast', { label: release.label, at: formatDate(release.at) })
                })
              }}
              onDiscard={discard}
              onUndo={undoSave}
              onOpenPage={(path) => editPage(path)}
              onDismiss={() => setLastSave(null)}
            />
          </div>
        </header>

        <section className={`content${view === 'pages' && editing ? ' content--flush' : ''}`}>
          {view === 'pages' &&
            (editing ? (
              <PageEditor
                key={`${editing.path}#${editing.focus ?? ''}`}
                path={editing.path}
                pages={workspace?.pages ?? []}
                focusComponent={editing.focus}
                reloadToken={reloadToken}
                drafts={editingDrafts}
                baseUrl={baseUrl}
                mode={!codeEditor && editorMode === 'code' ? 'edit' : editorMode}
                codeEditor={codeEditor}
                onModeChange={setEditorMode}
                viewport={viewport}
                onViewportChange={setViewport}
                onSaveAll={saveAll}
                onCodeSaved={(result) => {
                  setLastSave(result)
                  refreshPending()
                }}
                others={sync?.people.filter((person) => person.page === editing.path) ?? []}
                onOpenForms={(path) => {
                  setFormsFocus(path)
                  navigate('forms')
                }}
                onOpenPage={(path) => editPage(path)}
                onOpenCollection={(id) => {
                  navigate('collections')
                  setCollectionFocus(id)
                }}
              />
            ) : (
              <PagesView
                workspace={workspace}
                onOpenWorkspace={() => setProjectsOpen(true)}
                onEditPage={editPage}
                unsaved={draftPaths}
                onOpenBlog={FEATURES.blog ? () => navigate('blog') : undefined}
                people={sync?.people ?? []}
                tab={pagesTab}
                onTabChange={setPagesTab}
              />
            ))}
          {FEATURES.blog && view === 'blog' && (
            <BlogView
              workspace={workspace}
              mcp={mcp}
              onOpenPage={(path) => editPage(path)}
              onOpenAi={() => navigate('ai')}
            />
          )}
          {view === 'collections' && (
            <CollectionsView
              key={`${workspace?.root}#${collectionFocus ?? ''}`}
              workspace={workspace}
              focusId={collectionFocus}
              onEditPage={(path) => editPage(path)}
            />
          )}
          {view === 'components' && <ComponentsView workspace={workspace} focus={componentFocus} onEditPage={editPage} />}
          {view === 'media' && <MediaView workspace={workspace} onEditPage={editPage} />}
          {view === 'seo' && (
            <SeoView workspace={workspace} onEditPage={(path) => editPage(path)} />
          )}
          {view === 'tasks' && <TasksView workspace={workspace} tasks={tasks} onNavigate={navigate} />}
          {view === 'search' && <SearchView key={workspace?.root} workspace={workspace} />}
          {view === 'consent' && <ConsentView key={workspace?.root} workspace={workspace} />}
          {view === 'forms' && (
            <FormsView
              key={`${workspace?.root}#${formsFocus ?? ''}`}
              workspace={workspace}
              focusPath={formsFocus}
              onEditPage={(path) => editPage(path)}
            />
          )}
          {view === 'ai' && <AiView mcp={mcp} onOpenSettings={() => navigate('settings')} />}
          {view === 'publish' && (
            <PublishView
              workspace={workspace}
              drafts={drafts}
              saving={saving}
              onSaveAll={saveAll}
              onOpenPage={(path) => editPage(path)}
              onOpenSettings={() => navigate('project')}
            />
          )}
          {view === 'project' && (
            <ProjectSettingsView
              key={workspace?.root}
              workspace={workspace}
              onOpenAppSettings={() => navigate('settings')}
              onOpenTranslations={() => {
                setPagesTab('translations')
                navigate('pages')
              }}
              sync={sync}
            />
          )}
          {view === 'settings' && (
            <SettingsView mcp={mcp} theme={theme} onThemeChange={setTheme} update={update} />
          )}
        </section>
      </main>

      <div className="toast-region" role="status" aria-live="polite">
        {toast && (
          <div className={`toast toast--${toast.kind}`}>
            <span>{toast.text}</span>
            <button
              className="btn btn--small btn--ghost btn--icon"
              aria-label={t('common.dismiss')}
              onClick={() => setToast(null)}
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        )}
      </div>

      {projectsOpen && (
        <ProjectsModal
          current={workspace}
          onOpened={(opened) => {
            setWorkspace(opened)
            setEditing(null)
            setView('pages')
            setProjectsOpen(false)
          }}
          onOpenTasks={() => {
            setProjectsOpen(false)
            setView('tasks')
          }}
          onClose={() => setProjectsOpen(false)}
        />
      )}
    </div>
  )
}

export default App
