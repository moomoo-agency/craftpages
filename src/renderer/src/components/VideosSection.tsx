import { useEffect, useState } from 'react'
import { Explainer, Notice, Section } from './Field'
import { changeNote, useNotes } from '../lib/notes'
import { useT } from '../i18n'
import type { VideoSiteState } from '../../../shared/video'

interface Props {
  /** The site's cookie banner is on. */
  consentOn: boolean
  /** Pages were written: the consent list is read again. */
  onChanged: () => Promise<void>
}

/**
 * Videos on the Tracking & consent screen: the light players, YouTube/Vimeo iframes that
 * still load the full player (with "Switch to light player"), and whether a click asks
 * first when the site has no banner. Hidden on sites without videos.
 */
export default function VideosSection({ consentOn, onChanged }: Props): React.JSX.Element | null {
  const t = useT()
  const [state, setState] = useState<VideoSiteState | null>(null)

  const reload = async (): Promise<void> => setState(await window.api.videoState())
  const { busy, run, show } = useNotes(async () => {
    await reload()
    await onChanged()
  })

  useEffect(() => {
    let live = true
    window.api.videoState().then(
      (next) => live && setState(next),
      () => null
    )
    return () => {
      live = false
    }
  }, [])

  if (!state || (!state.players && !state.iframes.length)) return null

  const iframePages = [...new Set(state.iframes.map((item) => item.path))]

  return (
    <Section
      title={t('consent.videosTitle')}
      state={state.iframes.length ? 'improve' : 'done'}
      description={
        state.players
          ? t('consent.videosPlayers', { count: state.players })
          : t('consent.videosNone')
      }
    >
      <div className="videos-section">
        {state.iframes.length > 0 && (
          <Notice kind="warning">
            <p>
              {t('consent.videosIframes', {
                count: state.iframes.length,
                pages: iframePages.join(', ')
              })}
            </p>
            <button
              className="btn btn--primary btn--small"
              disabled={busy}
              onClick={() =>
                run('videos', async () =>
                  changeNote(
                    await window.api.convertVideoIframes(),
                    t('consent.videosConverted', { count: state.iframes.length })
                  )
                )
              }
            >
              {busy ? t('consent.videosConverting') : t('consent.videosConvert')}
            </button>
          </Notice>
        )}
        {state.players > 0 && (
          <div>
            <label className="check">
              <input
                type="checkbox"
                checked={state.ask}
                disabled={busy}
                onChange={(e) => {
                  const ask = e.target.checked
                  void run('videos', async () =>
                    changeNote(
                      await window.api.setVideoAsk(ask),
                      t(ask ? 'consent.videosAskOn' : 'consent.videosAskOff')
                    )
                  )
                }}
              />
              {t('consent.videosAsk')}
            </label>
            <p className="field__hint">
              {t(consentOn ? 'consent.videosAskHintOn' : 'consent.videosAskHintOff')}
            </p>
          </div>
        )}
        <Explainer title={t('consent.videosHowTitle')}>
          <p>{t('consent.videosHow')}</p>
          <p>{t('consent.videosHowAdd')}</p>
        </Explainer>
        {show('videos')}
      </div>
    </Section>
  )
}
