import { diskCache } from './disk-cache'
import { lazyPage } from './html/pages'
import { readFile } from 'fs/promises'
import { join } from 'path'
import { hasDraft } from './drafts'
import { writeFiles, type FileWrite } from './history'
import {
  applyPatches,
  attr,
  attrPatches,
  escapeText,
  parseWithLocations,
  textContent,
  walk,
  type Document,
  type Element,
  type Patch
} from './html/dom'
import { headInsertPatch } from './html/seo'
import { getSiteSettings, saveSiteSettings } from './settings'
import { pageFiles } from './workspace'
import type {
  DetailKey,
  DetailPlace,
  DetailsSave,
  DetailsState,
  SiteDetails,
  SiteSettings
} from '../shared/types'
import { formatHours } from '../shared/details'

/**
 * Site details: the business's name, phone, email, address, opening hours and social links,
 * kept once in site.json and shown wherever the pages have them.
 *
 * Where a page shows one is marked in the page itself: `data-craftpages-detail="phone"` on
 * the element (several keys, space-separated). Places are found by the value they show now
 * (text, `tel:` and `mailto:` links, links to a profile) and marked on the owner's say. When
 * a value changes, every marked place on every page gets the new one, shared part or not:
 * the old value is replaced inside the element's text (so "© 2026 Purple Fox" keeps the rest),
 * and `tel:`, `mailto:` and profile links get their new address. The home page's structured
 * data (LocalBusiness or a more specific type) is written from the same values.
 */

export const DETAIL_ATTR = 'data-craftpages-detail'
const DATA_ATTR = 'data-craftpages-details'

export const EMPTY_DETAILS: SiteDetails = {
  name: '',
  phone: '',
  email: '',
  street: '',
  postalCode: '',
  city: '',
  region: '',
  country: '',
  hours: [],
  hoursText: '',
  socials: [],
  schemaType: '',
  priceRange: ''
}

const TEXT_KEYS: Exclude<DetailKey, 'social'>[] = [
  'name',
  'phone',
  'email',
  'street',
  'postalCode',
  'city',
  'region',
  'country',
  'hours'
]

/**
 * The business node the home page describes (Project settings → Site details), for other
 * structured data to point at: a post's publisher, a service's provider. Null without a
 * schema type, a name or the site's address.
 */
export function businessRef(site: SiteSettings): { '@id': string } | null {
  const details = detailsOf(site)
  return details.schemaType.trim() && details.name.trim() && site.baseUrl
    ? { '@id': `${site.baseUrl.replace(/\/+$/, '')}/#business` }
    : null
}

export const detailsOf = (site: SiteSettings): SiteDetails => ({
  ...EMPTY_DETAILS,
  ...site.details
})

// ---------- Values ----------

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** What a page shows for a detail (hours in its language); '' when there's nothing to show. */
function valueOf(details: SiteDetails, key: Exclude<DetailKey, 'social'>, lang: string): string {
  if (key === 'hours') return details.hoursText.trim() || formatHours(details.hours, lang)
  return details[key].trim()
}

const digits = (value: string): string => value.replace(/\D/g, '')

/** The tel: address of a phone number as people write it ("+39 06 1234" → tel:+39061234). */
const telOf = (phone: string): string =>
  `tel:${phone.trim().startsWith('+') ? '+' : ''}${digits(phone)}`

/** A profile address compared loosely: no scheme, www, trailing slash or query. */
const profileKey = (url: string): string =>
  url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')

const hostOf = (url: string): string => profileKey(url).split('/')[0]

const SOCIAL_HOSTS =
  /^(facebook\.com|fb\.com|instagram\.com|x\.com|twitter\.com|linkedin\.com|youtube\.com|tiktok\.com|pinterest\.[a-z.]+|threads\.net|bsky\.app|github\.com|behance\.net|dribbble\.com|vimeo\.com|tripadvisor\.[a-z.]+|yelp\.[a-z.]+|t\.me|wa\.me|mastodon\.[a-z.]+)$/

const normalizeText = (value: string): string => value.replace(/\s+/g, ' ').trim()

const keysOf = (element: Element): DetailKey[] =>
  ((attr(element, DETAIL_ATTR) ?? '').split(/\s+/).filter(Boolean) as DetailKey[]) ?? []

