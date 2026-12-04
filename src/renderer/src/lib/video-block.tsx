/* eslint-disable react-refresh/only-export-components -- block edit/save components are registered imperatively, not rendered by module */
import { useEffect, useState } from 'react'
import { RawHTML } from '@wordpress/element'
import { BlockControls, InspectorControls, RichText, useBlockProps } from '@wordpress/block-editor'
import { createBlock, registerBlockType, unregisterBlockVariation } from '@wordpress/blocks'
import {
  Button,
  Flex,
  Notice,
  PanelBody,
  Placeholder,
  SelectControl,
  TextControl,
  ToolbarButton,
  ToolbarGroup
} from '@wordpress/components'
import { video as videoIcon, update } from '@wordpress/icons'
import { translate, useT } from '../i18n'
import { errorMessage } from './api'
import {
  VIDEO_NAMES,
  VIDEO_RATIOS,
  parseVideoUrl,
  videoMarkup,
  withStart,
  type VideoInfo,
  type VideoRatio
} from '../../../shared/video'
// The player's own styles, so the editor shows the poster as the site will.
import '../../../main/video/craftpages-video.css'

/**
 * A YouTube or Vimeo video as a light player (shared/video.ts): the editor looks the link
 * up once (title, poster saved in the site) and the block saves static HTML, so the
 * published post loads nothing from either site until the reader presses play, and asks
 * first when the reader hasn't allowed embedded content.
 */

export const VIDEO_BLOCK = 'craftpages/video'

interface VideoAttributes {
  url: string
  title: string
  poster: string
  ratio: VideoRatio
  caption: string
  align?: string
}

type SetVideoAttributes = (next: Partial<VideoAttributes>) => void

const infoOf = (a: VideoAttributes): VideoInfo | null => {
  const ref = parseVideoUrl(a.url)
  return ref ? { ...ref, title: a.title, poster: a.poster, ratio: a.ratio } : null
}

const formatStart = (seconds: number): string => {
  if (!seconds) return ''
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return m ? `${m}:${String(s).padStart(2, '0')}` : String(s)
}

/** "90", "1:30", "1m30s" → seconds; null when it can't be read. */
const parseStart = (text: string): number | null => {
  const value = text.trim()
  if (!value) return 0
  if (/^\d+$/.test(value)) return Number(value)
  const clock = /^(?:(\d+):)?(\d+):(\d{1,2})$/.exec(value)
  if (clock) return Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3])
  const units = /^(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s)?$/.exec(value)
  if (units && (units[1] || units[2] || units[3]))
    return Number(units[1] ?? 0) * 3600 + Number(units[2] ?? 0) * 60 + Number(units[3] ?? 0)
  return null
}

