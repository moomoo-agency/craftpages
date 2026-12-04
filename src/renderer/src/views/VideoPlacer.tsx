import { useMemo, useState } from 'react'
import Modal from '../components/Modal'
import { Explainer, Field, Notice } from '../components/Field'
import { useT } from '../i18n'
import { errorMessage } from '../lib/api'
import Placer from './Placer'
import { VIDEO_NAMES, VIDEO_RATIOS, type VideoInfo, type VideoRatio } from '../../../shared/video'

export interface VideoChoice {
  info: VideoInfo
  caption: string
}

/** Step one of Add video: the link (looked up, poster saved), its shape and a caption. */
export function VideoLinkModal({
  onNext,
  onClose,
  where,
  nextLabel
}: {
  onNext: (choice: VideoChoice) => void | Promise<void>
  onClose: () => void
  /** Opened from a right-click: where it goes, chosen here (no picking step after). */
  where?: React.ReactNode
  nextLabel?: string
}): React.JSX.Element {
  const t = useT()
  const [url, setUrl] = useState('')
  const [ratio, setRatio] = useState<VideoRatio | ''>('')
  const [caption, setCaption] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const next = async (): Promise<void> => {
    if (!url.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const info = await window.api.fetchVideo(url.trim(), ratio || undefined)
      await onNext({ info, caption })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal label={t('pages.videoAddTitle')} className="modal--narrow modal--auto" onClose={onClose}>
      <form
        className="modal__form"
        onSubmit={(e) => {
          e.preventDefault()
          void next()
        }}
      >
        <header className="modal__head">
          <h2>{t('pages.videoAddTitle')}</h2>
        </header>
        <div className="modal__body">
          <Explainer>{t('pages.videoAddIntro')}</Explainer>
          <Field label={t('pages.videoLink')}>
            <input
              type="url"
              autoFocus
              placeholder="https://www.youtube.com/watch?v=…"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </Field>
          <Field label={t('pages.videoShape')} hint={t('pages.videoShapeHint')}>
            <select value={ratio} onChange={(e) => setRatio(e.target.value as VideoRatio | '')}>
              <option value="">{t('pages.videoShapeAuto')}</option>
              {VIDEO_RATIOS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('pages.videoCaption')}>
            <input type="text" value={caption} onChange={(e) => setCaption(e.target.value)} />
          </Field>
          {where}
          {error && <Notice kind="error">{error}</Notice>}
        </div>
        <footer className="modal__foot">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={busy || !url.trim()}>
            {busy ? t('pages.videoLooking') : (nextLabel ?? t('pages.videoNext'))}
          </button>
        </footer>
      </form>
    </Modal>
  )
}

const escape = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The player as it will look, with inline styles: the page's own CSS can't reach it yet. */
function previewMarkup({ info, caption }: VideoChoice): string {
  const poster = info.poster ? `url('/${escape(info.poster)}') center/cover no-repeat` : ''
  const title = info.title.trim()
  return (
    `<figure style="margin:16px 0">` +
    `<div style="position:relative;aspect-ratio:${info.ratio.replace(':', '/')};background:#0f0f0f ${poster};color:#fff">` +
    (title
      ? `<div style="position:absolute;left:0;right:0;top:0;padding:12px 16px 28px;font:600 15px/1.35 system-ui,sans-serif;background:linear-gradient(rgba(0,0,0,.6),transparent);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escape(title)}</div>`
      : '') +
    `<div style="position:absolute;left:50%;top:50%;width:68px;height:48px;margin:-24px 0 0 -34px;border-radius:14px;background:rgba(15,15,15,.82)"></div>` +
    `</div>` +
    (caption.trim()
      ? `<figcaption style="margin-top:.5em">${escape(caption.trim())}</figcaption>`
      : '') +
    `</figure>`
  )
}

/** Step two: where the video goes, on the real page. */
export default function VideoPlacer({
  choice,
  page,
  pages,
  onDone,
  onCancel
}: {
  choice: VideoChoice
  page: string
  pages: string[]
  onDone: (result: { path: string; historyId: string }) => void
  onCancel: () => void
}): React.JSX.Element {
  const t = useT()
  const name = VIDEO_NAMES[choice.info.provider]
  const title = choice.info.title || name
  const texts = useMemo(
    () => ({
      title: t('pages.videoPlaceTitle', { title }),
      whereTitle: t('pages.videoWhereTitle'),
      whereHint: t('pages.videoWhereHint'),
      positionLegend: t('pages.videoPositionLegend'),
      markLabel: t('pages.videoMarkLabel'),
      frameTitle: (path: string) => t('pages.videoPlaceFrame', { page: path }),
      insert: t('pages.videoInsert'),
      note: t('pages.videoNote', { site: name })
    }),
    [t, title, name]
  )
  return (
    <Placer
      texts={texts}
      pages={pages}
      page={page}
      markup={previewMarkup(choice)}
      cardNote={name}
      replaceTags={['iframe', 'video']}
      onInsert={(path, locator, position) =>
        window.api.insertVideo(path, locator, position, choice.info, choice.caption)
      }
      onDone={onDone}
      onCancel={onCancel}
    />
  )
}