// ---------- Pages ----------

interface Page {
  path: string
  source: string
  document: Document
  lang: string
}

async function readPages(root: string, site: SiteSettings): Promise<Page[]> {
  const pages: Page[] = []
  for (const file of await pageFiles(root, site)) {
    const source = await readFile(join(root, file.path), 'utf8').catch(() => null)
    if (source === null) continue
    // The document is parsed when used, and only the last few are kept (large sites).
    const lang = /<html\b[^>]*\blang\s*=\s*["']?([^"'\s>]+)/i.exec(source)?.[1] ?? ''
    pages.push(lazyPage(file.path, source, { lang: lang || site.locale }))
  }
  return pages
}

/** Elements of the body worth looking in (not scripts, styles or the head). */
function bodyElements(document: Document, visit: (element: Element) => void): void {
  walk(document, (element) => {
    if (['head', 'script', 'style', 'template', 'noscript', 'svg'].includes(element.tagName))
      return false
    if (attr(element, 'data-craftpages-languages') !== undefined) return false
    visit(element)
    return true
  })
}

/** Its own text (not its children's), whitespace collapsed. */
const ownText = (element: Element): string =>
  normalizeText(
    element.childNodes
      .filter((node) => node.nodeName === '#text')
      .map((node) => (node as unknown as { value: string }).value)
      .join(' ')
  )

const clip = (text: string): string => {
  const clean = normalizeText(text)
  return clean.length > 80 ? `${clean.slice(0, 79)}…` : clean
}

/** The places in a page that show a detail: marked ones, and ones found by the value. */
function placesIn(page: Page, details: SiteDetails): (DetailPlace & { element: Element })[] {
  const found: (DetailPlace & { element: Element })[] = []
  const socials = new Set(details.socials.map(profileKey).filter(Boolean))
  const values = new Map(
    TEXT_KEYS.map((key) => [key, valueOf(details, key, page.lang)] as const).filter(
      ([, value]) => value.length >= 2
    )
  )
  const markedWithin = new Map<DetailKey, Set<Element>>()
  bodyElements(page.document, (element) => {
    const marked = keysOf(element)
    for (const key of marked) {
      found.push({ key, page: page.path, text: clip(textContent(element)), marked: true, element })
      markedWithin.set(key, (markedWithin.get(key) ?? new Set()).add(element))
    }
    // Found by value, unless it (or an element around it) is marked for that already.
    const inside = (key: DetailKey): boolean => {
      for (
        let node: Element | null = element;
        node && 'tagName' in node;
        node = node.parentNode as Element
      )
        if (markedWithin.get(key)?.has(node)) return true
      return false
    }
    const add = (key: DetailKey): void => {
      if (!inside(key) && !found.some((f) => f.element === element && f.key === key))
        found.push({
          key,
          page: page.path,
          text: clip(textContent(element)),
          marked: false,
          element
        })
    }
    const href = attr(element, 'href') ?? ''
    if (element.tagName === 'a') {
      const phone = values.get('phone')
      if (phone && /^tel:/i.test(href) && digits(href).endsWith(digits(phone).slice(-8)))
        add('phone')
      const email = values.get('email')
      if (
        email &&
        /^mailto:/i.test(href) &&
        href.slice(7).split('?')[0].toLowerCase() === email.toLowerCase()
      )
        add('email')
      if (socials.has(profileKey(href))) add('social')
    }
    const text = ownText(element)
    if (!text) return
    for (const [key, value] of values) {
      if (text.includes(normalizeText(value))) add(key)
    }
  })
  return found
}

/** By page: its places and detected values, for the details and page as they were. */
const stateCache = diskCache<{
  size: number
  key: string
  places: DetailPlace[]
  detected: Partial<SiteDetails>
}>('site-details')

export async function detailsState(root: string): Promise<DetailsState> {
  const site = await getSiteSettings(root)
  const details = detailsOf(site)
  const pages = await readPages(root, site)
  const cache = await stateCache.entries(root)
  // A page is looked at again only when it, or the saved details, changed.
  const files = new Map((await pageFiles(root, site)).map((file) => [file.path, file]))
  const detailsKey = JSON.stringify(details)
  const byPage = new Map<string, { places: DetailPlace[]; detected: Partial<SiteDetails> }>()
  let dirty = false
  for (const page of pages) {
    const file = files.get(page.path)
    const key = `${file?.modified ?? 0}\0${page.lang}\0${detailsKey}`
    const cached = cache.get(page.path)
    if (cached && cached.size === page.source.length && cached.key === key) {
      byPage.set(page.path, cached)
      continue
    }
    const entry = {
      size: page.source.length,
      key,
      places: placesIn(page, details).map(
        (place): DetailPlace => ({
          key: place.key,
          page: place.page,
          text: place.text,
          marked: place.marked
        })
      ),
      detected: detectIn(page)
    }
    cache.set(page.path, entry)
    byPage.set(page.path, entry)
    dirty = true
  }
  if (dirty) stateCache.changed(root)
  const home = pages.find((page) => page.path === 'index.html')
  const ordered = [...pages].sort(
    (a, b) => Number(b.path === 'index.html') - Number(a.path === 'index.html')
  )
  return {
    details,
    detected: mergeDetected(
      ordered.map((page) => byPage.get(page.path)!.detected),
      site
    ),
    places: pages.flatMap((page) => byPage.get(page.path)!.places),
    structuredData: home ? (ownStructuredData(home.source)?.text ?? null) : null
  }
}

// ---------- Detecting ----------

/** An element's text by line: <br>, block elements and line breaks split it. */
function linesOf(element: Element): string[] {
  let text = ''
  const visit = (node: Element): void => {
    for (const child of node.childNodes) {
      if (child.nodeName === '#text') text += (child as unknown as { value: string }).value
      else if ('tagName' in child) {
        if (child.tagName === 'br') text += '\n'
        else {
          const block = ['p', 'div', 'span', 'li'].includes(child.tagName)
          if (block) text += '\n'
          visit(child)
          if (block) text += '\n'
        }
      }
    }
  }
  visit(element)
  return text.split('\n')
}

/**
 * Postal codes as addresses write them: 3011 AB (NL), SW1A 1AA (UK), K1A 0B1 (CA), 114 55 (SE),
 * 10115, 90210-1234, NL-3011, 1010.
 */
const POSTAL_CODE =
  /\d{4} ?[A-Z]{2}(?![A-Za-z])|[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}(?![A-Za-z])|[A-Z]\d[A-Z] ?\d[A-Z]\d|\d{3} \d{2}|\d{5}-\d{4}|[A-Z]{0,2}-?\d{4,6}[A-Z]{0,2}/

/** Values one page shows: the first of each (the home page's win, see detailsState). */
function detectIn(page: Page): Partial<SiteDetails> {
  const found: Partial<SiteDetails> = {}
  const socials: string[] = []
  {
    walk(page.document, (element) => {
      if (element.tagName === 'meta' && attr(element, 'property') === 'og:site_name') {
        const value = normalizeText(attr(element, 'content') ?? '')
        if (value && !found.name) found.name = value
      }
      return element.tagName === 'html' || element.tagName === 'head'
    })
    bodyElements(page.document, (element) => {
      const href = (attr(element, 'href') ?? '').trim()
      if (element.tagName === 'a' && /^tel:/i.test(href) && !found.phone) {
        const text = normalizeText(textContent(element))
        found.phone = digits(text).length >= 6 ? text : href.slice(4)
      }
      if (element.tagName === 'a' && /^mailto:/i.test(href) && !found.email)
        found.email = decodeURIComponent(href.slice(7).split('?')[0])
      if (
        element.tagName === 'a' &&
        /^https?:\/\//i.test(href) &&
        SOCIAL_HOSTS.test(hostOf(href))
      ) {
        const path = profileKey(href).split('/').slice(1)
        // A profile, not a share button (facebook.com/sharer…) or the network's home page.
        if (
          path[0] &&
          !/share|intent|sharer/i.test(href) &&
          !socials.some((s) => profileKey(s) === profileKey(href))
        )
          socials.push(href)
      }
      if (element.tagName === 'address' && !found.street) {
        const lines = linesOf(element)
          .map(normalizeText)
          .filter((line) => line && !/@|tel|\+?\d[\d\s]{7,}/i.test(line))
        const joined = lines.join(', ')
        const match = joined.match(
          new RegExp(`^(.+?),\\s*(${POSTAL_CODE.source})\\s+([^,]+)(?:,\\s*(.+))?$`)
        )
        if (match) {
          found.street = match[1]
          found.postalCode = match[2]
          found.city = match[3]
          if (match[4]) found.country = match[4]
        } else if (joined) found.street = joined
      }
    })
  }
  if (socials.length) found.socials = socials
  return found
}

/** What the pages show, the home page first: the first value of each detail wins. */
function mergeDetected(parts: Partial<SiteDetails>[], site: SiteSettings): Partial<SiteDetails> {
  const found: Partial<SiteDetails> = {}
  const socials: string[] = []
  for (const part of parts) {
    for (const [key, value] of Object.entries(part) as [keyof SiteDetails, never][])
      if (key !== 'socials' && found[key] === undefined) found[key] = value
    for (const href of part.socials ?? [])
      if (!socials.some((s) => profileKey(s) === profileKey(href))) socials.push(href)
  }
  if (!found.name && site.siteName) found.name = site.siteName
  if (socials.length) found.socials = socials
  return found
}

// ---------- Marking ----------

/** Marks the places that show these details (by their saved values), in one revertable save. */
export async function markDetails(root: string, keys: DetailKey[]): Promise<DetailsSave> {
  const site = await getSiteSettings(root)
  const details = detailsOf(site)
  const writes: FileWrite[] = []
  const skipped: string[] = []
  for (const page of await readPages(root, site)) {
    const places = placesIn(page, details).filter(
      (place) => !place.marked && keys.includes(place.key)
    )
    if (!places.length) continue
    if (hasDraft(page.path)) {
      skipped.push(page.path)
      continue
    }
    const byElement = new Map<Element, DetailKey[]>()
    for (const place of places)
      byElement.set(place.element, [...(byElement.get(place.element) ?? []), place.key])
    const patches: Patch[] = []
    for (const [element, add] of byElement) {
      const value = [...new Set([...keysOf(element), ...add])].join(' ')
      patches.push(...attrPatches(page.source, element, { [DETAIL_ATTR]: value }))
    }
    writes.push({ path: page.path, content: applyPatches(page.source, patches) })
  }
  const historyId = writes.length
    ? await writeFiles(root, writes, 'Site details: places marked')
    : null
  return { details, pages: writes.map((w) => w.path), skipped, historyId }
}

/** Takes the mark for one detail off every page; the text stays as it is. */
export async function unmarkDetail(root: string, key: DetailKey): Promise<DetailsSave> {
  const site = await getSiteSettings(root)
  const writes: FileWrite[] = []
  const skipped: string[] = []
  for (const page of await readPages(root, site)) {
    const patches: Patch[] = []
    bodyElements(page.document, (element) => {
      const keys = keysOf(element)
      if (!keys.includes(key)) return
      const rest = keys.filter((k) => k !== key)
      patches.push(
        ...attrPatches(page.source, element, { [DETAIL_ATTR]: rest.length ? rest.join(' ') : null })
      )
    })
    if (!patches.length) continue
    if (hasDraft(page.path)) {
      skipped.push(page.path)
      continue
    }
    writes.push({ path: page.path, content: applyPatches(page.source, patches) })
  }
  const historyId = writes.length
    ? await writeFiles(root, writes, 'Site details: marks removed')
    : null
  return { details: detailsOf(site), pages: writes.map((w) => w.path), skipped, historyId }
}

// ---------- Updating pages ----------

type TextNode = {
  nodeName: '#text'
  value: string
  sourceCodeLocation?: { startOffset: number; endOffset: number } | null
}

function textNodes(element: Element): TextNode[] {
  const out: TextNode[] = []
  const visit = (node: Element): void => {
    for (const child of node.childNodes) {
      if (child.nodeName === '#text') out.push(child as unknown as TextNode)
      else if ('tagName' in child && !['script', 'style'].includes(child.tagName)) visit(child)
    }
  }
  visit(element)
  return out
}

/** A page with every marked place showing the new values (unchanged if none changed). */
export function updatedForDetails(
  source: string,
  lang: string,
  before: SiteDetails,
  after: SiteDetails
): string {
  if (!source.includes(DETAIL_ATTR)) return source
  const document = parseWithLocations(source)
  /** Per text node: the replacements to make in it. */
  const nodeEdits = new Map<TextNode, [string, string][]>()
  const patches: Patch[] = []
  bodyElements(document, (element) => {
    const keys = keysOf(element)
    if (!keys.length) return
    const attrs: Record<string, string> = {}
    for (const key of keys) {
      if (key === 'social') {
        // The new address of the same network, when there's one.
        const href = attr(element, 'href')
        if (!href) continue
        const was = before.socials.find((url) => profileKey(url) === profileKey(href))
        const host = hostOf(was ?? href)
        const next = after.socials.find((url) => hostOf(url) === host)
        if (next && profileKey(next) !== profileKey(href)) attrs.href = next.trim()
        continue
      }
      const old = valueOf(before, key, lang)
      const next = valueOf(after, key, lang)
      if (old === next || !next) continue
      const href = attr(element, 'href') ?? ''
      if (element.tagName === 'a' && key === 'phone' && /^tel:/i.test(href))
        attrs.href = telOf(next)
      if (element.tagName === 'a' && key === 'email' && /^mailto:/i.test(href))
        attrs.href = `mailto:${next}${href.includes('?') ? href.slice(href.indexOf('?')) : ''}`
      const nodes = textNodes(element)
      const holding = old ? nodes.filter((node) => node.value.includes(old)) : []
      if (holding.length) {
        for (const node of holding)
          nodeEdits.set(node, [...(nodeEdits.get(node) ?? []), [old, next]])
      } else if (!element.childNodes.some((node) => 'tagName' in node) && nodes.length) {
        // Written differently than before (or before the value was saved): the whole text.
        const node = nodes[0]
        const text = node.value
        const lead = text.match(/^\s*/)![0]
        const tail = text.match(/\s*$/)![0]
        nodeEdits.set(node, [[text, `${lead}${next}${tail}`]])
        for (const extra of nodes.slice(1)) nodeEdits.set(extra, [[extra.value, '']])
      }
    }
    if (Object.keys(attrs).length) patches.push(...attrPatches(source, element, attrs))
  })
  for (const [node, edits] of nodeEdits) {
    const location = node.sourceCodeLocation
    if (!location) continue
    const raw = source.slice(location.startOffset, location.endOffset)
    // As written when possible (entities kept); else the node's text escaped again.
    let text = raw
    let plain = true
    for (const [from, to] of edits) {
      if (from && text.includes(escapeText(from)))
        text = text.split(escapeText(from)).join(escapeText(to))
      else plain = false
    }
    if (!plain) {
      let value = node.value
      for (const [from, to] of edits) value = from === value ? to : value.split(from).join(to)
      text = escapeText(value)
    }
    if (text !== raw) patches.push({ start: location.startOffset, end: location.endOffset, text })
  }
  return patches.length ? applyPatches(source, patches) : source
}

// ---------- Structured data ----------

/** The home page's JSON-LD written from these details, or null for none. */
export function structuredData(details: SiteDetails, site: SiteSettings): string | null {
  const type = details.schemaType.trim()
  if (!type || !details.name.trim()) return null
  const url = (site.baseUrl || '').replace(/\/+$/, '') + '/'
  const address = {
    streetAddress: details.street,
    postalCode: details.postalCode,
    addressLocality: details.city,
    addressRegion: details.region,
    addressCountry: details.country
  }
  const hasAddress = Object.values(address).some((value) => value.trim())
  const hours = details.hours.filter((row) => row.days.length && row.opens && row.closes)
  const node: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': type,
    ...(site.baseUrl ? { '@id': `${url}#business`, url } : {}),
    name: details.name.trim(),
    ...(details.phone.trim() ? { telephone: details.phone.trim() } : {}),
    ...(details.email.trim() ? { email: details.email.trim() } : {}),
    ...(hasAddress
      ? {
          address: {
            '@type': 'PostalAddress',
            ...Object.fromEntries(
              Object.entries(address)
                .map(([key, value]) => [key, value.trim()])
                .filter(([, value]) => value)
            )
          }
        }
      : {}),
    ...(hours.length
      ? {
          openingHoursSpecification: hours.map((row) => ({
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: [...new Set(row.days)].sort((a, b) => a - b).map((day) => DAY_NAMES[day]),
            opens: row.opens,
            closes: row.closes
          }))
        }
      : {}),
    ...(details.priceRange.trim() ? { priceRange: details.priceRange.trim() } : {}),
    ...(details.socials.length ? { sameAs: details.socials.map((s) => s.trim()) } : {})
  }
  const json = JSON.stringify(node, null, 2).replace(/</g, '\\u003c')
  return `<script type="application/ld+json" ${DATA_ATTR}>\n${json}\n</script>`
}

