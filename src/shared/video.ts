/**
 * Videos from YouTube and Vimeo as a light player (see main/video/craftpages-video.js):
 * a poster in the site and a play button; nothing loads from either site before a click.
 * The link in data-craftpages-video is the source of truth; everything else is the poster.
 */

export type VideoProvider = 'youtube' | 'vimeo'

export interface VideoRef {
  provider: VideoProvider
  id: string
  /** Vimeo's private-link hash. */
  hash?: string
  /** Start time in seconds. */
  start: number
  /** The canonical watch address (with the start time). */
  url: string
}

/** What a placed video shows: the link, its title and the poster saved in the site. */
export interface VideoInfo extends VideoRef {
  title: string
  /** The poster's path in the site ("assets/video/youtube-ID.webp"), or "" for none. */
  poster: string
  /** Shape of the frame, width:height. */
  ratio: VideoRatio
}

export type VideoRatio = '16:9' | '4:3' | '1:1' | '9:16'
export const VIDEO_RATIOS: VideoRatio[] = ['16:9', '4:3', '1:1', '9:16']

export const VIDEO_JS = 'assets/craftpages-video.js'
export const VIDEO_CSS = 'assets/craftpages-video.css'
export const VIDEO_ATTR = 'data-craftpages-video'
export const VIDEO_DIR = 'assets/video'
export const VIDEO_SCRIPT_SRC = /(^|\/)craftpages-video\.js([?#]|$)/
export const VIDEO_STYLE_HREF = /(^|\/)craftpages-video\.css([?#]|$)/
export const VIDEO_NAMES: Record<VideoProvider, string> = { youtube: 'YouTube', vimeo: 'Vimeo' }

/** Seconds from "90", "90s", "1m30s", "1h2m3s". */
function seconds(value: string | null | undefined): number {
  if (!value) return 0
  if (/^\d+$/.test(value)) return Number(value)
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value)
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0
}

/** A YouTube or Vimeo link (watch, short, embed, shorts, live, private Vimeo), or null. */
export function parseVideoUrl(link: string): VideoRef | null {
  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(link.trim()) ? link.trim() : `https://${link.trim()}`)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m)\./, '')
  const path = url.pathname.split('/').filter(Boolean)
  const hashTime = /(?:^|&)t=([\dhms]+)/.exec(url.hash.slice(1))?.[1]
  const start = seconds(url.searchParams.get('t') ?? url.searchParams.get('start') ?? hashTime)
  let id: string | null | undefined = null
  if (host === 'youtu.be') id = path[0]
  else if (/^(youtube\.com|youtube-nocookie\.com|music\.youtube\.com)$/.test(host)) {
    if (path[0] === 'watch') id = url.searchParams.get('v')
    else if (/^(embed|shorts|live|v)$/.test(path[0] ?? '')) id = path[1]
  }
  if (id && /^[\w-]{6,20}$/.test(id))
    return {
      provider: 'youtube',
      id,
      start,
      url: `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ''}`
    }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const index = path.findIndex((part) => /^\d+$/.test(part))
    if (index < 0) return null
    const vimeoId = path[index]
    const after = path[index + 1]
    // A private video's hash: ?h=… or the path part after the id.
    const hash =
      [url.searchParams.get('h'), after].find((h) => h && /^[0-9a-f]{6,}$/i.test(h)) ?? ''
    return {
      provider: 'vimeo',
      id: vimeoId,
      ...(hash ? { hash } : {}),
      start,
      url: `https://vimeo.com/${vimeoId}${hash ? `/${hash}` : ''}${start ? `#t=${start}s` : ''}`
    }
  }
  return null
}

/** True for a YouTube Shorts link, which plays in a tall frame. */
export const isShorts = (link: string): boolean => /youtube\.com\/shorts\//i.test(link)

/** The canonical link with another start time. */
export function withStart(ref: VideoRef, start: number): string {
  const clean = Math.max(0, Math.floor(start))
  if (ref.provider === 'youtube')
    return `https://www.youtube.com/watch?v=${ref.id}${clean ? `&t=${clean}s` : ''}`
  return `https://vimeo.com/${ref.id}${ref.hash ? `/${ref.hash}` : ''}${clean ? `#t=${clean}s` : ''}`
}

const escapeAttr = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const escapeText = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const POSTER_SIZE: Record<VideoRatio, [number, number]> = {
  '16:9': [1280, 720],
  '4:3': [960, 720],
  '1:1': [720, 720],
  '9:16': [720, 1280]
}