function VideoEdit({
  attributes: a,
  setAttributes,
  isSelected
}: {
  attributes: VideoAttributes
  setAttributes: SetVideoAttributes
  isSelected: boolean
}): React.JSX.Element {
  const t = useT()
  const [input, setInput] = useState(a.url ?? '')
  const [editing, setEditing] = useState(!a.url)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const info = infoOf(a)
  const [start, setStart] = useState(formatStart(info?.start ?? 0))

  const load = async (url: string, ratio?: VideoRatio): Promise<void> => {
    if (!url.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      const next = await window.api.fetchVideo(url.trim(), ratio)
      // A title typed by hand stays when the same video is looked up again.
      const same = info && info.provider === next.provider && info.id === next.id
      setAttributes({
        url: next.url,
        title: same && a.title ? a.title : next.title,
        poster: next.poster,
        ratio: next.ratio
      })
      setInput(next.url)
      setStart(formatStart(next.start))
      setEditing(false)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  // A pasted link arrives without its poster: look it up straight away.
  useEffect(() => {
    if (!a.url || a.poster || a.title) return
    const begin = setTimeout(() => void load(a.url))
    return () => clearTimeout(begin)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the block appears
  }, [])

  const blockProps = useBlockProps()

  if (!info || editing)
    return (
      <div {...blockProps}>
        <Placeholder
          icon={videoIcon}
          label={t('post.videoTitle')}
          instructions={t('post.videoInstructions')}
        >
          <form
            className="cp-gist__form"
            onSubmit={(e) => {
              e.preventDefault()
              void load(input)
            }}
          >
            <input
              type="url"
              className="components-placeholder__input"
              aria-label={t('post.videoUrl')}
              placeholder="https://www.youtube.com/watch?v=…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <Button variant="primary" type="submit" isBusy={busy} disabled={busy || !input.trim()}>
              {t('post.videoEmbed')}
            </Button>
            {info ? (
              <Button variant="tertiary" onClick={() => setEditing(false)}>
                {t('common.cancel')}
              </Button>
            ) : null}
          </form>
          {error ? <p className="cp-gist__error">{error}</p> : null}
        </Placeholder>
      </div>
    )

  const applyStart = (): void => {
    const seconds = parseStart(start)
    if (seconds === null) {
      setError(t('post.videoStartInvalid'))
      return
    }
    setError('')
    setAttributes({ url: withStart(info, seconds) })
    setStart(formatStart(seconds))
  }

  return (
    <>
      <BlockControls>
        <ToolbarGroup>
          <ToolbarButton
            icon={update}
            label={t('post.videoReplace')}
            onClick={() => {
              setInput(a.url)
              setEditing(true)
            }}
          />
        </ToolbarGroup>
      </BlockControls>
      <InspectorControls>
        <PanelBody title={t('post.videoPanel')}>
          <Flex direction="column" gap={4}>
            <TextControl
              label={t('post.videoPosterTitle')}
              help={t('post.videoPosterTitleHelp')}
              value={a.title}
              onChange={(title: string) => setAttributes({ title })}
              __nextHasNoMarginBottom
            />
            <SelectControl
              label={t('post.videoRatio')}
              value={a.ratio}
              options={VIDEO_RATIOS.map((ratio) => ({ value: ratio, label: ratio }))}
              disabled={busy}
              onChange={(ratio: string) => void load(a.url, ratio as VideoRatio)}
              __nextHasNoMarginBottom
            />
            <TextControl
              label={t('post.videoStart')}
              help={t('post.videoStartHelp')}
              value={start}
              placeholder="0:00"
              onChange={setStart}
              onBlur={applyStart}
              onKeyDown={(e: React.KeyboardEvent) => {
                if (e.key === 'Enter') applyStart()
              }}
              __nextHasNoMarginBottom
            />
            <div>
              <Button
                variant="secondary"
                isBusy={busy}
                disabled={busy}
                onClick={() => void load(a.url, a.ratio)}
              >
                {t('post.videoRefresh', { site: VIDEO_NAMES[info.provider] })}
              </Button>
              <p className="components-base-control__help">{t('post.videoPrivacyHelp')}</p>
            </div>
            {error ? (
              <Notice status="error" isDismissible={false}>
                {error}
              </Notice>
            ) : null}
          </Flex>
        </PanelBody>
      </InspectorControls>
      <figure {...blockProps}>
        <div
          className="cp-video-preview"
          // The poster links to the video; in the editor a click selects the block.
          onClickCapture={(e) => e.preventDefault()}
          dangerouslySetInnerHTML={{ __html: videoMarkup(info, { compact: true }) }}
        />
        {isSelected || a.caption ? (
          <RichText
            tagName="figcaption"
            className="cp-video__caption"
            placeholder={t('post.videoCaption')}
            value={a.caption}
            onChange={(caption: string) => setAttributes({ caption })}
            allowedFormats={['core/bold', 'core/italic', 'core/link']}
          />
        ) : null}
      </figure>
    </>
  )
}

function VideoSave({ attributes: a }: { attributes: VideoAttributes }): React.JSX.Element | null {
  const info = infoOf(a)
  if (!info) return null
  const { className } = useBlockProps.save() as { className?: string }
  return <RawHTML>{videoMarkup(info, { caption: a.caption, className, compact: true })}</RawHTML>
}

const isVideoLink = (text: string | null | undefined): boolean =>
  Boolean(text && /^\s*\S+\s*$/.test(text) && parseVideoUrl(text.trim()))

export function registerVideoBlock(): void {
  registerBlockType(VIDEO_BLOCK, {
    apiVersion: 3,
    title: translate('post.videoTitle'),
    description: translate('post.videoDescription'),
    category: 'embed',
    icon: videoIcon,
    keywords: ['youtube', 'vimeo', 'video', 'embed', 'player'],
    attributes: {
      url: { type: 'string', default: '' },
      title: { type: 'string', default: '' },
      poster: { type: 'string', default: '' },
      ratio: { type: 'string', default: '16:9' },
      caption: { type: 'string', default: '' }
    },
    supports: { html: false, reusable: false, align: ['wide', 'full'] },
    transforms: {
      from: [
        {
          // A YouTube or Vimeo link pasted on its own line.
          type: 'raw',
          priority: 1,
          isMatch: (node: Node) => node.nodeName === 'P' && isVideoLink(node.textContent),
          transform: (node: Element) =>
            createBlock(VIDEO_BLOCK, { url: (node.textContent ?? '').trim() })
        },
        {
          // Posts that used the core Embed block, which can't render here.
          type: 'block',
          blocks: ['core/embed'],
          isMatch: ({ url }: { url?: string }) => isVideoLink(url),
          transform: ({ url, caption }: { url: string; caption?: string }) =>
            createBlock(VIDEO_BLOCK, { url, caption: caption ?? '' })
        }
      ]
    },
    edit: VideoEdit,
    save: VideoSave
  } as never)
  // The core Embed block's own YouTube and Vimeo entries need WordPress's server.
  for (const name of ['youtube', 'vimeo']) {
    try {
      unregisterBlockVariation('core/embed', name)
    } catch {
      /* not registered */
    }
  }
}