/** The details' own JSON-LD script in a page, where it is. */
function ownStructuredData(source: string): { start: number; end: number; text: string } | null {
  const match = new RegExp(
    `<script\\b[^>]*\\b${DATA_ATTR}\\b[^>]*>[\\s\\S]*?<\\/script>`,
    'i'
  ).exec(source)
  return match ? { start: match.index, end: match.index + match[0].length, text: match[0] } : null
}

/** index.html with the structured data as the details say (added, replaced or removed). */
function withStructuredData(source: string, tag: string | null): string {
  const current = ownStructuredData(source)
  if (current) {
    if (current.text === tag) return source
    // Removed with its line.
    const lineStart = source.lastIndexOf('\n', current.start - 1) + 1
    const own = !tag && /^[ \t]*$/.test(source.slice(lineStart, current.start))
    const end = own && source[current.end] === '\n' ? current.end + 1 : current.end
    return source.slice(0, own ? lineStart : current.start) + (tag ?? '') + source.slice(end)
  }
  if (!tag) return source
  const document = parseWithLocations(source)
  let head: Element | null = null
  walk(document, (element) => {
    if (element.tagName === 'head') head = element
    return element.tagName === 'html'
  })
  if (!head) return source
  return applyPatches(source, [headInsertPatch(source, head, tag.split('\n'))])
}

