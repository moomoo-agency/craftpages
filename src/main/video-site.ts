import { mkdir, readFile, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import sharp from 'sharp'
import { hasDraft } from './drafts'
import { writeFiles, type FileWrite } from './history'
import {
  applyPatches,
  attr,
  attrPatches,
  children,
  escapeText,
  find,
  parseWithLocations,
  textContent,
  walk,
  type Element,
  type Patch
} from './html/dom'
import { headPatch, insertPatch } from './html/insert'
import { withConsent } from './consent-site'
import { pageFiles, resolveInWorkspace } from './workspace'
import videoJs from './video/craftpages-video.js?raw'
import videoCss from './video/craftpages-video.css?raw'
import {
  VIDEO_ATTR,
  VIDEO_DIR,
  VIDEO_JS,
  VIDEO_CSS,
  VIDEO_SCRIPT_SRC,
  VIDEO_STYLE_HREF,
  isShorts,
  ratioOfSize,
  ratioOfStyle,
  parseVideoUrl,
  videoMarkup,
  videoScriptTag,
  videoStyleTag,
  type PageVideo,
  type VideoChange,
  type VideoEdit,
  type VideoInfo,
  type VideoRatio,
  type VideoRef,
  type VideoSiteState
} from '../shared/video'
import type { ElementLocator, FormPosition } from '../shared/types'

/**
 * Light video players in the site's own files (shared/video.ts for the markup):
 * - a link is looked up once: its title (oEmbed) and a poster saved in assets/video/, so
 *   visitors load nothing from YouTube or Vimeo until they press play;
 * - pages with a player load assets/craftpages-video.js (blog pages get it from the blog);
 * - with cookie consent on, players are held under "Embedded content" like iframes.
 */

const TIMEOUT = 15_000
const GENERATED = /<meta name="generator" content="CraftPages">/i
const POSTER_BOX: Record<VideoRatio, [number, number]> = {
  '16:9': [1280, 720],
  '4:3': [960, 720],
  '1:1': [720, 720],
  '9:16': [720, 1280]
}

async function get(url: string): Promise<Response> {
  return fetch(url, {
    headers: { 'User-Agent': 'CraftPages' },
    signal: AbortSignal.timeout(TIMEOUT)
  })
}

interface OEmbed {
  title?: string
  width?: number
  height?: number
  thumbnail_url?: string
}

async function oembed(ref: VideoRef): Promise<OEmbed> {
  const endpoint =
    ref.provider === 'youtube'
      ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(ref.url)}`
      : `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(ref.url.replace(/#.*$/, ''))}`
  let response: Response
  try {
    response = await get(endpoint)
  } catch {
    throw new Error('Couldn’t reach the video site. Check the internet connection and try again.')
  }
  if (response.status === 401 || response.status === 403)
    throw new Error(
      'This video can’t be embedded: its owner turned embedding off, or it is private.'
    )
  if (response.status === 404 || response.status === 400)
    throw new Error('There is no video at that link. Check the address.')
  if (!response.ok)
    throw new Error(`The video site answered ${response.status} ${response.statusText}.`)
  return (await response.json()) as OEmbed
}

/** The shape that fits the video: Shorts are tall, Vimeo says its own size. */
function ratioOf(link: string, data: OEmbed): VideoRatio {
  if (isShorts(link)) return '9:16'
  if (!data.width || !data.height) return '16:9'
  const r = data.width / data.height
  const near = (n: number): boolean => Math.abs(r - n) < 0.06
  return near(9 / 16) ? '9:16' : near(1) ? '1:1' : near(4 / 3) ? '4:3' : '16:9'
}

async function download(url: string): Promise<Buffer | null> {
  try {
    const response = await get(url)
    if (!response.ok) return null
    return Buffer.from(await response.arrayBuffer())
  } catch {
    return null
  }
}

/** The best still the video site has, largest first. */
async function posterSource(ref: VideoRef, data: OEmbed): Promise<Buffer | null> {
  const urls =
    ref.provider === 'youtube'
      ? ['maxresdefault', 'sddefault', 'hqdefault'].map(
          (name) => `https://i.ytimg.com/vi/${ref.id}/${name}.jpg`
        )
      : data.thumbnail_url
        ? // "…-d_295x166?region=us": the same still, 1280 wide.
          [
            data.thumbnail_url.replace(/_\d+(x\d+)?(?=(\.\w+)?([?#]|$))/, '_1280'),
            data.thumbnail_url
          ]
        : []
  for (const url of urls) {
    const image = await download(url)
    // YouTube answers a missing size with a 120×90 grey image.
    if (image && (await sharp(image).metadata()).width! > 120) return image
  }
  return null
}

/**
 * The poster in the frame's shape, never enlarged: YouTube's 4:3 stills lose their black
 * bars, a Short keeps the middle of its frame.
 */
async function posterFile(image: Buffer, ratio: VideoRatio): Promise<Buffer> {
  const { width = 0, height = 0 } = await sharp(image).metadata()
  const [boxW, boxH] = POSTER_BOX[ratio]
  const scale = Math.min(1, width / boxW, height / boxH)
  return sharp(image)
    .resize(Math.round(boxW * scale), Math.round(boxH * scale), { fit: 'cover' })
    .webp({ quality: 78 })
    .toBuffer()
}

export const posterPath = (ref: VideoRef, ratio: VideoRatio): string =>
  `${VIDEO_DIR}/${ref.provider}-${ref.id}${ratio === '16:9' ? '' : `-${ratio.replace(':', 'x')}`}.webp`

/**
 * Looks a video link up: its title and a poster saved in the site (written straight away,
 * so the editor can show it). `ratio` overrides the shape the video has.
 */
export async function fetchVideo(
  root: string,
  link: string,
  ratio?: VideoRatio
): Promise<VideoInfo> {
  const ref = parseVideoUrl(link)
  if (!ref) throw new Error('That isn’t a YouTube or Vimeo link.')
  const data = await oembed(ref)
  const shape = ratio ?? ratioOf(link, data)
  const image = await posterSource(ref, data)
  let poster = ''
  if (image) {
    poster = posterPath(ref, shape)
    const file = resolveInWorkspace(root, poster)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, await posterFile(image, shape))
  }
  return { ...ref, title: (data.title ?? '').trim(), poster, ratio: shape }
}

/** The player's script and styles, where the copies in the site are missing or older. */
async function assetWrites(root: string): Promise<FileWrite[]> {
  const writes: FileWrite[] = []
  for (const [path, content] of [
    [VIDEO_JS, videoJs],
    [VIDEO_CSS, videoCss]
  ]) {
    const current = await readFile(resolveInWorkspace(root, path), 'utf8').catch(() => null)
    if (current !== content) writes.push({ path, content })
  }
  return writes
}

const linked = (source: string, tag: RegExp, attr: string, pattern: RegExp): boolean =>
  [
    ...source.matchAll(
      new RegExp(`<${tag.source}\\b[^>]*\\b${attr}\\s*=\\s*["']?([^"'\\s>]+)`, 'gi')
    )
  ].some((m) => pattern.test(m[1]))

/** The page with the player's styles and script in its <head>, if it has a player. */
function withScript(source: string, ask = true): string {
  if (!source.includes(VIDEO_ATTR) || GENERATED.test(source)) return source
  const tags = [
    ...(linked(source, /link/, 'href', VIDEO_STYLE_HREF) ? [] : [videoStyleTag()]),
    ...(linked(source, /script/, 'src', VIDEO_SCRIPT_SRC) ? [] : [videoScriptTag(ask)])
  ]
  if (!tags.length) return source
  const patch = headPatch(source, tags.join('\n  '))
  return patch ? applyPatches(source, [patch]) : source
}

// ---------- Reading ----------

interface Page {
  path: string
  source: string
  players: Element[]
  /** YouTube/Vimeo iframes, with where each one's player goes. */
  iframes: IframePlace[]
  /** The player script's tag, if the page has one. */
  script: Element | null
}

const isPoster = (element: Element): boolean =>
  (attr(element, 'class') ?? '').split(/\s+/).includes('cp-video__poster')

/**
 * The element an iframe's player replaces: the iframe, or a wrapper that only exists to
 * size it (a "responsive embed" box, WordPress's embed wrapper).
 */
function targetOf(iframe: Element): Element {
  const parent = iframe.parentNode as Element | undefined
  if (!parent || !('tagName' in parent) || /^(body|main|article|section)$/.test(parent.tagName))
    return iframe
  const elements = children(parent)
  const onlyChild = elements.length === 1 && !textContent(parent).trim()
  const sizing =
    /video|embed|responsive|ratio|player|iframe/i.test(attr(parent, 'class') ?? '') ||
    /padding-(bottom|top)\s*:/i.test(attr(parent, 'style') ?? '')
  return onlyChild && sizing ? targetOf(parent) : iframe
}

interface IframePlace {
  iframe: Element
  /** What the player replaces: the iframe, its sizing wrapper or its own figure. */
  target: Element
  url: string
  /** The caption of a figure the iframe had (HTML), carried into the player. */
  caption: string
  /** Set when the iframe sat inside text: the player goes after this paragraph. */
  after: Element | null
}

const PHRASING_PARENTS = /^(p|span|a|label|em|strong|b|i|small|h[1-6])$/

function placeOf(source: string, iframe: Element): Omit<IframePlace, 'iframe' | 'url'> {
  let target = targetOf(iframe)
  let caption = ''
  let after: Element | null = null
  const parent = target.parentNode as Element | undefined
  if (parent && 'tagName' in parent) {
    const siblings = children(parent).filter((e) => e !== target)
    if (parent.tagName === 'figure' && siblings.every((e) => e.tagName === 'figcaption')) {
      // A figure made for the embed (WordPress's, for one): the player takes its place.
      caption = siblings.map((e) => inner(source, e).trim()).join(' ')
      target = parent
    } else if (PHRASING_PARENTS.test(parent.tagName)) {
      // A player can't stand inside a paragraph.
      if (!siblings.length && !textContent(parent).trim()) target = parent
      else after = parent
    }
  }
  return { target, caption, after }
}

function readPage(path: string, source: string): Page {
  const document = parseWithLocations(source)
  const page: Page = { path, source, players: [], iframes: [], script: null }
  walk(document, (element) => {
    if (element.tagName === 'script' && VIDEO_SCRIPT_SRC.test(attr(element, 'src') ?? '')) {
      page.script = element
      return false
    }
    if (attr(element, VIDEO_ATTR) !== undefined) {
      page.players.push(element)
      return false
    }
    if (element.tagName === 'iframe') {
      const src = attr(element, 'src') ?? attr(element, 'data-craftpages-src') ?? ''
      if (/youtube(-nocookie)?\.com\/embed\/|player\.vimeo\.com\/video\//i.test(src)) {
        const ref = parseVideoUrl(src)
        if (ref) page.iframes.push({ iframe: element, url: ref.url, ...placeOf(source, element) })
      }
      return false
    }
    return true
  })
  return page
}

async function readPages(root: string): Promise<Page[]> {
  const files = await pageFiles(root)
  const pages: Page[] = []
  for (const file of files) {
    const source = await readFile(join(root, file.path), 'utf8').catch(() => null)
    if (!source || GENERATED.test(source)) continue
    if (!source.includes(VIDEO_ATTR) && !/<iframe/i.test(source)) continue
    pages.push(readPage(file.path, source))
  }
  return pages
}

const inner = (source: string, element: Element): string => {
  const location = element.sourceCodeLocation
  if (!location?.startTag || !location.endTag) return ''
  return source.slice(location.startTag.endOffset, location.endTag.startOffset)
}

function videoOf(source: string, element: Element, index: number): PageVideo {
  const caption = find(element, (e) => e.tagName === 'figcaption')
  return {
    index,
    url: attr(element, VIDEO_ATTR) ?? '',
    title: attr(element, 'data-title') ?? '',
    caption: caption ? inner(source, caption).trim() : '',
    ratio: ratioOfStyle(attr(element, 'style')),
    filled: Boolean(find(element, isPoster))
  }
}

/** The page's own classes and consent mark, kept when a player is written again. */
function keptAttributes(element: Element): {
  className: string
  attributes: Record<string, string>
} {
  const className = (attr(element, 'class') ?? '')
    .split(/\s+/)
    .filter((c) => c && c !== 'cp-video')
    .join(' ')
  const mark = attr(element, 'data-craftpages-consent')
  return { className, attributes: mark ? { 'data-craftpages-consent': mark } : {} }
}

/** Replaces an element with `markup`, indented like it. */
function replacePatch(source: string, element: Element, markup: string): Patch {
  const location = element.sourceCodeLocation!
  const lineStart = source.lastIndexOf('\n', location.startOffset - 1) + 1
  const indent = source.slice(lineStart, location.startOffset)
  return {
    start: location.startOffset,
    end: location.endOffset,
    text: /^[ \t]*$/.test(indent) ? markup.replace(/\n/g, `\n${indent}`) : markup
  }
}

/** Whether the site asks before playing when it has no banner: the script tags say. */
function askOf(pages: Page[]): boolean {
  const tag = pages.find((page) => page.script)?.script
  return tag ? attr(tag, 'data-ask') !== 'off' : true
}

/** Looks videos up once per link and shape within one change. */
function lookups(root: string): (url: string, ratio?: VideoRatio) => Promise<VideoInfo> {
  const cache = new Map<string, Promise<VideoInfo>>()
  return (url, ratio) => {
    const key = `${url}|${ratio ?? ''}`
    if (!cache.has(key)) cache.set(key, fetchVideo(root, url, ratio))
    return cache.get(key)!
  }
}

async function write(
  root: string,
  contents: Map<string, string>,
  label: string,
  skipped: VideoChange['skipped'] = []
): Promise<VideoChange> {
  if (!contents.size) return { historyId: null, pages: [], skipped }
  const writes = await withConsent(root, contents)
  writes.push(...(await assetWrites(root)))
  const historyId = await writeFiles(root, writes, label)
  return { historyId, pages: [...contents.keys()], skipped }
}

// ---------- The site's videos (Tracking & consent screen) ----------

export async function videoState(root: string): Promise<VideoSiteState> {
  const pages = await readPages(root)
  return {
    players: pages.reduce((sum, page) => sum + page.players.length, 0),
    pages: pages.filter((page) => page.players.length).length,
    iframes: pages.flatMap((page) => page.iframes.map(({ url }) => ({ path: page.path, url }))),
    ask: askOf(pages)
  }
}

/**
 * Every YouTube/Vimeo iframe becomes a light player: its title and size carry over, and
 * so does its consent mark. One undoable step; pages with unsaved edits wait.
 */
export async function convertIframes(root: string): Promise<VideoChange> {
  const pages = await readPages(root)
  const ask = askOf(pages)
  const look = lookups(root)
  const contents = new Map<string, string>()
  const skipped: VideoChange['skipped'] = []
  for (const page of pages) {
    if (!page.iframes.length) continue
    if (hasDraft(page.path)) {
      skipped.push({ path: page.path, reason: 'Unsaved edits: save or discard them first.' })
      continue
    }
    const patches: Patch[] = []
    for (const { iframe, target, url, caption, after } of page.iframes) {
      const size = ratioOfSize(Number(attr(iframe, 'width')), Number(attr(iframe, 'height')))
      let info: VideoInfo
      try {
        info = await look(url, size)
      } catch (error) {
        skipped.push({ path: page.path, reason: `${url}: ${(error as Error).message}` })
        continue
      }
      const title = info.title || (attr(iframe, 'title') ?? '').trim()
      const mark = attr(iframe, 'data-craftpages-consent')
      const markup = videoMarkup(
        { ...info, title },
        { caption, attributes: mark ? { 'data-craftpages-consent': mark } : {} }
      )
      if (after) {
        // Out of the paragraph: the iframe goes, the player follows the paragraph.
        const at = after.sourceCodeLocation!.endOffset
        const location = target.sourceCodeLocation!
        patches.push({ start: location.startOffset, end: location.endOffset, text: '' })
        const lineStart =
          page.source.lastIndexOf('\n', after.sourceCodeLocation!.startOffset - 1) + 1
        const indent = page.source.slice(lineStart, after.sourceCodeLocation!.startOffset)
        const pad = /^[ \t]*$/.test(indent) ? indent : ''
        patches.push({ start: at, end: at, text: `\n${pad}${markup.replace(/\n/g, `\n${pad}`)}` })
      } else patches.push(replacePatch(page.source, target, markup))
    }
    if (patches.length) contents.set(page.path, withScript(applyPatches(page.source, patches), ask))
  }
  return write(root, contents, 'Video: embeds switched to the light player', skipped)
}

/** Ask before playing (no banner) on or off, on every page's player script. */
export async function setVideoAsk(root: string, ask: boolean): Promise<VideoChange> {
  const pages = await readPages(root)
  const contents = new Map<string, string>()
  const skipped: VideoChange['skipped'] = []
  for (const page of pages) {
    if (!page.script || (attr(page.script, 'data-ask') !== 'off') === ask) continue
    if (hasDraft(page.path)) {
      skipped.push({ path: page.path, reason: 'Unsaved edits: save or discard them first.' })
      continue
    }
    const patches = attrPatches(page.source, page.script, { 'data-ask': ask ? null : 'off' })
    contents.set(page.path, applyPatches(page.source, patches))
  }
  return write(
    root,
    contents,
    ask ? 'Video: ask before playing' : 'Video: play on the first click',
    skipped
  )
}

// ---------- One page's videos (page editor) ----------

async function editablePage(root: string, path: string): Promise<Page> {
  if (hasDraft(path)) throw new Error('This page has unsaved edits: save or discard them first.')
  const source = await readFile(join(root, path), 'utf8')
  if (GENERATED.test(source))
    throw new Error('This page is made by the blog: change the video in the post instead.')
  return readPage(path, source)
}

export async function pageVideos(root: string, path: string): Promise<PageVideo[]> {
  const source = await readFile(join(root, path), 'utf8')
  const page = readPage(path, source)
  return page.players.map((element, index) => videoOf(source, element, index))
}

/** Writes one player again with a new link, title, caption or shape. */
export async function updatePageVideo(
  root: string,
  path: string,
  index: number,
  edit: VideoEdit
): Promise<VideoChange> {
  const page = await editablePage(root, path)
  const element = page.players[index]
  if (!element) throw new Error('That video is no longer on the page. Open the page again.')
  const before = videoOf(page.source, element, index)
  const info = await fetchVideo(root, edit.url, edit.ratio)
  const kept = keptAttributes(element)
  const markup = videoMarkup(
    { ...info, title: edit.title.trim() },
    {
      ...kept,
      caption: edit.caption === null ? before.caption : escapeText(edit.caption.trim())
    }
  )
  const content = withScript(
    applyPatches(page.source, [replacePatch(page.source, element, markup)]),
    askOf([page])
  )
  return write(root, new Map([[path, content]]), 'Video: changed')
}

/** Takes one player off the page (its line too, when it stood on lines of its own). */
export async function removePageVideo(
  root: string,
  path: string,
  index: number
): Promise<VideoChange> {
  const page = await editablePage(root, path)
  const element = page.players[index]
  if (!element) throw new Error('That video is no longer on the page. Open the page again.')
  const location = element.sourceCodeLocation!
  let start = location.startOffset
  let end = location.endOffset
  const lineStart = page.source.lastIndexOf('\n', start - 1) + 1
  const lineEnd = page.source.indexOf('\n', end)
  if (
    /^[ \t]*$/.test(page.source.slice(lineStart, start)) &&
    /^[ \t]*$/.test(page.source.slice(end, lineEnd < 0 ? undefined : lineEnd))
  ) {
    start = lineStart
    end = lineEnd < 0 ? page.source.length : lineEnd + 1
  }
  let content = applyPatches(page.source, [{ start, end, text: '' }])
  // The last player gone: so are its styles and script.
  if (page.players.length === 1)
    content = content
      .replace(/^[ \t]*<link\b[^>]*craftpages-video\.css[^>]*>[ \t]*\r?\n?/m, '')
      .replace(/^[ \t]*<script\b[^>]*craftpages-video\.js[^>]*><\/script>[ \t]*\r?\n?/m, '')
  return write(root, new Map([[path, content]]), 'Video: removed')
}

/** Puts a player at a picked spot on a page, with its script; one undoable step. */
export async function insertVideo(
  root: string,
  path: string,
  locator: ElementLocator,
  position: FormPosition,
  info: VideoInfo,
  caption: string
): Promise<{ path: string; historyId: string }> {
  if (hasDraft(path)) throw new Error('This page has unsaved edits: save or discard them first.')
  if (!parseVideoUrl(info.url)) throw new Error('That isn’t a YouTube or Vimeo link.')
  const source = await readFile(join(root, path), 'utf8')
  if (GENERATED.test(source))
    throw new Error(
      'This page is made by the blog: add the video to the post with the Video block instead.'
    )
  const patches: Patch[] = [
    insertPatch(
      source,
      locator,
      position
    )(videoMarkup(info, { caption: escapeText(caption.trim()) }))
  ]
  const content = withScript(applyPatches(source, patches), askOf(await readPages(root)))
  const writes = await withConsent(root, new Map([[path, content]]))
  writes.push(...(await assetWrites(root)))
  const historyId = await writeFiles(
    root,
    writes,
    position === 'replace' ? 'Video: replaced an element' : 'Video: added'
  )
  return { path, historyId }
}

/**
 * After saves and before publishing: a bare `<div data-craftpages-video>` (written by hand
 * or by an AI client) becomes the full player with its poster, every page with a player
 * loads the styles and script, and the copies in the site are current. Pages with unsaved
 * edits wait; a video that can't be looked up stays as written.
 */
export async function refreshVideos(root: string): Promise<void> {
  const files = await pageFiles(root)
  const contents = new Map<string, string>()
  let used = false
  let pages: Page[] | null = null
  const look = lookups(root)
  for (const file of files) {
    const source = await readFile(join(root, file.path), 'utf8').catch(() => null)
    if (!source?.includes(VIDEO_ATTR)) continue
    used = true
    if (hasDraft(file.path) || GENERATED.test(source)) continue
    pages ??= await readPages(root)
    const page = readPage(file.path, source)
    const patches: Patch[] = []
    for (const element of page.players) {
      if (find(element, isPoster)) continue
      const ref = parseVideoUrl(attr(element, VIDEO_ATTR) ?? '')
      if (!ref) continue
      const style = attr(element, 'style')
      try {
        const info = await look(
          attr(element, VIDEO_ATTR)!,
          /--cp-video-ratio/.test(style ?? '') ? ratioOfStyle(style) : undefined
        )
        const title = attr(element, 'data-title') ?? info.title
        patches.push(
          replacePatch(source, element, videoMarkup({ ...info, title }, keptAttributes(element)))
        )
      } catch {
        // Offline, or the video is gone: the script still shows a plain poster.
      }
    }
    const next = withScript(applyPatches(source, patches), askOf(pages))
    if (next !== source) contents.set(file.path, next)
  }
  if (!used) return
  const writes = contents.size ? await withConsent(root, contents) : []
  writes.push(...(await assetWrites(root)))
  if (writes.length) await writeFiles(root, writes, 'Video: players completed')
}
