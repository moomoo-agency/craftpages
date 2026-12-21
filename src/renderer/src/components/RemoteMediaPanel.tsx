import { useEffect, useState } from 'react'
import { Icon, cloudDownload } from '@wordpress/icons'
import { Notice } from './Field'
import { useT } from '../i18n'
import { errorMessage, useAppEvent } from '../lib/api'
import type { RemoteMediaHost, RemoteMediaProgress, Workspace } from '../../../shared/types'

/**
 * Media → images the site still loads from another site (a WordPress import whose uploads
 * stayed on the old domain). One card per host: download in batches, see the progress, stop
 * and resume; the pages point at the local copies when a run ends.
 */
export default function RemoteMediaPanel({
  workspace,
  onChanged
}: {
  workspace: Workspace
  /** Called when files were saved and links rewritten (the image list changes). */
  onChanged: () => void
}): React.JSX.Element | null {
  const t = useT()
  const [hosts, setHosts] = useState<RemoteMediaHost[] | null>(null)
  const [live, setLive] = useState<Record<string, RemoteMediaProgress>>({})
  const [error, setError] = useState<string | null>(null)
  // Sites finished in this visit: they drop off the list, but the result stays in view.
  const [finished, setFinished] = useState<RemoteMediaHost[]>([])

  const load = (): Promise<void> => window.api.remoteMedia().then(setHosts, (e) => setError(errorMessage(e)))

  useEffect(() => {
    load()
  }, [workspace.root])

  useAppEvent((event) => {
    if (event.type !== 'remote-media' || event.root !== workspace.root) return
    const p = event.progress
    setLive((current) => ({ ...current, [p.host]: p }))
    if (p.stage === 'finished' && p.failed === 0) {
      setFinished((list) => [
        ...list.filter((h) => h.host !== p.host),
        { host: p.host, files: p.total, references: 0, downloaded: p.total, failed: [], running: false }
      ])
    }
    if (p.stage === 'finished' || p.stage === 'stopped' || p.stage === 'error') {
      load()
      if (p.changedFiles) onChanged()
    }
  })

  const shown = hosts ? [...hosts, ...finished.filter((f) => !hosts.some((h) => h.host === f.host))] : []
  if (shown.length === 0) return null
  const anyRunning = shown.some((h) => h.running) || Object.values(live).some((p) => p.stage === 'download' || p.stage === 'rewrite')

  return (
    <section className="remote-media">
      <header className="remote-media__head">
        <span className="wp-card__icon" aria-hidden="true">
          <Icon icon={cloudDownload} size={20} />
        </span>
        <div>
          <strong>{t('media.remoteHeading')}</strong>
          <p className="muted small">{t('media.remoteIntro')}</p>
        </div>
      </header>
      {error && (
        <div role="alert">
          <Notice kind="error">{error}</Notice>
        </div>
      )}
      {shown.map((host) => {
        const p = live[host.host]
        const running = host.running || p?.stage === 'download' || p?.stage === 'rewrite'
        const total = p?.total || host.files
        // The last event and the last list read can arrive in either order: the larger count wins.
        const saved = Math.max(host.downloaded, p && p.total === host.files ? p.done : 0)
        const done = running && p ? p.done : saved
        const failed = running && p ? p.failed : host.failed.length
        const left = host.files - saved
        const percent = total ? Math.round((done / total) * 100) : 0
        return (
          <article key={host.host} className="remote-media__row">
            <div className="remote-media__body">
              <strong className="mono">{host.host}</strong>
              <span className="muted small">
                {t('media.remoteFiles', { count: host.files, n: host.files.toLocaleString() })}
                {host.references > 0 && <> · {t('media.remoteUses', { count: host.references, n: host.references.toLocaleString() })}</>}
              </span>
              {(running || saved > 0) && (
                <div className="remote-media__progress" role="status">
                  <progress max={total} value={done} aria-label={t('media.remoteProgressLabel', { host: host.host })} />
                  <span className="small">
                    {p?.stage === 'rewrite'
                      ? t('media.remoteRewriting')
                      : t('media.remoteProgress', { done: done.toLocaleString(), total: total.toLocaleString(), percent })}
                    {failed > 0 && <> · {t('media.remoteFailed', { count: failed })}</>}
                  </span>
                </div>
              )}
              {p?.stage === 'finished' && !running && (
                <span className="small remote-media__done">
                  {t('media.remoteFinished', { count: p.changedFiles ?? 0 })}
                  {(p.skippedDrafts ?? 0) > 0 && <> {t('media.remoteDrafts', { count: p.skippedDrafts ?? 0 })}</>}
                </span>
              )}
              {p?.stage === 'stopped' && !running && <span className="small muted">{t('media.remoteStopped')}</span>}
              {p?.stage === 'error' && <span className="small error-text">{p.error}</span>}
              {!running && host.failed.length > 0 && (
                <details className="wp-details">
                  <summary>{t('media.remoteFailedList', { count: host.failed.length })}</summary>
                  <ul className="mono small">
                    {host.failed.slice(0, 50).map((f) => (
                      <li key={f.url}>
                        {f.url} <span className="muted">({f.error})</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
            <div className="remote-media__actions">
              {running ? (
                <button className="btn" onClick={() => window.api.stopRemoteMedia()}>
                  {t('media.remoteStop')}
                </button>
              ) : (
                (left > 0 || host.failed.length > 0) && (
                  <button
                    className={host.files >= 10 ? 'btn btn--primary' : 'btn'}
                    disabled={anyRunning}
                    onClick={() => {
                      setError(null)
                      setLive((c) => ({ ...c, [host.host]: { host: host.host, total: host.files, done: host.downloaded, failed: 0, stage: 'download' } }))
                      window.api.downloadRemoteMedia(host.host).catch((e) => setError(errorMessage(e)))
                    }}
                  >
                    {saved > 0 && left > host.failed.length
                      ? t('media.remoteResume')
                      : left <= host.failed.length
                        ? t('media.remoteRetry')
                        : t('media.remoteDownload')}
                  </button>
                )
              )}
            </div>
          </article>
        )
      })}
    </section>
  )
}
