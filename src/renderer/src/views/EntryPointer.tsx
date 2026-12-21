import { useEffect, useRef, useState } from 'react'
import { Explainer, Notice } from '../components/Field'
import { errorMessage } from '../lib/api'
import { useT } from '../i18n'
import { FIELD_TYPE_LABELS } from '../lib/collections'
import type {
  CollectionField,
  ElementLocator,
  PickedElement,
  PointSession
} from '../../../shared/types'

interface Props {
  /** The page entry pages are made from. */
  page: string
  fields: CollectionField[]
  bindings: Record<string, ElementLocator>
  onSave: (bindings: Record<string, ElementLocator>) => Promise<void>
  onCancel: () => void
}

/**
 * Points at where each field of a collection goes on the page its entry pages are made
 * from: the same pointing mode as the blog's layouts, one step per field.
 */
export default function EntryPointer({
  page,
  fields,
  bindings,
  onSave,
  onCancel
}: Props): React.JSX.Element {
  const t = useT()
  const frame = useRef<HTMLIFrameElement>(null)
  const [session, setSession] = useState<PointSession | null>(null)
  const [picks, setPicks] = useState<Record<string, PickedElement>>({})
  const [index, setIndex] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const field = fields[index]

  useEffect(() => {
    let cancelled = false
    const start = async (): Promise<void> => {
      const next = await window.api.startPointing(page)
      const keys = fields.map((f) => f.key).filter((key) => bindings[key])
      const numbers = await window.api.resolveLocators(
        next.key,
        keys.map((key) => bindings[key])
      )
      const restored: Record<string, PickedElement> = {}
      for (let i = 0; i < keys.length; i++) {
        if (numbers[i] !== null) restored[keys[i]] = await window.api.pointAt(next.key, numbers[i]!)
      }
      if (cancelled) return
      setPicks(restored)
      setSession(next)
    }
    start().catch((e) => setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [page]) // eslint-disable-line react-hooks/exhaustive-deps

  const post = (message: Record<string, unknown>): void =>
    frame.current?.contentWindow?.postMessage({ target: 'sitecms', ...message }, '*')

  const sync = (): void => {
    post({
      type: 'marks',
      marks: fields
        .filter((f) => picks[f.key])
        .map((f) => ({ n: picks[f.key].n, label: f.label, tone: 'done' }))
    })
    post({ type: 'scope', n: null, links: false })
  }
  const syncRef = useRef(sync)
  useEffect(() => {
    syncRef.current = sync
    sync()
  })

  const fieldRef = useRef(field)
  useEffect(() => {
    fieldRef.current = field
  })

  const choose = async (n: number): Promise<void> => {
    if (!session) return
    const current = fieldRef.current
    try {
      const picked = await window.api.pointAt(session.key, n)
      if (current.type === 'image' && !picked.hasImage) {
        setError(t('collections.pointNoImage'))
        return
      }
      setError(null)
      setPicks((all) => ({ ...all, [current.key]: picked }))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  useEffect(() => {
    const onMessage = (event: MessageEvent): void => {
      if (event.source !== frame.current?.contentWindow) return
      const data = event.data as { source?: string; type?: string; n?: number }
      if (data?.source !== 'sitecms') return
      if (data.type === 'ready') syncRef.current()
      if (data.type === 'picked' && typeof data.n === 'number') choose(data.n)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  })

  const widen = async (): Promise<void> => {
    const current = picks[field.key]
    if (!session || current?.parent == null) return
    const parent = await window.api.pointAt(session.key, current.parent)
    setPicks((all) => ({ ...all, [field.key]: parent }))
  }

  const save = async (): Promise<void> => {
    setSaving(true)
    try {
      await onSave(
        Object.fromEntries(Object.entries(picks).map(([key, pick]) => [key, pick.locator]))
      )
    } catch (e) {
      setError(errorMessage(e))
      setSaving(false)
    }
  }

  const pick = picks[field.key]
  const last = index >= fields.length - 1
  const title = t('collections.pointTitle')

  return (
    <div className="pointer">
      <div className="pointer__stage">
        {session ? (
          <iframe
            ref={frame}
            src={session.url}
            title={t('blog.layoutFrame', { page })}
            sandbox="allow-scripts"
          />
        ) : (
          <p className="muted" role="status">
            {t('blog.opening', { page })}
          </p>
        )}
      </div>

      <aside className="pointer__panel" aria-label={title}>
        <header>
          <span className="pointer__kind">
            <span className="small">{title}</span>
            <span className="mono small">{page}</span>
          </span>
          <button className="btn btn--small btn--ghost" onClick={onCancel}>
            {t('common.cancel')}
          </button>
        </header>

        <ol className="pointer__steps" aria-label={t('blog.pointSteps')}>
          {fields.map((f, i) => (
            <li
              key={f.key}
              className={`${i === index ? 'is-current' : ''} ${picks[f.key] ? 'is-done' : ''}`}
            >
              <button
                className="link"
                aria-current={i === index ? 'step' : undefined}
                onClick={() => setIndex(i)}
              >
                {f.label}
                {picks[f.key] && <span className="visually-hidden"> ({t('blog.stepDone')})</span>}
              </button>
              <span className="muted small"> · {t(FIELD_TYPE_LABELS[f.type])}</span>
            </li>
          ))}
        </ol>

        <div aria-live="polite">
          <div className="pointer__prompt">
            <strong>{t('collections.pointPrompt', { field: field.label })}</strong>
          </div>
          <Explainer fixed>
            {t(
              field.type === 'image'
                ? 'collections.pointHelpImage'
                : field.type === 'link'
                  ? 'collections.pointHelpLink'
                  : field.type === 'longtext'
                    ? 'collections.pointHelpLongtext'
                    : 'collections.pointHelpText'
            )}
          </Explainer>
        </div>

        {pick && (
          <div className="pointer__pick">
            <span className="mono small">{pick.locator.hint}</span>
            <span className="pointer__pick-actions">
              <button
                className="btn btn--small"
                disabled={pick.parent == null}
                onClick={widen}
                title={t('blog.widerHint')}
              >
                {t('blog.wider')}
              </button>
              <button
                className="btn btn--small btn--danger-outline"
                onClick={() =>
                  setPicks((all) => {
                    const next = { ...all }
                    delete next[field.key]
                    return next
                  })
                }
                aria-label={t('blog.removePick', { part: pick.locator.hint })}
              >
                {t('common.remove')}
              </button>
            </span>
          </div>
        )}
        {error && (
          <div role="alert">
            <Notice kind="error">{error}</Notice>
          </div>
        )}

        <footer className="pointer__nav">
          <p className="muted small">{t('collections.pointSkipHint')}</p>
          <div className="pointer__nav-buttons">
            <button className="btn" disabled={index === 0} onClick={() => setIndex(index - 1)}>
              {t('common.back')}
            </button>
            {!last && (
              <button
                className={`btn${pick ? ' btn--primary' : ''}`}
                onClick={() => setIndex(index + 1)}
              >
                {pick ? t('common.next') : t('blog.skip')}
              </button>
            )}
            <button
              className={`btn${last ? ' btn--primary' : ''}`}
              disabled={!Object.keys(picks).length || saving}
              onClick={save}
            >
              {saving ? t('common.saving') : t('collections.pointSave')}
            </button>
          </div>
        </footer>
      </aside>
    </div>
  )
}