export interface VideoMarkupOptions {
  caption?: string
  /** Extra classes on the figure (the post block's own and its alignment). */
  className?: string
  /** One line (the post block) or indented lines (pages). */
  compact?: boolean
  /** More attributes on the figure, e.g. a consent mark kept when a player is rewritten. */
  attributes?: Record<string, string>
}

/**
 * The player's HTML: a figure that says which video it is, a poster linking to the video
 * (so it still works without JavaScript) and an optional caption. The caption is HTML
 * (links, bold) as the editor wrote it.
 */
export function videoMarkup(info: VideoInfo, options: VideoMarkupOptions = {}): string {
  const [width, height] = POSTER_SIZE[info.ratio] ?? POSTER_SIZE['16:9']
  const classes = ['cp-video', ...(options.className ?? '').split(/\s+/).filter(Boolean)]
  const style =
    info.ratio !== '16:9' ? ` style="--cp-video-ratio:${info.ratio.replace(':', '/')}"` : ''
  const title = info.title.trim()
  const inner = [
    `<div class="cp-video__frame">`,
    `<a class="cp-video__poster" href="${escapeAttr(info.url)}">`,
    ...(info.poster
      ? [
          `<img src="/${escapeAttr(info.poster)}" alt="" width="${width}" height="${height}" loading="lazy" decoding="async">`
        ]
      : []),
    ...(title ? [`<span class="cp-video__title">${escapeText(title)}</span>`] : []),
    `<span class="cp-video__play" aria-hidden="true"></span>`,
    `</a>`,
    `</div>`
  ]
  const caption = options.caption?.trim()
  const extra = Object.entries(options.attributes ?? {})
    .map(([name, value]) => ` ${name}="${escapeAttr(value)}"`)
    .join('')
  const open = `<figure class="${classes.join(' ')}" ${VIDEO_ATTR}="${escapeAttr(info.url)}"${title ? ` data-title="${escapeAttr(title)}"` : ''}${style}${extra}>`
  if (options.compact)
    return `${open}${inner.join('')}${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`
  const lines = [
    open,
    `  ${inner[0]}`,
    `    ${inner[1]}`,
    ...inner.slice(2, -2).map((line) => `      ${line}`),
    `    ${inner[inner.length - 2]}`,
    `  ${inner[inner.length - 1]}`,
    ...(caption ? [`  <figcaption>${caption}</figcaption>`] : []),
    `</figure>`
  ]
  return lines.join('\n')
}

/** The player script's tag; `ask: false` plays on the first click when there's no banner. */
export const videoScriptTag = (ask = true): string =>
  `<script src="/${VIDEO_JS}"${ask ? '' : ' data-ask="off"'} defer></script>`

/** The shape written on a player (`--cp-video-ratio`), 16:9 when none. */
export function ratioOfStyle(style: string | undefined): VideoRatio {
  const m = /--cp-video-ratio\s*:\s*(\d+)\s*\/\s*(\d+)/.exec(style ?? '')
  const ratio = (m ? `${m[1]}:${m[2]}` : '16:9') as VideoRatio
  return VIDEO_RATIOS.includes(ratio) ? ratio : '16:9'
}

/** The nearest shape to width × height (an iframe's size), 16:9 when unknown. */
export function ratioOfSize(width: number, height: number): VideoRatio {
  if (!(width > 0) || !(height > 0)) return '16:9'
  const r = width / height
  const near = (n: number): boolean => Math.abs(r - n) < 0.06
  return near(9 / 16) ? '9:16' : near(1) ? '1:1' : near(4 / 3) ? '4:3' : '16:9'
}
export const videoStyleTag = (): string => `<link rel="stylesheet" href="/${VIDEO_CSS}">`

/** A player on a page, as the page editor's Video panel shows it. */
export interface PageVideo {
  /** Its place among the page's players, in document order. */
  index: number
  url: string
  title: string
  /** As HTML (links, bold). */
  caption: string
  ratio: VideoRatio
  /** False for a bare `<div data-craftpages-video>` that has no poster yet. */
  filled: boolean
}

/** The site's videos, for the Tracking & consent screen. */
export interface VideoSiteState {
  players: number
  /** Pages with at least one player. */
  pages: number
  /** YouTube/Vimeo iframes that load the full player on every visit. */
  iframes: { path: string; url: string }[]
  /** Ask before playing when the site has no consent banner. */
  ask: boolean
}

export interface VideoChange {
  historyId: string | null
  pages: string[]
  skipped: { path: string; reason: string }[]
}

/** A change to a placed player, from the page editor's Video panel. */
export interface VideoEdit {
  url: string
  title: string
  /** Plain text; written escaped. Null keeps the caption as it is (HTML). */
  caption: string | null
  ratio: VideoRatio
}
