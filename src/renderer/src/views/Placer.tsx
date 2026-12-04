import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Notice } from '../components/Field'
import { useT, type Key } from '../i18n'
import { errorMessage } from '../lib/api'
import type {
  ElementLocator,
  FormPosition,
  PickedElement,
  PointSession
} from '../../../shared/types'

/** What the placer says about the thing being placed. */
export interface PlacerTexts {
  title: string
  whereTitle: string
  whereHint: string
  positionLegend: string
  markLabel: string
  frameTitle: (page: string) => string
  insert: string
  /** Under the choices, e.g. where a form loads. */
  note?: string
}

interface Props<R> {
  texts: PlacerTexts
  pages: string[]
  /** The page to start on; the home page when not given. */
  page?: string
  /** What's shown in place while choosing; a dashed card with the title until it's ready. */
  markup: string | null
  cardNote: string
  /** Picking one of these suggests putting the new thing in its place. */
  replaceTags: string[]
  onInsert: (page: string, locator: ElementLocator, position: FormPosition) => Promise<R>
  onDone: (result: R) => void
  onCancel: () => void
}

const POSITIONS: { id: FormPosition; label: Key; inside?: boolean }[] = [
  { id: 'replace', label: 'forms.positionReplace' },
  { id: 'after', label: 'forms.positionAfter' },
  { id: 'before', label: 'forms.positionBefore' },
  { id: 'end', label: 'forms.positionEnd', inside: true },
  { id: 'start', label: 'forms.positionStart', inside: true }
]
const VOID = new Set(['img', 'input', 'br', 'hr', 'meta', 'link', 'source', 'wbr', 'area', 'col'])
const WIDTH = 1280

const escape = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Where something (a form, a video) goes, on the real page: click a spot, see it there,
 * insert. What's shown is only for placing; the page gets the real snippet.
 */
