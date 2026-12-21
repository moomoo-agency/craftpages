import { useEffect, useState } from 'react'
import { Icon, check, grid, image, post, search as searchIcon, envelope, info } from '@wordpress/icons'
import { Explainer, Field, Notice } from './Field'
import { useT, type Key } from '../i18n'
import { errorMessage, useAppEvent } from '../lib/api'
import { importTasks } from './wordpress-tasks'
import type {
  TaskView,
  WordPressImportReport,
  WordPressImportStep,
  WordPressServerNeed,
  Workspace
} from '../../../shared/types'

/** Stable download address of the CraftPages Export plugin (a redirect on craftpages.app to the newest plugin release on GitHub). */
const PLUGIN_URL = 'https://craftpages.app/download/craftpages-export.zip'

type Translate = ReturnType<typeof useT>

interface Props {
  onOpened: (workspace: Workspace) => void
  onCancel: () => void
  onOpenTasks?: () => void
}

/**
 * Projects → Import from WordPress: open the CraftPages Export plugin's zip, choose a new
 * folder, convert, then show what came over and what is left to set up. The steps left go to
 * the project's Tasks, so they aren't lost when the window closes.
 */
export default function WordPressImport({ onOpened, onCancel, onOpenTasks }: Props): React.JSX.Element {
  const t = useT()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [report, setReport] = useState<WordPressImportReport | null>(null)
  const [picked, setPicked] = useState<{ zip: string; name: string; host: string } | null>(null)
  const [name, setName] = useState('')
  const [location, setLocation] = useState(() => localStorage.getItem(LOCATION_KEY) ?? '')
  const [target, setTarget] = useState<{ path: string; taken: boolean } | null>(null)
  const [progress, setProgress] = useState<{ step: WordPressImportStep; percent: number; detail?: string } | null>(null)

  useAppEvent((event) => {
    if (event.type === 'wordpress-progress' && busy) setProgress(event)
  })

  // Where site folders go: the last place used, or Documents.
  useEffect(() => {
    if (!localStorage.getItem(LOCATION_KEY)) window.api.defaultSitesLocation().then(setLocation)
  }, [])

  // The full path, and whether a folder with files is already there.
  useEffect(() => {
    let live = true
    const check =
      picked && location && name.trim() ? window.api.checkSiteFolder(location, name) : Promise.resolve(null)
    check.then(
      (found) => live && setTarget(found),
      () => live && setTarget(null)
    )
    return () => {
      live = false
    }
  }, [picked, location, name])

  const pick = async (): Promise<void> => {
    setError(null)
    try {
      const found = await window.api.pickWordPressExport()
      if (!found) return
      setPicked(found)
      setName(folderName(found))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const changeLocation = async (): Promise<void> => {
    const chosen = await window.api.chooseSitesLocation(location)
    if (!chosen) return
    setLocation(chosen)
    localStorage.setItem(LOCATION_KEY, chosen)
  }

  const start = async (): Promise<void> => {
    if (!picked) return
    setError(null)
    setProgress({ step: 'unpack', percent: 0 })
    setBusy(picked.name || picked.host)
    try {
      const done = await window.api.importWordPress(picked.zip, location, name)
      // The import opened the new project: its to-do list gets the steps left.
      await window.api.addTasks(importTasks(done, t)).catch(() => null)
      setReport(done)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  if (report) {
    const openSite = async (): Promise<Workspace> => window.api.openProject(report.root)
    return (
      <div className="get-sync">
        <ImportReport
          report={report}
          showTasksNote
          onAction={async (view) => {
            // The views live behind the dialog: open the project, then go there.
            onOpened(await openSite())
            window.dispatchEvent(new CustomEvent('cp:navigate', { detail: view }))
          }}
        />
        <div className="panel__actions panel__actions--start wp-report__foot">
          <button className="btn btn--primary" onClick={async () => onOpened(await openSite())}>
            {t('wordpress.open')}
          </button>
          {onOpenTasks && (
            <button
              className="btn"
              onClick={async () => {
                onOpened(await openSite())
                onOpenTasks()
              }}
            >
              {t('wordpress.openTasks')}
            </button>
          )}
        </div>
      </div>
    )
  }

  if (busy) {
    const percent = progress?.percent ?? 0
    return (
      <div className="get-sync">
        <div className="wp-progress" role="status">
          <strong>{t('wordpress.working', { name: busy })}</strong>
          <progress max={100} value={percent} aria-label={t('wordpress.progressLabel')} />
          <span className="small">
            <span className="wp-progress__step">{t(`wordpress.step_${progress?.step ?? 'unpack'}` as Key)}</span>
            {progress?.detail && <span className="muted"> · {progress.detail}</span>}
            <span className="wp-progress__percent">{percent}%</span>
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="get-sync">
      {!picked && <Explainer title={t('wordpress.introTitle')}>{t('wordpress.intro')}</Explainer>}
      {!picked && (
        <p className="small">
          {t('wordpress.pluginNeed')}{' '}
          <button className="link" onClick={() => window.api.openExternal(PLUGIN_URL)}>
            {t('wordpress.pluginGet')}
          </button>
        </p>
      )}
      {error && (
        <div role="alert">
          <Notice kind="error">{error}</Notice>
        </div>
      )}
      {picked ? (
        <>
          <p className="wp-picked">
            {t('wordpress.pickedFrom', { name: picked.name || picked.host, host: picked.host })}
          </p>
          <Field label={t('wordpress.folderName')} hint={t('wordpress.folderNameHint')}>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} spellCheck={false} />
          </Field>
          <div className="field">
            <span className="field__label">{t('wordpress.location')}</span>
            <div className="wp-location">
              <span className="mono small">{location}</span>
              <button className="btn btn--small" onClick={changeLocation}>
                {t('wordpress.changeLocation')}
              </button>
            </div>
          </div>
          {target && (
            <p className={target.taken ? 'small error-text' : 'small muted'}>
              {target.taken ? t('wordpress.folderTaken', { path: target.path }) : t('wordpress.folderPath', { path: target.path })}
            </p>
          )}
          <div className="panel__actions panel__actions--start">
            <button className="btn" onClick={() => setPicked(null)}>
              {t('wordpress.back')}
            </button>
            <button className="btn btn--primary" onClick={start} disabled={!name.trim() || !target || target.taken}>
              {t('wordpress.startImport')}
            </button>
          </div>
        </>
      ) : (
        <div className="panel__actions panel__actions--start">
          <button className="btn" onClick={onCancel}>
            {t('wordpress.cancel')}
          </button>
          <button className="btn btn--primary" onClick={pick}>
            {t('wordpress.choose')}
          </button>
        </div>
      )}
    </div>
  )
}

const LOCATION_KEY = 'cp.wordpressImportLocation'

/** A short folder name from the site address: mysite.test → mysite, www.example.co.uk → example. */
function folderName(site: { name: string; host: string }): string {
  const parts = site.host.replace(/^www\./, '').split('.')
  const base = parts.length > 2 && parts[parts.length - 2].length <= 3 ? parts[parts.length - 3] : parts[0]
  return (base || site.name || 'site').toLowerCase().replace(/[^a-z0-9-]+/g, '-')
}

/** What the import did and what is left: shown right after it, and from Tasks later. */
export function ImportReport({
  report,
  showTasksNote,
  onAction
}: {
  report: WordPressImportReport
  showTasksNote?: boolean
  onAction?: (view: TaskView) => void
}): React.JSX.Element {
  const t = useT()
  const { blog } = report
  const entries = report.collections.reduce((n, c) => n + (c.collection ? c.entries : 0), 0)
  const posts = blog ? blog.posts : 0
  const go = (view: TaskView, label: string): React.ReactNode =>
    onAction && (
      <button className="btn btn--small btn--accent" onClick={() => onAction(view)}>
        {label}
      </button>
    )

  const stats: [number, Key][] = [
    [report.pages, 'wordpress.statPages'],
    [report.files, 'wordpress.statFiles'],
    [posts, 'wordpress.statPosts'],
    [entries, 'wordpress.statEntries']
  ]

  const finish = finishItems(report, t)

  return (
    <div className="wp-report">
      <header className="wp-report__hero">
        <span className="wp-report__done" aria-hidden="true">
          <Icon icon={check} size={28} />
        </span>
        <div>
          <h3>{t('wordpress.doneTitle', { name: report.siteName })}</h3>
          <p className="muted">{t('wordpress.doneFrom', { address: report.oldAddress })}</p>
        </div>
      </header>
      <dl className="wp-report__stats">
        {stats
          .filter(([n], i) => n > 0 || i < 2)
          .map(([n, key]) => (
            <div key={key} className="wp-stat">
              <dd>{n.toLocaleString()}</dd>
              <dt>{t(key, { count: n })}</dt>
            </div>
          ))}
      </dl>

      <h4 className="wp-report__title">{t('wordpress.importedTitle')}</h4>
      <div className="wp-cards">
        {blog && blog.posts + blog.drafts > 0 && (
          <article className="wp-card">
            <header className="wp-card__head">
              <span className="wp-card__icon" aria-hidden="true">
                <Icon icon={post} size={20} />
              </span>
              <div className="wp-card__title">
                <strong>{t('wordpress.blogTitle')}</strong>
                <span className="muted small">
                  {t('wordpress.blogLine', { count: blog.posts, path: blog.listPath })}
                  {blog.drafts > 0 && <> · {t('wordpress.blogDrafts', { count: blog.drafts })}</>}
                </span>
              </div>
              {go('blog', t('wordpress.openBlog'))}
            </header>
            <Notes
              items={[
                !blog.layout && t('wordpress.blogNoLayout'),
                blog.layout && blog.missing.length > 0 && t('wordpress.blogMissing', { parts: blog.missing.join(', ') }),
                blog.rendered > 0 && t('wordpress.blogRendered', { count: blog.rendered }),
                blog.skipped.length > 0 && t('wordpress.blogSkipped', { count: blog.skipped.length })
              ]}
            />
          </article>
        )}
        {report.collections.map((c) => (
          <article key={c.postType} className={`wp-card${c.collection ? '' : ' wp-card--muted'}`}>
            <header className="wp-card__head">
              <span className="wp-card__icon" aria-hidden="true">
                <Icon icon={grid} size={20} />
              </span>
              <div className="wp-card__title">
                <strong>{c.label}</strong>
                <span className="muted small">
                  {c.collection
                    ? t('wordpress.collectionLine', { count: c.entries })
                    : t('wordpress.collectionProblem', { problem: c.problem ?? '' })}
                  {c.entryPages && <> · {t('wordpress.collectionPages', { pattern: c.entryPages })}</>}
                </span>
              </div>
              {c.collection && go('collections', t('wordpress.openCollections'))}
            </header>
            {c.collection && (
              <>
                {c.entryPagesNote && (
                  <Notes
                    items={[
                      c.entryPagesNote.reason === 'unmapped'
                        ? t('wordpress.collectionKept', { share: c.entryPagesNote.share })
                        : t('wordpress.collectionKeptPattern')
                    ]}
                  />
                )}
                <div className="wp-fields">
                  {c.matched.length > 0 && (
                    <div>
                      <span className="wp-fields__label">{t('wordpress.collectionOnCard')}</span>
                      {c.matched.map((f) => (
                        <span key={f} className="wp-chip wp-chip--strong">{f}</span>
                      ))}
                    </div>
                  )}
                  {c.added.length > 0 && (
                    <div>
                      <span className="wp-fields__label">{t('wordpress.collectionAdded')}</span>
                      {c.added.map((f) => (
                        <span key={f} className="wp-chip">{f}</span>
                      ))}
                    </div>
                  )}
                </div>
                {c.skipped.length > 0 && (
                  <details className="wp-details">
                    <summary>{t('wordpress.collectionSkippedCount', { count: c.skipped.length })}</summary>
                    <ul>
                      {c.skipped.map((s) => (
                        <li key={s.field}>
                          <strong>{s.field}</strong> <span className="muted">— {s.reason}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            )}
          </article>
        ))}
      </div>

      <h4 className="wp-report__title">{t('wordpress.finishTitle')}</h4>
      {finish.length === 0 ? (
        <p className="muted">{t('wordpress.nothing')}</p>
      ) : (
        <>
          <p className="muted small">{t('wordpress.finishIntro')}</p>
          <div className="wp-cards">
            {finish.map((item) => (
              <article key={item.key} className={`wp-card wp-card--${item.kind}`}>
                <header className="wp-card__head">
                  <span className="wp-card__icon" aria-hidden="true">
                    <Icon icon={item.icon} size={20} />
                  </span>
                  <div className="wp-card__title">
                    <strong>{item.title}</strong>
                    <span className="small">{item.text}</span>
                  </div>
                  {item.action && go(item.action.view, item.action.label)}
                </header>
                {item.pages && item.pages.length > 0 && (
                  <details className="wp-details">
                    <summary>{t('wordpress.showPages')}</summary>
                    <ul className="mono small">
                      {item.pages.slice(0, 30).map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                      {item.pages.length > 30 && <li>…</li>}
                    </ul>
                  </details>
                )}
              </article>
            ))}
          </div>
        </>
      )}
      {showTasksNote && finish.length > 0 && <p className="wp-report__tasks muted small">{t('wordpress.tasksNote')}</p>}
    </div>
  )
}

interface FinishItem {
  key: string
  /** todo: a step with a way to do it; info: something that won't work. */
  kind: 'todo' | 'info'
  icon: React.JSX.Element
  title: string
  text: string
  action?: { view: TaskView; label: string }
  pages?: string[]
}

function finishItems(report: WordPressImportReport, t: Translate): FinishItem[] {
  const out: FinishItem[] = []
  const pages = (need: WordPressServerNeed): string[] => report.needs[need] ?? []
  if (pages('search').length)
    out.push({
      key: 'search', kind: 'todo', icon: searchIcon,
      title: t('wordpress.searchTitle'),
      text: t('wordpress.searchText', { count: pages('search').length }),
      action: { view: 'search', label: t('wordpress.searchAction') }
    })
  if (pages('forms').length)
    out.push({
      key: 'forms', kind: 'todo', icon: envelope,
      title: t('wordpress.formsTitle'),
      text: report.forms?.length
        ? t('wordpress.formsTextNamed', {
            count: report.forms.length,
            forms: report.forms
              .slice(0, 6)
              .map((form) => t('wordpress.formOn', { name: form.name || t('wordpress.formUnnamed'), count: form.pages.length }))
              .join(', ')
          })
        : t('wordpress.formsText', { count: pages('forms').length }),
      action: { view: 'forms', label: t('wordpress.formsAction') },
      pages: pages('forms')
    })
  for (const [host, count] of Object.entries(report.externalUploads))
    out.push({
      key: `images:${host}`, kind: 'todo', icon: image,
      title: t('wordpress.imagesTitle', { host }),
      text: t('wordpress.imagesText', { count, host }),
      action: { view: 'media', label: t('wordpress.imagesAction') }
    })
  const info_ = (need: WordPressServerNeed, title: Key, text: Key): void => {
    if (pages(need).length)
      out.push({ key: need, kind: 'info', icon: info, title: t(title), text: t(text, { count: pages(need).length }), pages: pages(need) })
  }
  info_('ajax', 'wordpress.ajaxTitle', 'wordpress.ajaxText')
  info_('login', 'wordpress.loginTitle', 'wordpress.loginText')
  info_('shop', 'wordpress.shopTitle', 'wordpress.shopText')
  if (report.exportProblems > 0)
    out.push({
      key: 'problems', kind: 'info', icon: info,
      title: t('wordpress.problemsTitle'),
      text: t('wordpress.problemsText', { count: report.exportProblems })
    })
  return out
}

function Notes({ items }: { items: (string | false | null | undefined)[] }): React.JSX.Element | null {
  const shown = items.filter((item): item is string => Boolean(item))
  if (!shown.length) return null
  return (
    <ul className="wp-notes">
      {shown.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}