// ---------- Saving ----------

function cleanDetails(input: SiteDetails): SiteDetails {
  const details: SiteDetails = { ...EMPTY_DETAILS, ...input }
  for (const key of [
    'name',
    'phone',
    'email',
    'street',
    'postalCode',
    'city',
    'region',
    'country',
    'hoursText',
    'schemaType',
    'priceRange'
  ] as const)
    details[key] = String(details[key] ?? '').trim()
  if (details.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email))
    throw new Error(`“${details.email}” isn’t an email address.`)
  details.socials = [
    ...new Set(
      (details.socials ?? [])
        .map((url) => url.trim())
        .filter(Boolean)
        .map((url) => (/^https?:\/\//i.test(url) ? url : `https://${url}`))
    )
  ]
  const time = /^([01]\d|2[0-3]):[0-5]\d$/
  details.hours = (details.hours ?? [])
    .map((row) => ({
      days: [...new Set(row.days.filter((day) => day >= 0 && day <= 6))].sort((a, b) => a - b),
      opens: row.opens.trim(),
      closes: row.closes.trim()
    }))
    .filter((row) => row.days.length)
  for (const row of details.hours)
    if (!time.test(row.opens) || !time.test(row.closes))
      throw new Error('Opening hours need times like 09:00 and 18:30.')
  return details
}

/**
 * Saves the details, then brings every marked place and the home page's structured data in
 * line with them, in one revertable save. Pages with unsaved edits wait (and are listed).
 */
export async function saveDetails(root: string, input: SiteDetails): Promise<DetailsSave> {
  const site = await getSiteSettings(root)
  const before = detailsOf(site)
  const after = cleanDetails(input)
  const writes: FileWrite[] = []
  const skipped: string[] = []
  const tag = structuredData(after, site)
  for (const page of await readPages(root, site)) {
    let next = updatedForDetails(page.source, page.lang, before, after)
    if (page.path === 'index.html') next = withStructuredData(next, tag)
    if (next === page.source) continue
    if (hasDraft(page.path)) {
      skipped.push(page.path)
      continue
    }
    writes.push({ path: page.path, content: next })
  }
  // The settings first: a failed write leaves pages to update, never values lost.
  await saveSiteSettings(root, { details: after })
  const historyId = writes.length ? await writeFiles(root, writes, 'Site details') : null
  return { details: after, pages: writes.map((w) => w.path), skipped, historyId }
}
