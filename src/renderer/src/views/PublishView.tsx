import { useCallback, useEffect, useRef, useState } from 'react'
import { Explainer, Notice, Section } from '../components/Field'
import { Pagination } from '../components/ListControls'
import { useFilteredList } from '../lib/list'
import ScheduledSection from '../components/ScheduledSection'
import VersionsSection from '../components/VersionsSection'
import { FEATURES } from '../../../shared/features'
import { addressOfFile } from '../../../shared/blog-urls'
import { apiHostSite } from '../../../shared/hosts'
import DomainResults from '../components/DomainResults'
import { useT } from '../i18n'
import { errorMessage, formatDate, useAppEvent } from '../lib/api'
import type {
  DeployProgress,
  DeployStatus,
  DeployTarget,
  Deployment,
  DomainStatus,
  DraftState,
  ForeignDeploy,
  FormsEmbed,
  PublishCheck,
  SiteSettings,
  Workspace
} from '../../../shared/types'

interface Props {
  workspace: Workspace | null
  /** Unsaved edits: not in the site folder yet, so a publish would leave them out. */
  drafts: DraftState
  saving: boolean
  /** Saves every draft; false when saving failed. */
  onSaveAll: () => Promise<boolean>
  onOpenPage: (path: string) => void
  onOpenSettings: () => void
}