export default function Placer<R>({
  texts,
  pages,
  page: startPage,
  markup,
  cardNote,
  replaceTags,
  onInsert,
  onDone,
  onCancel
}: Props<R>): React.JSX.Element {
  const t = useT()
  const [page, setPage] = useState(
    startPage && pages.includes(startPage)
      ? startPage
      : pages.includes('index.html')
        ? 'index.html'
        : pages[0]
  )
  const [session, setSession] = useState<PointSession | null>(null)
  const [ready, setReady] = useState(false)
  const [picked, setPicked] = useState<PickedElement | null>(null)
  const [position, setPosition] = useState<FormPosition>('after')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [fit, setFit] = useState({ scale: 1, height: 600 })
  const stage = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const sessionRef = useRef(session)
  useEffect(() => {
    sessionRef.current = session
  })

  useEffect(() => {
    let cancelled = false
    window.api.startPointing(page).then(
      (next) => !cancelled && setSession(next),
      (e) => setError(errorMessage(e))
    )
    return () => {
      cancelled = true
    }
  }, [page])

  useLayoutEffect(() => {
    const element = stage.current
    if (!element) return
    const measure = (): void => {
      const scale = Math.min(1, (element.clientWidth - 24) / WIDTH)
      setFit({ scale, height: (element.clientHeight - 24) / scale })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // The thing (or a stand-in card) shown in place while choosing.
  useEffect(() => {
    if (!ready) return
    const post = (message: Record<string, unknown>): void =>
      frame.current?.contentWindow?.postMessage({ target: 'sitecms', ...message }, '*')
    const card =
      `<div style="margin:16px 0;padding:28px 20px;border:2px dashed #2f6fed;border-radius:10px;` +
      `background:rgba(47,111,237,.06);font:15px/1.5 system-ui,sans-serif;color:#1d3c7a;text-align:center">` +
      `<strong>${escape(texts.title)}</strong><br><small>${escape(cardNote)}</small></div>`
    post({ type: 'marks', marks: picked ? [{ n: picked.n, label: texts.markLabel }] : [] })
    post({ type: 'preview-insert', n: picked?.n ?? null, position, html: markup ?? card })
  }, [ready, picked, position, texts.title, texts.markLabel, cardNote, markup])

  const replaceRef = useRef(replaceTags)
  useEffect(() => {
    replaceRef.current = replaceTags
  })

  useEffect(() => {
    const onMessage = (event: MessageEvent): void => {
      if (event.source !== frame.current?.contentWindow) return
      const data = event.data as { source?: string; type?: string; n?: number }
      if (data?.source !== 'sitecms') return
      if (data.type === 'ready') setReady(true)
      if (data.type !== 'picked' || typeof data.n !== 'number') return
      const key = sessionRef.current?.key
      if (!key) return
      window.api.pointAt(key, data.n).then(
        (next) => {
          setError(null)
          setPicked(next)
          // A template's own <form> (or video iframe) is usually what the new one replaces.
          if (replaceRef.current.includes(next.tag)) setPosition('replace')
          else
            setPosition((p) =>
              p === 'replace' || (VOID.has(next.tag) && (p === 'start' || p === 'end'))
                ? 'after'
                : p
            )
        },
        (e) => setError(errorMessage(e))
      )
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const switchPage = (next: string): void => {
    setSession(null)
    setReady(false)
    setPicked(null)
    setPage(next)
  }

  const widen = async (): Promise<void> => {
    if (!session || picked?.parent == null) return
    const next = await window.api.pointAt(session.key, picked.parent)
    setPicked(next)
    if (replaceTags.includes(next.tag)) setPosition('replace')
  }

  const insert = async (): Promise<void> => {
    if (!picked) return
    setBusy(true)
    setError(null)
    try {
      onDone(await onInsert(page, picked.locator, position))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pointer search-setup">
      <div className="search-setup__stage-wrap">
        <div className="search-setup__toolbar">
          <select
            value={page}
            onChange={(e) => switchPage(e.target.value)}
            aria-label={t('forms.pageSelect')}
          >
            {pages.map((path) => (
              <option key={path} value={path}>
                {path}
              </option>
            ))}
          </select>
        </div>
        <div className="search-setup__stage" ref={stage}>
          {session ? (
            <iframe
              key={session.key}
              ref={frame}
              src={session.url}
              title={texts.frameTitle(page)}
              sandbox="allow-scripts"
              style={{ width: WIDTH, height: fit.height, transform: `scale(${fit.scale})` }}
            />
          ) : (
            <p className="muted">{t('common.loading')}</p>
          )}
        </div>
      </div>

      <aside className="pointer__panel">
        <header>
          <h2 className="search-setup__title">{texts.title}</h2>
          <button className="btn btn--ghost btn--small" onClick={onCancel}>
            {t('common.cancel')}
          </button>
        </header>
        <div className="pointer__prompt">
          <strong>{texts.whereTitle}</strong>
          <p className="muted small">{texts.whereHint}</p>
        </div>
        {picked && (
          <>
            <div className="pointer__pick">
              <span className="mono">{picked.locator.hint}</span>
              <div className="pointer__pick-actions">
                <button className="link" disabled={picked.parent == null} onClick={widen}>
                  {t('forms.selectParent')}
                </button>
              </div>
            </div>
            <fieldset className="radio-list">
              <legend className="field__label">{texts.positionLegend}</legend>
              {POSITIONS.map((option) => (
                <label key={option.id} className="check">
                  <input
                    type="radio"
                    name="form-position"
                    checked={position === option.id}
                    disabled={option.inside && VOID.has(picked.tag)}
                    onChange={() => setPosition(option.id)}
                  />
                  {t(option.label)}
                </label>
              ))}
            </fieldset>
          </>
        )}
        {texts.note && <p className="muted small">{texts.note}</p>}
        {error && (
          <div role="alert">
            <Notice kind="error">{error}</Notice>
          </div>
        )}
        <div className="setup-actions">
          <button className="btn btn--primary" disabled={!picked || busy} onClick={insert}>
            {busy ? t('forms.inserting') : texts.insert}
          </button>
        </div>
      </aside>
    </div>
  )
}
