import { useEffect, useState } from 'react'
import { Field, Notice } from './Field'
import { useT } from '../i18n'
import { errorMessage } from '../lib/api'
import { VIDEO_RATIOS, type PageVideo, type VideoRatio } from '../../../shared/video'

interface Props {
  path: string
  /** Changes when the page was written; the list is read again. */
  reloadToken: number
  /** Unsaved edits on the page: changing a video would have to wait. */
  locked: boolean
  closeButton: React.ReactNode
  /** A video was changed or removed: the page reloads. */
  onChanged: (text: string) => Promise<void>
}

/** One video's form: link, title on the poster, shape; save or remove. */
function VideoItem({
  video,
  path,
  locked,
  onChanged
}: {
  video: PageVideo
  path: string
  locked: boolean
  onChanged: (text: string) => Promise<void>
}): React.JSX.Element {
  const t = useT()
  const [url, setUrl] = useState(video.url)
  const [title, setTitle] = useState(video.title)
  const [ratio, setRatio] = useState<VideoRatio>(video.ratio)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const changed = url !== video.url || title !== video.title || ratio !== video.ratio

  const act = async (work: () => Promise<unknown>, text: string): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await work()
      await onChanged(text)
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <fieldset className="video-item" disabled={busy || locked}>
      <legend>{video.title || t('pages.videoUntitled', { n: video.index + 1 })}</legend>
      {!video.filled && <p className="field__hint">{t('pages.videoNoPoster')}</p>}
      <Field label={t('pages.videoLink')}>
        <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} />
      </Field>
      <Field label={t('post.videoPosterTitle')} hint={t('post.videoPosterTitleHelp')}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label={t('pages.videoShape')}>
        <select value={ratio} onChange={(e) => setRatio(e.target.value as VideoRatio)}>
          {VIDEO_RATIOS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </Field>
      {error && <Notice kind="error">{error}</Notice>}
      {confirming ? (
        <div className="video-item__actions" role="group" aria-label={t('pages.videoRemoveAsk')}>
          <span>{t('pages.videoRemoveAsk')}</span>
          <button
            type="button"
            className="btn btn--small btn--danger"
            onClick={() =>
              act(() => window.api.removePageVideo(path, video.index), t('pages.videoRemoved'))
            }
          >
            {t('pages.videoRemove')}
          </button>
          <button type="button" className="btn btn--small" onClick={() => setConfirming(false)}>
            {t('common.cancel')}
          </button>
        </div>
      ) : (
        <div className="video-item__actions">
          <button
            type="button"
            className="btn btn--small btn--primary"
            disabled={!changed && video.filled}
            onClick={() =>
              act(
                () =>
                  window.api.updatePageVideo(path, video.index, {
                    url,
                    title,
                    ratio,
                    caption: null
                  }),
                t('pages.videoSaved')
              )
            }
          >
            {busy
              ? t('pages.videoSaving')
              : t(video.filled ? 'common.save' : 'pages.videoComplete')}
          </button>
          <button
            type="button"
            className="btn btn--small btn--danger-outline"
            onClick={() => setConfirming(true)}
          >
            {t('pages.videoRemove')}
          </button>
        </div>
      )}
    </fieldset>
  )
}

/** The page editor's Video panel: every player on the page, to change or remove. */
export default function VideoPanel({
  path,
  reloadToken,
  locked,
  closeButton,
  onChanged
}: Props): React.JSX.Element {
  const t = useT()
  const [videos, setVideos] = useState<PageVideo[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    window.api.pageVideos(path).then(
      (list) => live && setVideos(list),
      (e) => live && setError(errorMessage(e))
    )
    return () => {
      live = false
    }
  }, [path, reloadToken])

  return (
    <aside className="side-panel" aria-labelledby="side-panel-video">
      <header>
        <h3 id="side-panel-video">{t('pages.videoPanel')}</h3>
        {closeButton}
      </header>
      {locked && <Notice kind="info">{t('pages.videoAddDrafts')}</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      {videos?.length === 0 && <p className="muted">{t('pages.videoNone')}</p>}
      {videos?.map((video) => (
        <VideoItem
          // Keyed by what the file says, so a form never keeps values from before a change.
          key={`${video.index}|${video.url}|${video.title}|${video.ratio}|${video.filled}`}
          video={video}
          path={path}
          locked={locked}
          onChanged={onChanged}
        />
      ))}
      <p className="field__hint">{t('pages.videoCaptionHint')}</p>
    </aside>
  )
}