export default function PublishView({
  workspace,
  drafts,
  saving,
  onSaveAll,
  onOpenPage,
  onOpenSettings
}: Props): React.JSX.Element {
  const t = useT()
  const [status, setStatus] = useState<DeployStatus | null>(null)
  const [deployments, setDeployments] = useState<Deployment[] | null>(null)
  const deployList = useFilteredList('deployments', deployments ?? [], () => [], 10)
  const [progress, setProgress] = useState<DeployProgress | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  const [site, setSite] = useState<SiteSettings | null>(null)
  /** An API host's site (Neocities): named in the title instead of a server folder. */
  const [hostSite, setHostSite] = useState<string | null>(null)
  /** statichost.eu: the whole site goes up each time. */
  const [wholeSite, setWholeSite] = useState(false)
  useEffect(() => {
    let live = true
    const id = site?.deploy.connection
    if (!id || site?.deploy.target !== 'server') return
    window.api.listConnections().then(
      (view) => {
        const connection = view.connections.find((c) => c.id === id)
        if (live) {
          setHostSite(connection ? apiHostSite(connection.type, connection.username) || null : null)
          setWholeSite(connection?.type === 'statichost')
        }
      },
      () => null
    )
    return () => {
      live = false
    }
  }, [site?.deploy.connection, site?.deploy.target])
  // The production deployment waiting for a second click to roll back to.
  const [confirming, setConfirming] = useState<string | null>(null)
  // The live version, when it wasn't published from this folder: shown before publishing over it.
  const [foreign, setForeign] = useState<ForeignDeploy | null>(null)
  const [versionsToken, setVersionsToken] = useState(0)
  /** Set after a publish to the live site finishes: the moment the job is done. */
  const [live, setLive] = useState(false)
  /** With sync on: the other computers' changes that came in before the last publish. */
  const [brought, setBrought] = useState<PublishCheck['brought']>(null)
  /** Workers: how the custom domains went on the last publish from here. */
  const [domains, setDomains] = useState<DomainStatus[] | null>(null)

  const root = workspace?.root
  // Only the latest status ask counts (one asked mid-publish can come back last).
  const statusAsk = useRef(0)
  /** What changed since the last publish: cheap, asked again whenever files change. */
  const refreshStatus = useCallback(() => {
    if (!root) return
    const ask = ++statusAsk.current
    window.api.getSiteSettings().then(setSite)
    window.api.deployStatus().then(
      (next) => ask === statusAsk.current && setStatus(next),
      (e) => ask === statusAsk.current && setError(errorMessage(e))
    )
  }, [root])
  /** Status plus the versions Cloudflare keeps (a network call): on opening and after a publish. */
  const refresh = useCallback(async () => {
    if (!root) return
    refreshStatus()
    window.api.listDeployments().then(
      (list) => {
        setDeployments(list)
        setListError(null)
      },
      (e) => setListError(errorMessage(e))
    )
  }, [root, refreshStatus])

  useEffect(() => {
    refresh()
  }, [refresh])

  // Files changed (a save, the code editor, an editor outside the app): the workspace is
  // rescanned and comes back as a new object. A burst of changes asks once.
  const seen = useRef(workspace)
  useEffect(() => {
    if (seen.current === workspace) return
    seen.current = workspace
    const timer = setTimeout(refreshStatus, 400)
    return () => clearTimeout(timer)
  }, [workspace, refreshStatus])
  const [showAllFiles, setShowAllFiles] = useState(false)

  // CraftForms embeds that won't work once published: made for another website, or no loader.
  const [formIssues, setFormIssues] = useState<FormsEmbed[]>([])
  const [formsSite, setFormsSite] = useState('')
  useEffect(() => {
    if (!workspace) return
    let live = true
    window.api.formsProject().then(
      (project) => {
        if (!live) return
        const home = project.siteDomain || project.domain
        setFormsSite(home)
        setFormIssues(
          project.embeds.filter((e) => !e.hasLoader || (e.domain && home && e.domain !== home))
        )
      },
      () => live && setFormIssues([])
    )
    return () => {
      live = false
    }
  }, [workspace])

  // A publish started here runs in the app, not in this screen: coming back mid-way (or to one
  // the scheduler started) shows it running, and its end arrives as an event.
  const started = useRef(false)
  useEffect(() => {
    if (!root) return
    let current = true
    window.api.publishRun().then((run) => {
      if (!current || !run || started.current) return
      setRunning(true)
      setProgress(run.progress)
    })
    return () => {
      current = false
    }
  }, [root])

  useAppEvent((event) => {
    if (event.type === 'deploy') {
      setProgress(event.progress)
      if (event.progress.phase !== 'done' && event.progress.phase !== 'error') setRunning(true)
    } else if (event.type === 'deploy-end' && event.root === root && !started.current) {
      setRunning(false)
      if (event.error) setError(event.error)
      else if (event.target === 'production') setLive(true)
      setVersionsToken((n) => n + 1)
      refresh()
    }
  })

  const deploy = async (target: DeployTarget, force = false, saveFirst = false): Promise<void> => {
    started.current = true
    setRunning(true)
    setError(null)
    setForeign(null)
    setLive(false)
    setBrought(null)
    try {
      if (saveFirst && !(await onSaveAll())) return
      if (target === 'production' && !force) {
        setProgress({ phase: 'scan', message: t('publish.checkingLive') })
        const check = await window.api.checkBeforePublish()
        setProgress(null)
        setBrought(check.brought)
        if (check.foreign) {
          setForeign(check.foreign)
          return
        }
      }
      setDomains(null)
      const result = await window.api.deploy(target, force)
      setDomains(result.domains?.length ? result.domains : null)
      if (target === 'production') setLive(true)
      setVersionsToken((n) => n + 1)
      await refresh()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      started.current = false
      setRunning(false)
    }
  }

  const rollback = async (deployment: Deployment): Promise<void> => {
    setError(null)
    setConfirming(null)
    try {
      await window.api.rollback(deployment.id)
      setProgress({
        phase: 'done',
        message: t('publish.rolledBack', { id: deployment.id.slice(0, 8) })
      })
      await refresh()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  if (!workspace) {
    return (
      <div className="empty">
        <h2>{t('publish.emptyTitle')}</h2>
        <p>{t('common.noProject')}</p>
      </div>
    )
  }

  const current = deployments?.find((d) => d.environment === 'production')
  const onServer = site?.deploy.target === 'server'
  const isWorker = site?.deploy.target === 'workers'
  const title = !site
    ? t('publish.titleCloudflare')
    : onServer
      ? hostSite
        ? t('publish.titleHost', { site: hostSite })
        : t('publish.titleServer', { dir: site.deploy.remoteDir || '/' })
      : isWorker
        ? site.deploy.workerName
          ? t('publish.titleWorker', { name: site.deploy.workerName })
          : t('publish.titleAnyWorker')
        : site.deploy.projectName
          ? t('publish.titlePages', { name: site.deploy.projectName })
          : t('publish.titleAnyPages')

  // Pages first: what visitors will see change. Other files (images, styles) are listed below them.
  const otherChanges = status
    ? status.changes.filter((change) => !/\.html?$/i.test(change.path))
    : []
  const otherFiles = otherChanges.length
  const summary = status
    ? [
        status.changedPages.length
          ? t('publish.pagesChange', { count: status.changedPages.length })
          : otherFiles > 0
            ? t('publish.filesOnly', { count: otherFiles })
            : status.optimizeChanged
              ? t('publish.speedOnly')
              : t('publish.upToDate'),
        status.changedPages.length > 0 && otherFiles > 0
          ? t('publish.plusFiles', { count: otherFiles })
          : null,
        status.lastDeploy
          ? t('publish.lastPublished', { date: formatDate(status.lastDeploy.at) })
          : null
      ]
        .filter(Boolean)
        .join(' · ')
    : t('publish.checking')
  const pageTitle = (file: string): string =>
    workspace.pages.find((page) => page.path === file)?.title || addressOfFile(file)
  const SHOWN = 8

  const unsaved = drafts.pages.length
  const busy = running || saving

  const environment = (name: string): string =>
    name === 'production'
      ? t('publish.envProduction')
      : name === 'preview'
        ? t('publish.envPreview')
        : name

  return (
    <div className="publish">
      <Section
        lead
        title={title}
        description={summary}
        actions={
          <>
            {site?.deploy.target === 'pages' && (
              <button
                className="btn"
                disabled={busy}
                onClick={() => deploy('preview', false, unsaved > 0)}
              >
                {t('publish.deployPreview')}
              </button>
            )}
            {unsaved > 0 && (
              <button className="btn" disabled={busy} onClick={() => deploy('production')}>
                {t('publish.publishSavedOnly')}
              </button>
            )}
            <button
              className="btn btn--primary"
              disabled={busy}
              onClick={() => deploy('production', false, unsaved > 0)}
            >
              {t(unsaved > 0 ? 'publish.saveAndPublish' : 'publish.publishProduction')}
            </button>
          </>
        }
      >
        {formIssues.length > 0 && (
          <Notice kind="warning">
            <strong>{t('publish.formIssuesTitle', { count: formIssues.length })}</strong>
            <ul className="publish__unsaved-pages">
              {formIssues.map((issue, index) => (
                <li key={`${issue.path}:${index}`}>
                  <button
                    className="link"
                    title={issue.path}
                    onClick={() => onOpenPage(issue.path)}
                  >
                    {issue.path}
                  </button>
                  {' · '}
                  {!issue.hasLoader
                    ? t('forms.noLoader')
                    : t('forms.wrongDomain', { domain: issue.domain ?? '', site: formsSite })}
                </li>
              ))}
            </ul>
          </Notice>
        )}
        {unsaved > 0 && (
          <div className="publish__unsaved">
            <Notice kind="warning">
              <strong>{t('publish.unsavedTitle', { count: unsaved })}</strong>
              <p>{t('publish.unsavedBody')}</p>
              <ul className="publish__unsaved-pages">
                {drafts.pages.map((page) => (
                  <li key={page.path}>
                    <button
                      className="link"
                      title={page.path}
                      onClick={() => onOpenPage(page.path)}
                    >
                      {pageTitle(page.path)}
                    </button>
                  </li>
                ))}
              </ul>
            </Notice>
          </div>
        )}
        {status && status.changedPages.length > 0 && (
          <ul className="publish__pages" aria-label={t('publish.pagesChangeLabel')}>
            {status.changedPages.slice(0, SHOWN).map((file) => (
              <li key={file}>
                {workspace.pages.some((page) => page.path === file) ? (
                  <button className="link" title={file} onClick={() => onOpenPage(file)}>
                    {pageTitle(file)}
                  </button>
                ) : (
                  <span className="muted" title={file}>
                    {t('publish.pageRemoved', { page: addressOfFile(file) })}
                  </span>
                )}
              </li>
            ))}
            {status.changedPages.length > SHOWN && (
              <li className="muted">
                {t('publish.morePages', { count: status.changedPages.length - SHOWN })}
              </li>
            )}
          </ul>
        )}
        {otherFiles > 0 && (
          <>
            <h3 className="publish__files-title">
              {t('publish.otherFilesTitle', { count: otherFiles })}
            </h3>
            <ul
              className="publish__files"
              aria-label={t('publish.otherFilesTitle', { count: otherFiles })}
            >
              {(showAllFiles ? otherChanges : otherChanges.slice(0, SHOWN)).map((change) => (
                <li key={change.path}>
                  <span className="mono">{change.path}</span>
                  {change.change !== 'changed' && (
                    <span className="muted">
                      {' '}
                      {t(change.change === 'added' ? 'publish.fileAdded' : 'publish.fileRemoved')}
                    </span>
                  )}
                </li>
              ))}
              {otherFiles > SHOWN && (
                <li>
                  <button className="link" onClick={() => setShowAllFiles((all) => !all)}>
                    {showAllFiles
                      ? t('publish.fewerFiles')
                      : t('publish.morePages', { count: otherFiles - SHOWN })}
                  </button>
                </li>
              )}
            </ul>
          </>
        )}
        {status?.optimizeChanged && (
          <p className="publish__note muted">{t('publish.speedChanged')}</p>
        )}
        {site && !site.baseUrl && (
          <p className="publish__note muted">
            {t.rich('publish.noWebAddress', {
              settings: (
                <button className="link" onClick={onOpenSettings}>
                  {t('publish.openProjectSettings')}
                </button>
              )
            })}
          </p>
        )}
        <Explainer>
          {t(
            onServer
              ? wholeSite
                ? 'publish.hintWholeSite'
                : 'publish.hintServer'
              : isWorker
                ? 'publish.hintWorker'
                : 'publish.hintPages'
          )}
        </Explainer>
        <div className="progress" role="status" aria-live="polite">
          {progress && (
            <>
              <span>{progress.message}</span>
              {progress.total ? (
                <progress
                  value={progress.done ?? 0}
                  max={progress.total}
                  aria-label={t('publish.progressLabel')}
                />
              ) : (
                running && <progress aria-label={t('publish.progressLabel')} />
              )}
            </>
          )}
          {!live && progress?.phase === 'done' && status?.lastDeploy?.url && (
            <span>
              {t.rich('publish.deployedTo', {
                url: (
                  <button
                    className="link"
                    onClick={() => window.api.openExternal(status.lastDeploy!.url)}
                  >
                    {status.lastDeploy.url}
                  </button>
                )
              })}
            </span>
          )}
        </div>
        {domains && <DomainResults domains={domains} onChange={setDomains} />}
        {live && !running && (
          <div className="publish__live" role="status">
            <Notice kind="success">
              <strong>{t('publish.liveTitle')}</strong>
              <p>{t('publish.liveBody')}</p>
              {brought && (
                <p>
                  {t('publish.brought', {
                    count: brought.files,
                    device: brought.from || t('publish.anotherComputer')
                  })}
                  {brought.merged.length > 0 &&
                    ` ${t('publish.broughtMerged', { files: brought.merged.join(', ') })}`}
                </p>
              )}
              {(site?.baseUrl || status?.lastDeploy?.url) && (
                <button
                  className="btn btn--small"
                  onClick={() => window.api.openExternal(site?.baseUrl || status!.lastDeploy!.url)}
                >
                  {t('publish.viewSite')}
                </button>
              )}
            </Notice>
          </div>
        )}
        {foreign && (
          <div role="alert">
            <Notice kind="warning">
              {foreign.createdOn ? (
                <>
                  <strong>{t('publish.foreignTitle')}</strong>
                  <p>
                    {t(onServer ? 'publish.foreignBodyServer' : 'publish.foreignBody', {
                      date: formatDate(foreign.createdOn),
                      by:
                        (foreign.author ? t('publish.foreignBy', { author: foreign.author }) : '') +
                        (foreign.source ? t('publish.foreignVia', { source: foreign.source }) : '')
                    })}
                  </p>
                </>
              ) : (
                <>
                  <strong>{t('publish.occupiedTitle')}</strong>
                  <p>{t('publish.occupiedBody', { dir: site?.deploy.remoteDir || '/' })}</p>
                </>
              )}
              <div className="panel__actions">
                <button className="btn" onClick={() => setForeign(null)}>
                  {t('common.cancel')}
                </button>
                {/* Overwrites changes made elsewhere: the one red action on this screen. */}
                <button className="btn btn--danger" onClick={() => deploy('production', true)}>
                  {t('publish.foreignPublish')}
                </button>
              </div>
            </Notice>
          </div>
        )}
        {error && (
          <div role="alert">
            <Notice kind="error">
              {error}{' '}
              {/Settings/.test(error) && (
                <button className="link" onClick={onOpenSettings}>
                  {t('publish.openSettings')}
                </button>
              )}
            </Notice>
          </div>
        )}
      </Section>

      {FEATURES.scheduling && <ScheduledSection workspace={workspace} />}

      <VersionsSection refreshToken={versionsToken} liveId={status?.lastDeploy?.id ?? null} />

      {!onServer && (
        <Section
          title={t('publish.deployments')}
          description={t('publish.deploymentsDescription')}
          actions={
            <button
              className="btn btn--ghost"
              onClick={() => {
                setVersionsToken((n) => n + 1)
                refresh()
              }}
            >
              {t('common.refresh')}
            </button>
          }
        >
          {listError ? (
            <p className="muted">{listError}</p>
          ) : !deployments ? (
            <p className="muted">{t('common.loading')}</p>
          ) : deployments.length === 0 ? (
            <p className="muted">{t('publish.noDeployments')}</p>
          ) : (
            <>
              <table className="list deployments">
                <thead>
                  <tr>
                    <th scope="col">{t('publish.colWhen')}</th>
                    <th scope="col">{t('publish.colEnvironment')}</th>
                    {/* Workers have no branches: the column would only say "main". */}
                    {!isWorker && (
                      <th scope="col">
                        {t(onServer ? 'publish.colComputer' : 'publish.colBranch')}
                      </th>
                    )}
                    <th scope="col">{t('publish.colStatus')}</th>
                    <th scope="col">
                      <span className="visually-hidden">{t('publish.colActions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {deployList.rows.map((deployment) => (
                    <tr key={deployment.id}>
                      <td>
                        <button
                          className="link"
                          title={t('publish.openDeployment')}
                          onClick={() => window.api.openExternal(deployment.url)}
                        >
                          {formatDate(deployment.createdOn)}
                        </button>
                      </td>
                      <td>
                        {environment(deployment.environment)}
                        {deployment === current && (
                          <span className="badge">{t('publish.live')}</span>
                        )}
                      </td>
                      {!isWorker && <td className="mono muted">{deployment.branch}</td>}
                      <td className="muted">{deployment.status}</td>
                      <td className="num">
                        {deployment.environment === 'production' &&
                          deployment !== current &&
                          (confirming === deployment.id ? (
                            <span className="deployments__confirm">
                              <span className="small">{t('publish.rollBackConfirm')}</span>
                              <button
                                className="btn btn--small"
                                autoFocus
                                onClick={() => setConfirming(null)}
                              >
                                {t('common.cancel')}
                              </button>
                              <button
                                className="btn btn--small btn--primary"
                                onClick={() => rollback(deployment)}
                              >
                                {t('publish.rollBackYes')}
                              </button>
                            </span>
                          ) : (
                            <button
                              className="btn btn--small"
                              onClick={() => setConfirming(deployment.id)}
                            >
                              {t('publish.rollBack')}
                            </button>
                          ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                page={deployList.page}
                pages={deployList.pages}
                total={deployList.matched}
                onPage={deployList.setPage}
                pageSize={deployList.pageSize}
              />
            </>
          )}
        </Section>
      )}
    </div>
  )
}
