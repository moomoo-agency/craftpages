import { readFile, stat } from 'fs/promises'
import { join } from 'path'
import { parse } from 'parse5'
import sharp from 'sharp'
import { attr, find, textContent, walk, type Element } from './html/dom'
import { pageSiteNodes } from './blog-render'
import { writeFiles, type FileWrite } from './history'
import { POST_META } from './posts'
import { getSiteSettings } from './settings'
import { listFiles, pageFiles } from './workspace'
import { fileFor, resolveLink, urlOfPage } from './site-paths'
import { alternateHref, languageIssues, translationsOf } from './languages'
import { rootLanguage } from '../shared/languages'
import { isPublished } from './deploy/exclude'
import { identityScript } from '../shared/identity'
import { localeMatches } from '../shared/languages'
import type {
  SeoIssue,
  SeoReport,
  SiteIdentity,
  SiteSettings,
  SitemapStatus
} from '../shared/types'

/**
 * Site-wide SEO: the check panel (every page scanned for the usual problems),
 * the sitemap built from the pages themselves, robots.txt, and what the home
 * page says about the site (Organization / WebSite structured data).
 */

export { urlOfPage }

const OVERSIZED = 400 * 1024
/** Facebook's and X's limits for a share image; below the minimum they show a small card or none. */
const SOCIAL_MIN = { width: 600, height: 315 }
const SOCIAL_MAX_BYTES = 5 * 1024 * 1024

interface PageInfo {
  path: string
  url: string
  html: string
  title: string
  description: string
  canonical: string
  robots: string
  ogImage: string
  ogLocale: string
  lang: string
  h1: number
  ids: Set<string>
  links: string[]
  images: { src: string; alt: string | undefined; sized: boolean }[]
  /** Files the page loads: images (`image`) and styles, scripts, icons (`file`). */
  assets: { src: string; type: 'image' | 'file' }[]
  isPost: boolean
}

function metaContent(head: Element | null, key: 'name' | 'property', value: string): string {
  const found =
    head && find(head, (e) => e.tagName === 'meta' && (attr(e, key) ?? '').toLowerCase() === value)
  return (found && attr(found, 'content')) ?? ''
}

const srcsetUrls = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((part) => part.trim().split(/\s+/)[0])
    .filter(Boolean)

/** The files an element makes the browser load. */
function assetsOf(element: Element): PageInfo['assets'] {
  const image = (src: string | undefined): PageInfo['assets'] =>
    src ? [{ src, type: 'image' }] : []
  switch (element.tagName) {
    case 'img':
      return [...image(attr(element, 'src')), ...srcsetUrls(attr(element, 'srcset')).flatMap(image)]
    case 'source':
      return [...image(attr(element, 'src')), ...srcsetUrls(attr(element, 'srcset')).flatMap(image)]
    case 'video':
      return image(attr(element, 'poster'))
    case 'script': {
      const src = attr(element, 'src')
      return src ? [{ src, type: 'file' }] : []
    }
    case 'link': {
      const rel = (attr(element, 'rel') ?? '').toLowerCase()
      const href = attr(element, 'href')
      return href && /(^|\s)(stylesheet|icon|apple-touch-icon|manifest)(\s|$)/.test(rel)
        ? [{ src: href, type: 'file' }]
        : []
    }
    default:
      return []
  }
}

async function readPages(root: string, site: SiteSettings): Promise<PageInfo[]> {
  const pages: PageInfo[] = []
  for (const file of await pageFiles(root, site)) {
    if (!file.path.endsWith('.html')) continue
    const html = await readFile(join(root, file.path), 'utf8')
    const document = parse(html)
    const head = find(document, (e) => e.tagName === 'head')
    const root_ = find(document, (e) => e.tagName === 'html')
    const titleTag = head && find(head, (e) => e.tagName === 'title')
    const canonical =
      head && find(head, (e) => e.tagName === 'link' && attr(e, 'rel') === 'canonical')
    const info: PageInfo = {
      path: file.path,
      url: urlOfPage(file.path, site),
      html,
      title: titleTag ? textContent(titleTag).trim() : '',
      description: metaContent(head, 'name', 'description'),
      canonical: (canonical && attr(canonical, 'href')) ?? '',
      robots: metaContent(head, 'name', 'robots'),
      ogImage: metaContent(head, 'property', 'og:image'),
      ogLocale: metaContent(head, 'property', 'og:locale'),
      lang: (root_ && attr(root_, 'lang')) ?? '',
      h1: 0,
      ids: new Set(),
      links: [],
      images: [],
      assets: [],
      isPost: html.includes(POST_META)
    }
    walk(document, (element) => {
      if (element.tagName === 'template' || element.tagName === 'noscript') return false
      for (const asset of assetsOf(element)) info.assets.push(asset)
      return true
    })
    const body = find(document, (e) => e.tagName === 'body')
    walk(body ?? document, (element) => {
      if (element.tagName === 'template' || element.tagName === 'noscript') return false
      const id = attr(element, 'id')
      if (id) info.ids.add(id)
      if (element.tagName === 'h1') info.h1++
      if (element.tagName === 'a') {
        const href = attr(element, 'href')
        if (href) info.links.push(href)
      }
      if (element.tagName === 'img') {
        info.images.push({
          src: attr(element, 'src') ?? '',
          alt: attr(element, 'alt'),
          sized: Boolean(attr(element, 'width') && attr(element, 'height'))
        })
      }
      return true
    })
    pages.push(info)
  }
  return pages
}

// ---------- Links to other sites ----------

/** Why a link to another site failed: its HTTP status, or that the site wasn't there. */
const externalChecks = new Map<string, { at: string; results: Map<string, string | null> }>()

/** Kept for this long; after that the check panel stops reporting them until checked again. */
const EXTERNAL_FRESH = 6 * 60 * 60 * 1000

function externalBroken(root: string, links: string[]): string[] {
  const checked = externalChecks.get(root)
  if (!checked || Date.now() - Date.parse(checked.at) > EXTERNAL_FRESH) return []
  return [
    ...new Set(
      links
        .map((href) => href.trim())
        .filter((href) => checked.results.get(href))
        .map((href) => `${href} · ${checked.results.get(href)}`)
    )
  ]
}

/** Every link to another site, from the pages that go live. */
export async function externalLinks(root: string): Promise<string[]> {
  const site = await getSiteSettings(root)
  const pages = (await readPages(root, site)).filter((page) => isPublished(site, page.path))
  const links = new Set<string>()
  for (const page of pages)
    for (const href of page.links) {
      const value = href.trim()
      if (/^https?:\/\//i.test(value) && !(site.baseUrl && value.startsWith(site.baseUrl)))
        links.add(value)
    }
  return [...links]
}

/** Remembers a check's results so the check panel reports them. */
export function rememberExternal(root: string, results: Map<string, string | null>): void {
  externalChecks.set(root, { at: new Date().toISOString(), results })
}

export async function auditSite(root: string): Promise<SeoReport> {
  const site = await getSiteSettings(root)
  // Only what goes live: pages and files left out of publishing (layout pages, drafts) are
  // neither checked nor link targets, since a link to them is broken on the published site.
  const pages = (await readPages(root, site)).filter((page) => isPublished(site, page.path))
  const files = (await listFiles(root)).filter((file) => isPublished(site, file.path))
  const fileSet = new Set(files.map((file) => file.path))
  const sizes = new Map(files.map((file) => [file.path, file.bytes]))
  const byPath = new Map(pages.map((page) => [page.path, page]))
  // Share images' sizes: a header read each, once per image however many pages use it.
  const ogPaths = [
    ...new Set(
      pages
        .map((page) => page.ogImage && resolveLink(page.ogImage, page.path, site)?.path)
        .filter((path): path is string => Boolean(path && fileSet.has(path)))
    )
  ]
  const ogSizes = new Map(
    await Promise.all(
      ogPaths.map(async (path) => {
        const meta = await sharp(join(root, path))
          .metadata()
          .catch(() => null)
        return [path, meta?.width && meta.height ? meta : null] as const
      })
    )
  )
  const issues: SeoIssue[] = []
  const add = (issue: SeoIssue): void => {
    issues.push(issue)
  }

  const indexable = pages.filter(
    (page) => page.path !== '404.html' && !/noindex/i.test(page.robots)
  )
  const duplicates = (values: (page: PageInfo) => string): Map<string, string[]> => {
    const seen = new Map<string, string[]>()
    for (const page of indexable) {
      const value = values(page).trim().toLowerCase()
      if (!value) continue
      seen.set(value, [...(seen.get(value) ?? []), page.path])
    }
    return new Map([...seen].filter(([, list]) => list.length > 1))
  }
  const duplicateTitles = duplicates((page) => page.title)
  const duplicateDescriptions = duplicates((page) => page.description)

  const linkedFrom = new Map<string, Set<string>>()
  for (const page of pages) {
    const where = { page: page.path }
    const isIndexable = indexable.includes(page)

    if (!page.title) add({ ...where, severity: 'error', kind: 'title', message: 'No <title>.' })
    else if (page.title.length > 65)
      add({
        ...where,
        severity: 'warning',
        kind: 'title',
        message: `Title is long (${page.title.length} characters; aim for 30–60).`
      })
    else if (page.title.length < 15)
      add({
        ...where,
        severity: 'warning',
        kind: 'title',
        message: `Title is short (${page.title.length} characters).`
      })
    if (isIndexable && duplicateTitles.has(page.title.trim().toLowerCase())) {
      const others = duplicateTitles
        .get(page.title.trim().toLowerCase())!
        .filter((p) => p !== page.path)
      add({
        ...where,
        severity: 'warning',
        kind: 'title',
        message: `Same title as ${others.join(', ')}.`
      })
    }

    if (isIndexable) {
      if (!page.description)
        add({ ...where, severity: 'error', kind: 'description', message: 'No meta description.' })
      else if (page.description.length > 160)
        add({
          ...where,
          severity: 'warning',
          kind: 'description',
          message: `Description is long (${page.description.length} characters; aim for 70–160).`
        })
      else if (page.description.length < 50)
        add({
          ...where,
          severity: 'warning',
          kind: 'description',
          message: `Description is short (${page.description.length} characters).`
        })
      if (duplicateDescriptions.has(page.description.trim().toLowerCase())) {
        const others = duplicateDescriptions
          .get(page.description.trim().toLowerCase())!
          .filter((p) => p !== page.path)
        add({
          ...where,
          severity: 'warning',
          kind: 'description',
          message: `Same description as ${others.join(', ')}.`
        })
      }
      if (page.h1 !== 1)
        add({
          ...where,
          severity: 'warning',
          kind: 'headings',
          message: page.h1 === 0 ? 'No H1 heading.' : `${page.h1} H1 headings (one is best).`
        })
      if (!page.canonical)
        add({ ...where, severity: 'info', kind: 'canonical', message: 'No canonical URL.' })
      else if (site.baseUrl && !page.canonical.startsWith(site.baseUrl))
        add({
          ...where,
          severity: 'warning',
          kind: 'canonical',
          message: `Canonical points elsewhere: ${page.canonical}`
        })
      if (!page.ogImage)
        add({
          ...where,
          severity: 'info',
          kind: 'social',
          message: 'No social image (og:image); shares show no picture.'
        })
      else {
        const path = resolveLink(page.ogImage, page.path, site)?.path
        const meta = path ? ogSizes.get(path) : null
        if (meta && (meta.width! < SOCIAL_MIN.width || meta.height! < SOCIAL_MIN.height))
          add({
            ...where,
            severity: 'warning',
            kind: 'social',
            message: `Social image is small (${meta.width}×${meta.height}); shares show a small card. Use at least 1200×630.`,
            detail: [path!]
          })
        else if (meta && Math.abs(meta.width! / meta.height! - 1.91) > 0.3)
          add({
            ...where,
            severity: 'info',
            kind: 'social',
            message: `Social image is ${meta.width}×${meta.height}; networks crop it to 1.91:1 (e.g. 1200×630).`,
            detail: [path!]
          })
        if (path && (sizes.get(path) ?? 0) > SOCIAL_MAX_BYTES)
          add({
            ...where,
            severity: 'warning',
            kind: 'social',
            message: `Social image is over 5 MB; some networks won't show it.`,
            detail: [path]
          })
      }
    } else if (page.path !== '404.html') {
      add({
        ...where,
        severity: 'info',
        kind: 'indexing',
        message: 'Hidden from search (noindex).'
      })
    }
    if (!page.lang)
      add({
        ...where,
        severity: 'warning',
        kind: 'language',
        message: 'No lang attribute on <html>.'
      })
    // On a site with languages, the language check reports it (and can fix it).
    if (
      !site.languages.length &&
      page.lang &&
      page.ogLocale &&
      !localeMatches(page.ogLocale, page.lang)
    )
      add({
        ...where,
        severity: 'warning',
        kind: 'language',
        message: `og:locale="${page.ogLocale}" doesn’t match <html lang="${page.lang}">: social networks show the page as another language.`
      })

    const noAlt = page.images.filter((image) => image.alt === undefined)
    if (noAlt.length)
      add({
        ...where,
        severity: 'warning',
        kind: 'images',
        message: `${noAlt.length} image${noAlt.length === 1 ? '' : 's'} without alt text.`,
        detail: noAlt.map((i) => i.src).slice(0, 8)
      })
    const unsized = page.images.filter((image) => !image.sized)
    if (unsized.length)
      add({
        ...where,
        severity: 'info',
        kind: 'images',
        message: `${unsized.length} image${unsized.length === 1 ? '' : 's'} without width/height (layout shifts while loading).`,
        detail: unsized.map((i) => i.src).slice(0, 8)
      })
    const big = [
      ...new Set(
        page.images
          .map((i) => resolveLink(i.src, page.path, site)?.path)
          .filter((p): p is string => Boolean(p))
      )
    ].filter((path) => (sizes.get(path) ?? 0) > OVERSIZED)
    if (big.length)
      add({
        ...where,
        severity: 'warning',
        kind: 'images',
        message: `${big.length} large image${big.length === 1 ? '' : 's'} (over ${OVERSIZED / 1024} KB); optimise in Media.`,
        detail: big.map((p) => `${p} · ${Math.round((sizes.get(p) ?? 0) / 1024)} KB`)
      })

    // Files the page loads that aren't in the site (or are kept off it).
    const missing = { image: new Set<string>(), file: new Set<string>() }
    for (const asset of page.assets) {
      if (/^data:/i.test(asset.src) || asset.src.includes('{')) continue
      const target = resolveLink(asset.src, page.path, site)
      if (target && target.path && !fileSet.has(target.path)) missing[asset.type].add(asset.src)
    }
    if (missing.image.size)
      add({
        ...where,
        severity: 'error',
        kind: 'images',
        message: `${missing.image.size} image${missing.image.size === 1 ? '' : 's'} not found: the file isn’t in the site.`,
        detail: [...missing.image].slice(0, 10)
      })
    if (missing.file.size)
      add({
        ...where,
        severity: 'error',
        kind: 'links',
        message: `${missing.file.size} file${missing.file.size === 1 ? '' : 's'} the page loads (styles, scripts, icons) ${missing.file.size === 1 ? 'is' : 'are'} missing.`,
        detail: [...missing.file].slice(0, 10)
      })
    const deadExternal = externalBroken(root, page.links)
    if (deadExternal.length)
      add({
        ...where,
        severity: 'warning',
        kind: 'links',
        message: `${deadExternal.length} link${deadExternal.length === 1 ? '' : 's'} to other sites ${deadExternal.length === 1 ? 'doesn’t' : 'don’t'} work.`,
        detail: deadExternal.slice(0, 10)
      })

    // Links: broken files and missing #anchors.
    const broken: string[] = []
    const missingHere: string[] = []
    for (const href of page.links) {
      const target = resolveLink(href, page.path, site)
      if (!target) continue
      const file = target.path === page.path ? page.path : fileFor(target.path, fileSet)
      if (!file) {
        // Not a page: fine if it's a file of the site (PDF, image, feed…).
        if (!fileSet.has(target.path)) broken.push(href)
        continue
      }
      if (file !== page.path)
        linkedFrom.set(file, (linkedFrom.get(file) ?? new Set()).add(page.path))
      const targetPage = byPath.get(file)
      const hash = decodeURIComponent(target.hash)
      // "#top" always scrolls to the top (HTML spec), with or without such an id.
      if (!hash || hash.toLowerCase() === 'top' || !targetPage || targetPage.ids.has(hash)) continue
      if (file === page.path) {
        // A section of this very page that isn't there. Often a link copied from the home
        // page, where it worked because the section is there.
        const owner = pages.find((p) => p.path !== page.path && p.ids.has(hash))
        missingHere.push(owner ? `${href} → ${owner.url}${href}` : href)
      } else {
        broken.push(href)
      }
    }
    if (missingHere.length)
      add({
        ...where,
        severity: 'error',
        kind: 'links',
        message: `${missingHere.length} link${missingHere.length === 1 ? ' jumps' : 's jump'} to a section this page doesn’t have${
          missingHere.some((m) => m.includes('→'))
            ? '; they probably mean the page shown after the arrow'
            : ''
        }.`,
        detail: [...new Set(missingHere)].slice(0, 10)
      })
    if (broken.length)
      add({
        ...where,
        severity: 'error',
        kind: 'links',
        message: `${broken.length} broken link${broken.length === 1 ? '' : 's'}.`,
        detail: [...new Set(broken)].slice(0, 10)
      })
  }

  // Orphans: pages nothing links to (besides the home page and 404).
  const sitemap = (await readFile(join(root, 'sitemap.xml'), 'utf8').catch(() => '')) as string
  for (const page of indexable) {
    if (page.path === 'index.html' || linkedFrom.has(page.path)) continue
    const inSitemap =
      sitemap.includes(`${page.url}<`) || sitemap.includes(`${site.baseUrl}${page.url}<`)
    add({
      page: page.path,
      severity: inSitemap ? 'info' : 'warning',
      kind: 'links',
      message: inSitemap
        ? 'No page links here (only the sitemap does).'
        : 'No page links here and it isn’t in the sitemap.'
    })
  }

  // The site as a whole: the 404 page and the icon.
  if (!fileSet.has('404.html'))
    add({
      page: 'index.html',
      severity: 'info',
      kind: 'site',
      message: 'No 404 page: a mistyped or old address shows the host’s plain error page.'
    })
  const home = byPath.get('index.html')
  if (home && !fileSet.has('favicon.ico') && !/<link[^>]+rel=["']?[^"'>]*\bicon\b/i.test(home.html))
    add({
      page: 'index.html',
      severity: 'info',
      kind: 'site',
      message: 'No site icon (favicon): browser tabs and search results show a blank icon.'
    })

  issues.push(
    ...(await languageIssues(
      root,
      site,
      pages.map((page) => page.path)
    ))
  )

  const order = { error: 0, warning: 1, info: 2 }
  issues.sort((a, b) => order[a.severity] - order[b.severity] || a.page.localeCompare(b.page))
  const external = externalChecks.get(root)
  return {
    pages: pages.length,
    external: external ? { links: external.results.size, at: external.at } : null,
    issues,
    counts: {
      error: issues.filter((i) => i.severity === 'error').length,
      warning: issues.filter((i) => i.severity === 'warning').length,
      info: issues.filter((i) => i.severity === 'info').length
    }
  }
}

// ---------- Sitemap ----------

function excluded(path: string, patterns: string[]): boolean {
  return patterns
    .map((pattern) => pattern.trim())
    .filter(Boolean)
    .some((pattern) => {
      const regexp = new RegExp(
        '^' +
          pattern
            .replace(/^\/+/, '')
            .replace(/[.+^${}()|[\]\\]/g, '\\$&')
            .replace(/\*\*/g, '§')
            .replace(/\*/g, '[^/]*')
            .replace(/§/g, '.*') +
          '$'
      )
      return regexp.test(path) || regexp.test(urlOfPage(path).replace(/^\//, ''))
    })
}

/** sitemap.xml from every indexable page (not 404, not noindex, not excluded). */
export async function buildSitemap(root: string): Promise<{ xml: string; urls: number }> {
  const site = await getSiteSettings(root)
  const listed = (await readPages(root, site)).filter(
    (page) =>
      !/(^|\/)404\.html$/.test(page.path) &&
      !/noindex/i.test(page.robots) &&
      !excluded(page.path, site.seo.sitemapExclude) &&
      isPublished(site, page.path)
  )
  const listedPaths = new Set(listed.map((page) => page.path))
  // Each URL lists its translations (Google reads hreflang from the sitemap too).
  const translations = await translationsOf(
    root,
    site,
    listed.map((page) => page.path)
  )
  const xmlEscape = (text: string): string => text.replace(/&/g, '&amp;')
  const entries: string[] = []
  for (const page of listed) {
    const modified = (await stat(join(root, page.path))).mtime.toISOString().slice(0, 10)
    const loc = (site.baseUrl || '') + page.url
    const group = translations.get(page.path)
    const links = group
      ? [
          ...Object.entries(group.pages)
            .filter(([, path]) => listedPaths.has(path))
            .map(([code, path]) => [code, path] as const),
          ...(group.pages[rootLanguage(site.languages)?.code ?? '']
            ? [['x-default', group.pages[rootLanguage(site.languages)!.code]] as const]
            : [])
        ].map(
          ([code, path]) =>
            `<xhtml:link rel="alternate" hreflang="${code}" href="${xmlEscape(alternateHref(site, path))}"/>`
        )
      : []
    entries.push(
      `  <url><loc>${xmlEscape(loc)}</loc><lastmod>${modified}</lastmod>${links.join('')}</url>`
    )
  }
  entries.sort()
  const xhtml = entries.some((entry) => entry.includes('<xhtml:link'))
    ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"'
    : ''
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${xhtml}>
${entries.join('\n')}
</urlset>
`
  return { xml, urls: entries.length }
}

/** Whether sitemap.xml exists, what it lists, and whether it matches the pages now. */
export async function sitemapStatus(root: string): Promise<SitemapStatus> {
  const file = join(root, 'sitemap.xml')
  const [current, info, built] = await Promise.all([
    readFile(file, 'utf8').catch(() => null),
    stat(file).catch(() => null),
    buildSitemap(root)
  ])
  return {
    exists: current !== null,
    urls: current === null ? 0 : (current.match(/<loc>/g) ?? []).length,
    modified: info ? info.mtime.toISOString() : null,
    pages: built.urls,
    upToDate: current === built.xml
  }
}

/** After the site address changed: the sitemap's addresses, and its line in robots.txt, follow. */
export async function moveSitemap(root: string, before: string, after: string): Promise<void> {
  const writes: FileWrite[] = []
  const move = async (path: string, lead: RegExp): Promise<void> => {
    const source = await readFile(join(root, path), 'utf8').catch(() => null)
    if (source === null) return
    const content = source.replace(lead, (all, start: string, url: string) =>
      url.startsWith(`${before}/`) ? start + after + url.slice(before.length) : all
    )
    if (content !== source) writes.push({ path, content })
  }
  await move('sitemap.xml', /(<loc>\s*|\shref=")([^<"\s]+)/g)
  // Without an address the line would mean nothing to search engines: it stays as it was.
  if (after) await move('robots.txt', /^(\s*sitemap:\s*)(\S+)/gim)
  if (writes.length) await writeFiles(root, writes, 'SEO: new site address')
}

export async function writeSitemap(root: string): Promise<{ urls: number; changed: boolean }> {
  const { xml, urls } = await buildSitemap(root)
  const current = await readFile(join(root, 'sitemap.xml'), 'utf8').catch(() => null)
  if (current === xml) return { urls, changed: false }
  await writeFiles(root, [{ path: 'sitemap.xml', content: xml }], 'SEO: rebuild sitemap')
  return { urls, changed: true }
}

// ---------- robots.txt ----------

/** robots.txt as it is, or null when the site has none. */
export async function readRobots(root: string): Promise<string | null> {
  return readFile(join(root, 'robots.txt'), 'utf8').catch(() => null)
}

export async function saveRobots(root: string, text: string): Promise<void> {
  const clean = text.replace(/\r\n/g, '\n').replace(/\n*$/, '\n')
  await writeFiles(root, [{ path: 'robots.txt', content: clean }], 'SEO: robots.txt')
}

// ---------- Site identity (structured data on the home page) ----------

export async function siteIdentity(root: string): Promise<SiteIdentity> {
  const home = await readFile(join(root, 'index.html'), 'utf8').catch(() => '')
  const nodes = pageSiteNodes(home)
  // The JSON-LD scripts that describe the site, as they are in the file.
  const code = [
    ...home.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi)
  ]
    .map((match) => match[0])
    .filter((tag) => pageSiteNodes(tag).length > 0)
  const pick = (type: string): Record<string, unknown> | undefined =>
    nodes.find((node) => [node['@type']].flat().includes(type))
  const organization = pick('Organization') ?? pick('LocalBusiness') ?? pick('Corporation')
  const website = pick('WebSite')
  return {
    organization: organization
      ? {
          name: String(organization.name ?? ''),
          url: String(organization.url ?? ''),
          logo:
            typeof organization.logo === 'string'
              ? organization.logo
              : String((organization.logo as { url?: string })?.url ?? '')
        }
      : null,
    website: website ? { name: String(website.name ?? ''), url: String(website.url ?? '') } : null,
    code: code.length ? code.join('\n') : null
  }
}

/**
 * Adds Organization + WebSite structured data to the home page (only when it
 * has none), so search engines know the site's name and logo.
 */
export async function addSiteIdentity(
  root: string,
  identity: { name: string; url: string; logo: string }
): Promise<string> {
  const current = await siteIdentity(root)
  if (current.organization) throw new Error('The home page already describes the organisation.')
  const home = await readFile(join(root, 'index.html'), 'utf8')
  const headEnd = home.search(/<\/head>/i)
  if (headEnd < 0) throw new Error('index.html has no </head>.')
  const tag = identityScript(identity, !current.website)
  await writeFiles(
    root,
    [{ path: 'index.html', content: home.slice(0, headEnd) + tag + '\n' + home.slice(headEnd) }],
    'SEO: site identity'
  )
  return tag
}
