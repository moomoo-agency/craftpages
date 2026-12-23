import { mkdir, readdir, readFile, unlink, writeFile } from 'fs/promises'
import { join, posix } from 'path'
import { parseFragment } from 'parse5'
import {
  applyPatches,
  attr,
  attrPatches,
  children,
  escapeAttr,
  escapeText,
  find,
  isElement,
  parseWithLocations,
  textContent,
  walk,
  type Document,
  type Element,
  type Patch
} from './html/dom'
import { bodyOf, follow, locatorOf, pathFrom, resolveLocator } from './html/locator'
import { analyze, PHRASING, sanitizeItem } from './html/instrument'
import { numberedElements } from './html/spots'
import {
  contains,
  finishPage,
  imageRemoval,
  pageSiteNodes,
  relocate,
  textHolder
} from './blog-render'
import {
  COLLECTIONS_BLOCK,
  htaccessWrite,
  languageLayout,
  readRedirects,
  titleOf,
  writeRedirects
} from './blog-generate'
import { analyze as analyzeLanguages, type Analysis } from './languages'
import { fileFor, resolveLink, urlOfPage } from './site-paths'
import { defaultOgLocale, languageOfPath, rootLanguage } from '../shared/languages'
import {
  canTranslate,
  isTranslated,
  slugIn,
  translatable,
  valueKey as originalKey,
  valuesIn,
  wordsOf
} from '../shared/collection-languages'
import { hasDraft } from './drafts'
import { writeFiles, type FileWrite } from './history'
import { APP_DIR, getSiteSettings, saveSiteSettings } from './settings'
import { isPublished, pagePattern } from './deploy/exclude'
import { listFiles, resolveInWorkspace } from './workspace'
import { writeSitemap } from './seo-site'
import { businessRef } from './site-details'
import { SCHEMA_PROPS } from '../shared/collection-schema'
import { refreshSearch, searchOnDesigns } from './search-site'
import { addressOfFile, fileOfPath, normalizePath, slugify } from '../shared/blog-urls'
import type {
  Collection,
  CollectionEntry,
  CollectionField,
  CollectionFieldType,
  CollectionGenerate,
  CollectionList,
  CollectionSummary,
  CollectionUpdate,
  CardSlot,
  CollectionSchema,
  SchemaKind,
  SingleBinding,
  ListMatch,
  SourceRead,
  EntryStatus,
  EntryTranslation,
  CollectionLanguages,
  CollectionTranslationUpdate,
  ElementLocator,
  EntryPages,
  FieldValue,
  ImageValue,
  ListInspection,
  SiteSettings
} from '../shared/types'

/**
 * Collections: sets of entries with fields (team members, products, services), stored in
 * `.sitecms/collections/<id>.json` and shown on pages the way the blog shows posts.
 *
 * - A list on a page (cards, team members: what the page editor already finds as a
 *   repeating list) becomes a collection: fields are read from its items, every item
 *   becomes an entry, and the list's container is marked `data-craftpages-collection`.
 *   From then on the list's inside is written from the entries, each one filled into a
 *   copy of the first card. Everything else on the page stays byte for byte.
 * - Entry pages (optional): one page per published entry, made from a page of the site
 *   whose parts were pointed at, like the blog's post layout. They carry
 *   `<meta name="craftpages:collection">`, so the generator knows which files are its own
 *   and never overwrites anything else. Moved or removed entries get 301s in a managed
 *   block of _redirects (and .htaccess for server publishing).
 */

export const COLLECTION_ATTR = 'data-craftpages-collection'
const COLLECTION_META = 'craftpages:collection'
const ENTRY_META = 'craftpages:entry'

const dir = (root: string): string => join(root, APP_DIR, 'collections')
const fileOf = (root: string, id: string): string => join(dir(root), `${id}.json`)

const isId = (id: string): boolean => /^[a-z0-9][a-z0-9-]{0,62}$/.test(id)

export async function readCollection(root: string, id: string): Promise<Collection> {
  if (!isId(id)) throw new Error('Unknown collection.')
  try {
    return JSON.parse(await readFile(fileOf(root, id), 'utf8')) as Collection
  } catch {
    throw new Error('This collection no longer exists.')
  }
}

export async function readCollections(root: string): Promise<Collection[]> {
  let names: string[] = []
  try {
    names = await readdir(dir(root))
  } catch {
    return []
  }
  const all: Collection[] = []
  for (const name of names.filter((n) => n.endsWith('.json')).sort()) {
    try {
      all.push(JSON.parse(await readFile(join(dir(root), name), 'utf8')) as Collection)
    } catch {
      // A broken file: left for the owner to fix or restore.
    }
  }
  return all.sort((a, b) => a.created.localeCompare(b.created))
}

export async function writeCollection(root: string, collection: Collection): Promise<void> {
  await mkdir(dir(root), { recursive: true })
  await writeFile(fileOf(root, collection.id), JSON.stringify(collection, null, 2))
}

export function summaryOf(collection: Collection): CollectionSummary {
  return {
    id: collection.id,
    name: collection.name,
    entries: collection.entries.length,
    published: collection.entries.filter((entry) => entry.status === 'published').length,
    pages: [...new Set(collection.lists.map((list) => list.page))],
    entryPages: Boolean(collection.entryPages),
    source: collection.source?.path ?? null
  }
}

// ---------- Reading a list ----------

const TEXT_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li', 'a', 'button', 'span', 'figcaption', 'td',
  'th', 'blockquote', 'label', 'dt', 'dd', 'small', 'strong', 'em', 'b', 'summary', 'caption',
  'legend', 'cite', 'time', 'div'
]) // prettier-ignore

function onlyPhrasing(element: Element): boolean {
  return element.childNodes.every(
    (child) => !isElement(child) || (PHRASING.has(child.tagName) && onlyPhrasing(child))
  )
}

const ownText = (element: Element): boolean =>
  element.childNodes.some(
    (child) => child.nodeName === '#text' && (child as unknown as { value: string }).value.trim()
  )

/**
 * Text a field can hold: an element with text and nothing but inline markup inside. Parts
 * side by side with no text of their own between them ("<span>Pricing</span> <span>2025
 * </span>") are separate fields.
 */
const holdsText = (element: Element): boolean =>
  TEXT_TAGS.has(element.tagName) &&
  Boolean(element.sourceCodeLocation?.startTag && element.sourceCodeLocation.endTag) &&
  textContent(element).trim() !== '' &&
  onlyPhrasing(element) &&
  (ownText(element) || children(element).length <= 1)

/** A bulleted list of plain items ("What you get"): one field, one item per line. */
const holdsLines = (element: Element): boolean => {
  if (element.tagName !== 'ul' && element.tagName !== 'ol') return false
  const items = children(element)
  return (
    items.length > 0 &&
    items.every((li) => li.tagName === 'li' && (holdsText(li) || textContent(li).trim() === ''))
  )
}

const innerOf = (source: string, element: Element): string => {
  const location = element.sourceCodeLocation!
  return source.slice(location.startTag!.endOffset, location.endTag!.startOffset)
}

const outerOf = (source: string, element: Element): string => {
  const location = element.sourceCodeLocation!
  return source.slice(location.startOffset, location.endOffset)
}

const plain = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** Inline HTML of an element, or its plain text when there's no markup worth keeping. */
function textValue(source: string, element: Element): { value: string; rich: boolean } {
  const holder = textHolder(element)
  const rich = children(holder).some((child) => child.tagName !== 'span' || attr(child, 'class'))
  return rich
    ? { value: innerOf(source, holder).trim(), rich: true }
    : { value: plain(textContent(holder)), rich: false }
}

interface Candidate {
  type: CollectionFieldType
  path: number[]
  element: Element
}

/** The parts of one item that can vary: text, lists, images and links. */
function candidatesOf(item: Element): Candidate[] {
  const found: Candidate[] = []
  const visit = (element: Element): void => {
    const path = pathFrom(item, element) ?? []
    if (element.tagName === 'img') {
      found.push({ type: 'image', path, element })
      return
    }
    if (holdsLines(element)) {
      found.push({ type: 'list', path, element })
      return
    }
    if (element.tagName === 'a' && attr(element, 'href') !== undefined)
      found.push({ type: 'link', path, element })
    if (holdsText(element)) {
      found.push({ type: 'text', path, element })
      // A heading's link ("<h3><a href>Title</a></h3>") is a part of its own.
      walk(element, (inner) => {
        if (inner !== element && inner.tagName === 'a' && attr(inner, 'href') !== undefined)
          found.push({ type: 'link', path: pathFrom(item, inner) ?? [], element: inner })
        return true
      })
      return
    }
    if (/^(svg|script|style|template|picture|video|iframe|form)$/.test(element.tagName)) {
      const img = element.tagName === 'picture' && find(element, (e) => e.tagName === 'img')
      if (img) found.push({ type: 'image', path: pathFrom(item, img) ?? [], element: img })
      return
    }
    children(element).forEach(visit)
  }
  visit(item)
  return found
}

/**
 * An address from the page made root-absolute ("img/a.jpg" on /team/ → "/team/img/a.jpg"),
 * so a value works on every page it's shown on, entry pages in other folders included.
 */
export function rootAbsolute(url: string, page: string): string {
  const value = url.trim()
  if (!value || /^([a-z][a-z0-9+.-]*:|\/|#|\?)/i.test(value)) return value
  return posix.normalize(posix.join(posix.dirname('/' + page), value))
}

function readValue(
  source: string,
  candidate: Candidate,
  element: Element | null,
  page: string
): FieldValue {
  if (!element) return candidate.type === 'image' ? { src: '', alt: '' } : ''
  if (candidate.type === 'image') {
    const img = element.tagName === 'img' ? element : find(element, (e) => e.tagName === 'img')
    return {
      src: rootAbsolute((img && attr(img, 'src')) ?? '', page),
      alt: (img && attr(img, 'alt')) ?? ''
    }
  }
  if (candidate.type === 'link') return rootAbsolute(attr(element, 'href') ?? '', page)
  if (candidate.type === 'list') {
    if (!holdsLines(element)) return holdsText(element) ? textValue(source, element).value : ''
    return children(element)
      .map((li) => (holdsText(li) ? textValue(source, li).value : ''))
      .filter(Boolean)
      .join('\n')
  }
  return holdsText(element) ? textValue(source, element).value : plain(textContent(element))
}

const valueKey = (value: FieldValue): string =>
  typeof value === 'string' ? value : `${value.src}|${value.alt}`

const humanize = (name: string): string => {
  const words = name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .trim()
    .toLowerCase()
  return words ? words[0].toUpperCase() + words.slice(1) : ''
}

/** Classes that say what a part looks like or does, not what it holds. */
const GENERIC =
  /^(btn|button|link|cta|card|item|wrap|wrapper|inner|content|container|box|body|media|thumb|figure|image|img|icon|text|title|heading|primary|secondary|small|large|block|tonal|outline|muted|lead-in)$/

/** A class that names the part ("team-card__role" → "role"), not its look. */
function nameFromClass(element: Element): string | null {
  for (const name of (attr(element, 'class') ?? '').split(/\s+/).filter(Boolean)) {
    if (/^(badge|tag|pill|chip)(\b|-|_|$)/.test(name)) return 'Category'
    const part = name.split(/__|--/).filter(Boolean).pop() ?? name
    if (/^(is|has|js|u|text|font|mt|mb|my|mx|px|py|p|m|w|h|flex|grid|col|row)(-|$)/.test(part))
      continue
    if (/^(sm|md|lg|xl|[0-9])/.test(part) || part.length < 3) continue
    if (GENERIC.test(part)) continue
    return humanize(part)
  }
  return null
}

const BY_TYPE: Record<CollectionFieldType, string> = {
  text: 'Text',
  longtext: 'Story',
  richtext: 'Text',
  image: 'Image',
  link: 'Link',
  number: 'Number',
  date: 'Date',
  list: 'List'
}

const previousElement = (element: Element): Element | null => {
  const siblings = children(element.parentNode as Element)
  const at = siblings.indexOf(element)
  return at > 0 ? siblings[at - 1] : null
}

const ancestor = (element: Element, tag: string, stop: Element): Element | null => {
  for (let node = element.parentNode as Element | null; node && node !== stop;) {
    if (node.tagName === tag) return node
    node = node.parentNode as Element | null
  }
  return null
}

/** Whether the element at this path reads the same in every item (a label in the design). */
function constantText(items: Element[], path: number[]): string | null {
  const texts = items.map((item) => {
    const element = follow(item, path)
    return element ? plain(textContent(element)) : null
  })
  return texts[0] && texts.every((text) => text === texts[0]) ? texts[0] : null
}

interface LabelContext {
  item: Element
  items: Element[]
  headings: { first: boolean }
  names: { first: boolean }
}

function labelOf(candidate: Candidate, ctx: LabelContext): string {
  const { element } = candidate
  // Facts in a definition list: a value is named by its term ("Fee"), when the term is part
  // of the design; terms and values that both vary are numbered ("Metric 1", "Metric 1 value").
  if (element.tagName === 'dt' || element.tagName === 'dd') {
    const dl = ancestor(element, 'dl', ctx.item)
    const term = element.tagName === 'dd' ? previousElement(element) : element
    if (element.tagName === 'dd' && term?.tagName === 'dt') {
      const fixed = constantText(ctx.items, pathFrom(ctx.item, term) ?? [])
      if (fixed) return humanize(fixed) || fixed
    }
    if (dl && term) {
      const terms: Element[] = []
      walk(dl, (e) => {
        if (e.tagName === 'dt') terms.push(e)
        return true
      })
      const group = nameFromClass(dl) ?? 'Fact'
      const n = terms.indexOf(term) + 1
      return element.tagName === 'dt' ? `${group} ${n}` : `${group} ${n} value`
    }
  }
  // A bulleted list is named by the heading just before it ("What you get").
  if (candidate.type === 'list') {
    const before = previousElement(element)
    if (before && /^h[1-6]$/.test(before.tagName)) {
      const fixed = constantText(ctx.items, pathFrom(ctx.item, before) ?? [])
      if (fixed) return fixed
    }
    return nameFromClass(element) ?? 'List'
  }
  const own = nameFromClass(element)
  if (own && candidate.type !== 'link') return own
  if (candidate.type === 'link') return own ? `${own} link` : 'Link'
  if (/^h[1-6]$/.test(element.tagName)) {
    if (ctx.headings.first) {
      ctx.headings.first = false
      return 'Title'
    }
    return 'Subtitle'
  }
  if (/^(strong|b|cite)$/.test(element.tagName) && ctx.names.first && ctx.headings.first) {
    ctx.names.first = false
    return 'Name'
  }
  if (element.tagName === 'time') return 'Date'
  if (element.tagName === 'p' || element.tagName === 'blockquote') return 'Description'
  return BY_TYPE[candidate.type]
}

const keyOf = (label: string, taken: Set<string>): string => {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'field'
  let key = base
  for (let n = 2; taken.has(key); n++) key = `${base}_${n}`
  taken.add(key)
  return key
}

/** Attributes that may carry an item's own name: ids, the labels pointing at them, anchors. */
const SLOT_ATTRS = /^(id|for|href|name|aria-labelledby|aria-describedby|aria-controls)$/

/**
 * Parts written from an item's place rather than a field: an attribute holding the item's
 * slug (`id="pricing"`, `href="services.html#pricing"`), and a number counting the items
 * ("01", "02"…). `tokens` are the items' slugs, when known.
 */
function slotsOf(items: Element[], tokens: string[] | null): CardSlot[] {
  const slots: CardSlot[] = []
  if (items.length < 2) return slots
  const visit = (element: Element): void => {
    const path = pathFrom(items[0], element) ?? []
    const others = items.map((item) => follow(item, path))
    if (tokens && others.every(Boolean)) {
      for (const { name, value } of element.attrs) {
        if (!SLOT_ATTRS.test(name) || !value.includes(tokens[0])) continue
        const values = others.map((other) => attr(other!, name))
        if (values.every((v) => v === value)) continue
        const template = value.split(tokens[0]).join('{slug}')
        if (values.every((v, i) => v === template.split('{slug}').join(tokens[i])))
          slots.push({ path, attr: name, template })
      }
    }
    // Images that load lazily after the first card (the first one is in view).
    if (element.tagName === 'img' && attr(element, 'loading') === undefined) {
      const rest = others.slice(1).map((other) => other && attr(other, 'loading'))
      if (rest.every((value) => value === 'lazy'))
        slots.push({ path, attr: 'loading', template: '{lazy}' })
    }
    if (holdsText(element) && !children(element).length) {
      const texts = others.map((other) => (other ? plain(textContent(other)) : ''))
      if (texts.every((text, i) => /^\d{1,3}$/.test(text) && Number(text) === i + 1)) {
        const pad = texts[0].length > 1 && texts.every((t) => t.length === texts[0].length)
        slots.push({
          path,
          attr: null,
          template: '{n}',
          ...(pad ? { pad: texts[0].length } : {})
        })
        return
      }
    }
    children(element).forEach(visit)
  }
  visit(items[0])
  return slots
}

/** A slot's text for the entry at this place. */
const slotText = (slot: CardSlot, slug: string, index: number): string =>
  slot.template
    .split('{lazy}')
    .join(index ? 'lazy' : '')
    .split('{slug}')
    .join(slug)
    .split('{n}')
    .join(String(index + 1).padStart(slot.pad ?? 0, '0'))

interface ReadList {
  container: Element
  items: Element[]
  fields: CollectionField[]
  bindings: Record<string, number[]>
  /** Values per item, by field key. */
  rows: Record<string, FieldValue>[]
  slots: CardSlot[]
}

const samePath = (a: number[], b: number[]): boolean =>
  a.length === b.length && a.every((n, i) => n === b[i])

/**
 * Fields of a list, read from its first item: text, lists, images and links whose values
 * differ between items. What is the same in every item ("Read more") stays part of the card,
 * and what follows from the item's place (its slug in an id, "01") becomes a slot.
 */
function readList(
  source: string,
  container: Element,
  items: Element[],
  page: string,
  tokens: string[] | null = null
): ReadList {
  const candidates = candidatesOf(items[0])
  const slots = slotsOf(items, tokens)
  const rows: Record<string, FieldValue>[] = items.map(() => ({}))
  const fields: CollectionField[] = []
  const bindings: Record<string, number[]> = {}
  const taken = new Set<string>()
  const ctx: LabelContext = {
    item: items[0],
    items,
    headings: { first: true },
    names: { first: true }
  }
  const labels = new Set<string>()
  for (const candidate of candidates) {
    const slotted = slots.some(
      (slot) =>
        samePath(slot.path, candidate.path) &&
        (slot.attr === null || (candidate.type === 'link' && slot.attr === 'href'))
    )
    if (slotted) continue
    const values = items.map((item) =>
      readValue(source, candidate, follow(item, candidate.path), page)
    )
    if (items.length > 1 && new Set(values.map(valueKey)).size === 1) continue
    let label = labelOf(candidate, ctx)
    for (let n = 2; labels.has(label); n++) label = `${label.replace(/ \d+$/, '')} ${n}`
    labels.add(label)
    const rich =
      candidate.type === 'text' &&
      items.some((item) => {
        const element = follow(item, candidate.path)
        return Boolean(element && holdsText(element) && textValue(source, element).rich)
      })
    const key = keyOf(label, taken)
    fields.push({ key, label, type: rich ? 'richtext' : candidate.type })
    bindings[key] = candidate.path
    values.forEach((value, i) => (rows[i][key] = value))
  }
  return { container, items, fields, bindings, rows, slots }
}

/** The repeating list around a numbered element (the editor's numbering), innermost first. */
function listAt(
  source: string,
  n: number
): { container: Element; items: Element[]; document: Document } | null {
  const analysis = analyze(source)
  const element = numberedElements(analysis.document)[n - 1]
  if (!element) return null
  let best: { container: Element; items: Element[] } | null = null
  for (const list of analysis.lists.values()) {
    if (!contains(list.container, element)) continue
    if (!best || contains(best.container, list.container)) best = list
  }
  return best && { ...best, document: analysis.document }
}

/** A name for the list: the nearest heading before it, else the page's title. */
function nameNear(container: Element, document: Document): string {
  let heading: string | null = null
  let level = ''
  const target = container.sourceCodeLocation?.startOffset ?? 0
  walk(document, (element) => {
    const at = element.sourceCodeLocation?.startOffset ?? Infinity
    if (at >= target) return false
    if (/^h[1-3]$/.test(element.tagName) && plain(textContent(element))) {
      heading = plain(textContent(element))
      level = element.tagName
    }
    return true
  })
  const titleElement = find(document, (e) => e.tagName === 'title')
  // "Services | Northfold Partners" → "Services": a page's own name beats its headline.
  const title = titleElement && plain(textContent(titleElement)).split(/\s+[|·•–—-]\s+/)[0]
  if ((!heading || level === 'h1') && title) return title.slice(0, 60)
  return (heading ?? 'Items').slice(0, 60)
}

async function readPage(root: string, path: string): Promise<string> {
  return readFile(resolveInWorkspace(root, path), 'utf8')
}

/** What "Make this list a collection" would make, without writing anything. */
export async function inspectList(root: string, page: string, n: number): Promise<ListInspection> {
  const source = await readPage(root, page)
  const list = listAt(source, n)
  if (!list) throw new Error('This isn’t inside a repeating list.')
  if (list.container.attrs.some((a) => a.name === COLLECTION_ATTR))
    throw new Error('This list is a collection already.')
  const { read } = readItems(source, list, page)
  if (!read.fields.length)
    throw new Error('The items of this list are all the same: there is nothing to fill in.')
  const all = await readCollections(root)
  return {
    name: nameNear(list.container, parseWithLocations(source)),
    fields: read.fields.map((field) => {
      const value = read.rows[0][field.key]
      return {
        ...field,
        sample: plain(typeof value === 'string' ? value.replace(/<[^>]+>/g, ' ') : value.src)
      }
    }),
    entries: read.items.length,
    taken: all.map((c) => c.name)
  }
}

const newId = (): string => Math.random().toString(36).slice(2, 10)

function uniqueSlug(wanted: string, taken: Set<string>): string {
  const base = slugify(wanted || 'item')
  let slug = base
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`
  taken.add(slug)
  return slug
}

const titleText = (value: FieldValue | undefined): string =>
  typeof value === 'string' ? plain(value.replace(/<[^>]+>/g, ' ')) : (value?.alt ?? '')

const isSlug = (slug: string): boolean => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)

/** The field that names entries: a "Title", else the first text. */
const pickTitle = (fields: CollectionField[]): string =>
  fields.find((f) => f.type === 'text' && f.key === 'title')?.key ??
  fields.find((f) => f.type === 'text' || f.type === 'richtext')?.key ??
  fields[0]?.key ??
  ''

/**
 * A list read for making a collection: the items' slugs are their own ids when they all have
 * one (`<article id="pricing">`, which links elsewhere point at), else made from their titles.
 */
function readItems(
  source: string,
  list: { container: Element; items: Element[] },
  page: string
): { read: ReadList; slugs: string[]; titleField: string } {
  const ids = list.items.map((item) => attr(item, 'id') ?? '')
  let slugs: string[]
  if (ids.every(isSlug) && new Set(ids).size === ids.length) {
    slugs = ids
  } else {
    const first = readList(source, list.container, list.items, page)
    const title = pickTitle(first.fields)
    const taken = new Set<string>()
    slugs = first.rows.map((row) => uniqueSlug(titleText(row[title]), taken))
  }
  const read = readList(source, list.container, list.items, page, slugs)
  return { read, slugs, titleField: pickTitle(read.fields) }
}

/**
 * Makes a list a collection: an entry per item, the first item as the card design, and the
 * container marked in the page. `labels` renames fields (by key) as the owner chose.
 */
export async function makeCollection(
  root: string,
  page: string,
  n: number,
  name: string,
  labels: Record<string, string> = {}
): Promise<Collection> {
  if (hasDraft(page)) throw new Error('This page has unsaved edits: save or discard them first.')
  const source = await readPage(root, page)
  const list = listAt(source, n)
  if (!list) throw new Error('This isn’t inside a repeating list.')
  if (list.container.attrs.some((a) => a.name === COLLECTION_ATTR))
    throw new Error('This list is a collection already.')
  const { read, slugs: itemSlugs, titleField } = readItems(source, list, page)
  if (!read.fields.length)
    throw new Error('The items of this list are all the same: there is nothing to fill in.')
  const fields = read.fields.map((field) => ({
    ...field,
    label: labels[field.key]?.trim() || field.label
  }))

  const all = await readCollections(root)
  const title = name.trim() || 'Items'
  if (all.some((c) => c.name.toLowerCase() === title.toLowerCase()))
    throw new Error(`There is a collection called “${title}” already.`)
  const ids = new Set(all.map((c) => c.id))
  const id = uniqueSlug(title, ids)
  const now = new Date().toISOString()
  const entries: CollectionEntry[] = read.rows.map((values, i) => ({
    id: newId(),
    slug: itemSlugs[i],
    status: 'published',
    values,
    modified: now
  }))

  const spans = list.items.map((item) => item.sourceCodeLocation!)
  const gap = spans.length > 1 ? source.slice(spans[0].endOffset, spans[1].startOffset) : '\n'
  const listId = 'l1'
  const body = bodyOf(list.document)!
  const collection: Collection = {
    id,
    name: title,
    titleField,
    fields,
    entries,
    lists: [
      {
        id: listId,
        page,
        container: locatorOf(body, list.container),
        card: outerOf(source, list.items[0]),
        gap: /^\s*$/.test(gap) ? gap : '\n',
        bindings: read.bindings,
        sort: null,
        limit: null,
        filter: null,
        slots: read.slots
      }
    ],
    entryPages: null,
    schema: guessSchema(fields, titleField, read.fields.length ? title : ''),
    source: null,
    singles: [],
    created: now
  }
  // The analysis parse and this one are the same source: locate the container again here.
  const marked = applyPatches(
    source,
    attrPatches(source, list.container, { [COLLECTION_ATTR]: `${id}/${listId}` })
  )
  await writeCollection(root, collection)
  await writeFiles(root, [{ path: page, content: marked }], `Collection: ${title}`)
  return collection
}

// ---------- Rendering ----------

/** Rich text from the owner or the AI: inline markup only, no scripts or handlers. */
function safeInline(html: string): string {
  try {
    const wrapped = sanitizeItem(`<span>${html}</span>`)
    const fragment = parseFragment(wrapped)
    const span = fragment.childNodes.find(isElement)!
    const strip = (element: Element): string =>
      element.childNodes
        .map((child) => {
          if (!isElement(child)) {
            return child.nodeName === '#text'
              ? escapeText((child as unknown as { value: string }).value)
              : ''
          }
          if (!PHRASING.has(child.tagName)) return strip(child)
          const attrs = child.attrs
            .filter((a) => /^(href|class|title|datetime|target|rel|lang)$/.test(a.name))
            .map((a) => ` ${a.name}="${escapeAttr(a.value)}"`)
            .join('')
          return child.tagName === 'br' || child.tagName === 'wbr'
            ? `<${child.tagName}>`
            : `<${child.tagName}${attrs}>${strip(child)}</${child.tagName}>`
        })
        .join('')
    return strip(span)
  } catch {
    return escapeText(html.replace(/<[^>]+>/g, ''))
  }
}

/**
 * Addresses a link field may hold: web, mail and phone links, and addresses on the site. Any
 * other scheme (javascript:, data:) is refused, also when it looks like a relative address.
 */
const SAFE_HREF = {
  test: (href: string): boolean =>
    ![...href].some((c) => c.charCodeAt(0) <= 0x20 || c.charCodeAt(0) === 0x7f) &&
    (/^[a-z][a-z0-9+.-]*:/i.test(href)
      ? /^(https?:|mailto:|tel:)/i.test(href)
      : /^(\/|#|\?|\.{0,2}\/?[\w-])/.test(href))
}

interface FillOptions {
  /** The entry's page, when the collection has them. */
  entryUrl?: string | null
  /** A link field whose links open the entry's page instead. */
  cardLink?: string | null
  /** The card's place in its list (from 0), for slots counting cards. */
  index?: number
}

/**
 * Patches that put an entry's values into the elements of a card or a page, keeping the
 * markup around them. `stop` bounds what an empty image may take with it.
 */
function fillPatches(
  source: string,
  fields: CollectionField[],
  entry: CollectionEntry,
  elementOf: (key: string) => Element | null,
  stop: Element,
  options: FillOptions = {},
  /** In a card: other links that went where a bound link went follow it. */
  sweep = true
): { patches: Patch[]; removals: Patch[] } {
  const patches: Patch[] = []
  let removal: Patch | null = null
  const removals: Patch[] = []
  const links: { anchor: Element; href: string }[] = []
  // Links that went where the card's main link went ("Read the case study") open the entry too.
  const cardValue =
    options.cardLink && options.entryUrl ? entry.values[options.cardLink] : undefined
  for (const field of fields) {
    const element = elementOf(field.key)
    if (!element) continue
    const value = entry.values[field.key]
    if (field.type === 'image') {
      const img = element.tagName === 'img' ? element : find(element, (e) => e.tagName === 'img')
      if (!img) continue
      const image = (
        value && typeof value === 'object' ? value : { src: '', alt: '' }
      ) as ImageValue
      if (!image.src) {
        removal = removal ?? imageRemoval(img, stop)
        continue
      }
      patches.push(
        ...attrPatches(source, img, { src: image.src, alt: image.alt, srcset: null, sizes: null })
      )
      continue
    }
    const text = typeof value === 'string' ? value : ''
    if (field.type === 'list') {
      const ul =
        element.tagName === 'ul' || element.tagName === 'ol'
          ? element
          : find(element, (e) => e.tagName === 'ul' || e.tagName === 'ol')
      if (ul) {
        const patch = linesPatch(source, ul, text)
        if (patch) patches.push(patch)
        continue
      }
    }
    if (field.type === 'link') {
      const anchor = element.tagName === 'a' ? element : find(element, (e) => e.tagName === 'a')
      const toEntry =
        Boolean(options.entryUrl) &&
        (options.cardLink === field.key || (cardValue !== undefined && text === cardValue))
      if (anchor && !text.trim() && !toEntry) {
        // No address: a link inside text ("<h3><a>Title</a></h3>") keeps its text, a link on
        // its own ("Read the case study") goes.
        const at = anchor.sourceCodeLocation
        const parent = anchor.parentNode as Element | null
        if (at?.startTag && at.endTag) {
          if (parent && isElement(parent) && holdsText(parent)) {
            patches.push(
              { start: at.startOffset, end: at.startTag.endOffset, text: '' },
              { start: at.endTag.startOffset, end: at.endOffset, text: '' }
            )
          } else {
            removals.push({ start: at.startOffset, end: at.endOffset, text: '' })
          }
        }
        continue
      }
      const href =
        toEntry && options.entryUrl
          ? options.entryUrl
          : SAFE_HREF.test(text.trim())
            ? text.trim()
            : '#'
      if (anchor) links.push({ anchor, href })
      continue
    }
    if (field.type === 'longtext') {
      // Blocks go in the element itself (the story's column), whatever the design had there.
      const at = element.sourceCodeLocation
      if (at?.startTag && at.endTag)
        patches.push({
          start: at.startTag.endOffset,
          end: at.endTag.startOffset,
          text: blocksOf(text)
        })
      continue
    }
    const holder = textHolder(element)
    const location = holder.sourceCodeLocation
    if (!location?.startTag || !location.endTag) continue
    patches.push({
      start: location.startTag.endOffset,
      end: location.endTag.startOffset,
      text: field.type === 'richtext' ? safeInline(text) : escapeText(text)
    })
    if (field.type === 'date' && holder.tagName === 'time' && /^\d{4}-\d{2}-\d{2}/.test(text))
      patches.push(...attrPatches(source, holder, { datetime: text.slice(0, 10) }))
    if (attr(holder, 'data-count') !== undefined)
      patches.push(...attrPatches(source, holder, counterOf(text)))
  }
  // Links: the bound one, and every other link in the card that pointed where it pointed
  // (a card-wide link and its "Read more" go to the same place).
  if (links.length && !sweep) {
    for (const { anchor, href } of links) patches.push(...attrPatches(source, anchor, { href }))
  } else if (links.length) {
    const moved = new Map<string, string>()
    for (const { anchor, href } of links) {
      const before = attr(anchor, 'href')
      if (before !== undefined) moved.set(before, href)
    }
    const handled = new Set<Element>()
    for (const { anchor, href } of links) {
      handled.add(anchor)
      patches.push(...attrPatches(source, anchor, { href }))
    }
    walk(stop, (element) => {
      if (element.tagName !== 'a' || handled.has(element)) return true
      const before = attr(element, 'href')
      const href = before !== undefined ? moved.get(before) : undefined
      if (href !== undefined) {
        handled.add(element)
        patches.push(...attrPatches(source, element, { href }))
      }
      return true
    })
    if (stop.tagName === 'a' && !handled.has(stop)) {
      const before = attr(stop, 'href')
      const href = before !== undefined ? moved.get(before) : undefined
      if (href !== undefined) patches.push(...attrPatches(source, stop, { href }))
    }
  }
  if (removal) removals.push(removal)
  return { patches, removals }
}

/**
 * A long text as blocks: paragraphs split by a blank line, `## ` / `### ` headings, `- ` lists,
 * `> ` quotes. Inside a block, inline HTML is kept as in a "text with formatting" field.
 */
/** A line of a long text: inline HTML as in rich text, plus **bold**, *italic* and [a](link). */
function inlineOf(line: string): string {
  return safeInline(line)
    .replace(/\*\*(?=\S)(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*(?=\S)([^*]+?)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (all, label: string, href: string) =>
      SAFE_HREF.test(href) ? `<a href="${escapeAttr(href)}">${label}</a>` : all
    )
}

export function blocksOf(text: string): string {
  const blocks = text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
  const html = blocks.map((block) => {
    const lines = block.split('\n').map((line) => line.trim())
    const heading = /^(#{2,3})\s+(.*)$/.exec(block)
    if (heading && lines.length === 1) {
      const tag = heading[1].length === 2 ? 'h2' : 'h3'
      return `<${tag}>${inlineOf(heading[2])}</${tag}>`
    }
    if (lines.every((line) => /^[-*]\s+/.test(line)))
      return `<ul>${lines.map((line) => `<li>${inlineOf(line.replace(/^[-*]\s+/, ''))}</li>`).join('')}</ul>`
    if (lines.every((line) => /^\d+[.)]\s+/.test(line)))
      return `<ol>${lines.map((line) => `<li>${inlineOf(line.replace(/^\d+[.)]\s+/, ''))}</li>`).join('')}</ol>`
    if (lines.every((line) => line.startsWith('>'))) {
      const inner = lines.map((line) => line.replace(/^>\s?/, '')).join('\n')
      return `<blockquote>${blocksOf(inner)}</blockquote>`
    }
    return `<p>${lines.map(inlineOf).join('<br>')}</p>`
  })
  return html.length ? `\n${html.join('\n')}\n` : ''
}

/**
 * A count-up number (`data-count="11" data-prefix="+" data-suffix=" pts"`, a common template
 * script) follows the value written into it; a value that isn't a number turns it off, or the
 * script would count up to the design's number.
 */
function counterOf(text: string): Record<string, string | null> {
  const off = {
    'data-count': null,
    'data-prefix': null,
    'data-suffix': null,
    'data-decimals': null
  }
  const match = /^(\D*?)(\d+(?:[.,]\d+)?)(\D*)$/.exec(text.trim())
  if (!match) return off
  // A sign stays part of the prefix ("−38%"), as it was written.
  const [, prefix, number, suffix] = match
  const decimals = /[.,](\d+)$/.exec(number)?.[1].length ?? 0
  return {
    'data-count': number.replace(',', '.'),
    'data-prefix': prefix || null,
    'data-suffix': suffix || null,
    'data-decimals': decimals ? String(decimals) : null
  }
}

/** Patches with parts taken out (each with its line): what is inside a removed part goes too. */
function withRemovals(source: string, patches: Patch[], removals: Patch[]): Patch[] {
  // Widest first; a removal inside one already taken adds nothing.
  const outer: Patch[] = []
  for (const r of removals
    .map((removal) => wholeLine(source, removal)!)
    .sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (!outer.some((o) => o.start <= r.start && o.end >= r.end)) outer.push(r)
  }
  return [
    ...patches.filter((p) => outer.every((r) => p.end <= r.start || p.start >= r.end)),
    ...outer
  ]
}

/** A bulleted list's items written from lines, each in the design of its first item. */
function linesPatch(source: string, ul: Element, text: string): Patch | null {
  const items = children(ul).filter((li) => li.tagName === 'li')
  const location = ul.sourceCodeLocation
  if (!items.length || !location?.startTag || !location.endTag) return null
  const first = items[0].sourceCodeLocation!
  if (!first.startTag || !first.endTag) return null
  const inner = source.slice(location.startTag.endOffset, location.endTag.startOffset)
  const lead = inner.match(/^\s*/)![0]
  const trail = inner.match(/\s*$/)![0]
  const gap =
    items.length > 1
      ? source.slice(first.endOffset, items[1].sourceCodeLocation!.startOffset)
      : lead.includes('\n')
        ? lead.slice(lead.lastIndexOf('\n'))
        : ''
  const holder = textHolder(items[0])
  const at = holder.sourceCodeLocation!
  const before = source.slice(first.startOffset, at.startTag!.endOffset)
  const after = source.slice(at.endTag!.startOffset, first.endOffset)
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  return {
    start: location.startTag.endOffset,
    end: location.endTag.startOffset,
    text: lines.length
      ? lead +
        lines
          .map((line) => before + safeInline(line) + after)
          .join(/^\s*$/.test(gap) ? gap : '\n') +
        trail
      : lead.replace(/[^\n]*$/, '')
  }
}

/** A removal that leaves an empty line takes the line with it. */
function wholeLine(source: string, removal: Patch | null): Patch | null {
  if (!removal) return null
  let start = removal.start
  while (start > 0 && (source[start - 1] === ' ' || source[start - 1] === '\t')) start--
  const atLineStart = start === 0 || source[start - 1] === '\n'
  let end = removal.end
  while (end < source.length && (source[end] === ' ' || source[end] === '\t')) end++
  if (atLineStart && source[end] === '\n') return { ...removal, start, end: end + 1 }
  return removal
}

/** One entry in the list's card design. */
export function fillCard(
  collection: Collection,
  list: CollectionList,
  entry: CollectionEntry,
  options: FillOptions = {}
): string {
  const fragment = parseFragment(list.card, { sourceCodeLocationInfo: true })
  const card = fragment.childNodes.find(isElement)
  if (!card) return ''
  const { patches, removals } = fillPatches(
    list.card,
    collection.fields,
    entry,
    (key) => (list.bindings[key] ? follow(card, list.bindings[key]) : null),
    card,
    options
  )
  for (const slot of list.slots ?? []) {
    const element = follow(card, slot.path)
    if (!element) continue
    const value = slotText(slot, entry.slug, options.index ?? 0)
    if (slot.attr) {
      patches.push(...attrPatches(list.card, element, { [slot.attr]: value || null }))
      continue
    }
    const holder = textHolder(element)
    const at = holder.sourceCodeLocation
    if (at?.startTag && at.endTag)
      patches.push({
        start: at.startTag.endOffset,
        end: at.endTag.startOffset,
        text: escapeText(value)
      })
  }
  return applyPatches(list.card, withRemovals(list.card, patches, removals))
}

const sortValue = (value: FieldValue | undefined): string | number => {
  const text = titleText(value)
  const number = Number(text.replace(/[^\d.,-]/g, '').replace(',', '.'))
  return text && /\d/.test(text) && Number.isFinite(number) && !/^\d{4}-\d{2}/.test(text)
    ? number
    : text.toLowerCase()
}

/**
 * The entries a list shows: published, filtered, sorted and capped as it's set. In another
 * language `collection` is that language's view, and the filter still reads the `original`
 * values ("Category = Strategy" stays true in Italian).
 */
export function entriesFor(
  collection: Collection,
  list: CollectionList,
  original: Collection = collection
): CollectionEntry[] {
  let entries = collection.entries.filter((entry) => entry.status === 'published')
  if (list.filter?.field) {
    const wanted = list.filter.value.trim().toLowerCase()
    const byId = new Map(original.entries.map((entry) => [entry.id, entry]))
    entries = entries.filter(
      (entry) =>
        titleText((byId.get(entry.id) ?? entry).values[list.filter!.field]).toLowerCase() === wanted
    )
  }
  if (list.sort?.field) {
    const { field, dir } = list.sort
    entries = [...entries].sort((a, b) => {
      const x = sortValue(a.values[field])
      const y = sortValue(b.values[field])
      const order =
        typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
      return dir === 'desc' ? -order : order
    })
  }
  if (list.limit && list.limit > 0) entries = entries.slice(0, list.limit)
  return entries
}

/** The list's container on its page: by its mark, else where it was pointed at. */
function containerIn(document: Document, collection: Collection, list: CollectionList): Element {
  const mark = `${collection.id}/${list.id}`
  const marked = find(document, (e) => attr(e, COLLECTION_ATTR) === mark)
  const element = marked ?? resolveLocator(document, list.container)
  if (!element?.sourceCodeLocation?.startTag || !element.sourceCodeLocation.endTag)
    throw new Error(`The list of “${collection.name}” isn’t on ${list.page} any more.`)
  return element
}

/** A page with the list's inside written from the entries; the rest stays as it is. */
export function renderList(
  source: string,
  collection: Collection,
  list: CollectionList,
  entryUrl: (entry: CollectionEntry) => string | null,
  original: Collection = collection
): string {
  const document = parseWithLocations(source)
  const container = containerIn(document, collection, list)
  const location = container.sourceCodeLocation!
  const inner = source.slice(location.startTag!.endOffset, location.endTag!.startOffset)
  const lead = inner.match(/^\s*/)![0]
  const trail = inner.match(/\s*$/)![0]
  const cards = entriesFor(collection, list, original).map((entry, index) =>
    fillCard(collection, list, entry, {
      entryUrl: entryUrl(entry),
      cardLink: collection.entryPages?.cardLink ?? null,
      index
    })
  )
  const text = cards.length ? lead + cards.join(list.gap) + trail : lead.replace(/[^\n]*$/, '')
  const patches: Patch[] = [
    { start: location.startTag!.endOffset, end: location.endTag!.startOffset, text }
  ]
  const mark = `${collection.id}/${list.id}`
  if (attr(container, COLLECTION_ATTR) !== mark)
    patches.push(...attrPatches(source, container, { [COLLECTION_ATTR]: mark }))
  return applyPatches(source, patches)
}

export const VALUE_ATTR = 'data-craftpages-value'

/** A page with one entry's value written into the element a single binding marks. */
export function renderSingle(
  source: string,
  collection: Collection,
  single: SingleBinding
): string {
  const entry = collection.entries.find((e) => e.id === single.entryId)
  const field = collection.fields.find((f) => f.key === single.field)
  // A draft or deleted entry leaves the value as it was last shown.
  if (!entry || entry.status !== 'published' || !field) return source
  const document = parseWithLocations(source)
  const mark = `${collection.id}/${single.id}`
  const element =
    find(document, (e) => attr(e, VALUE_ATTR) === mark) ?? resolveLocator(document, single.locator)
  if (!element?.sourceCodeLocation?.startTag) return source
  const { patches } = fillPatches(source, [field], entry, () => element, element, {}, false)
  if (attr(element, VALUE_ATTR) !== mark)
    patches.push(...attrPatches(source, element, { [VALUE_ATTR]: mark }))
  return applyPatches(source, patches)
}

// ---------- Structured data (schema.org) ----------

const KIND_BY_NAME: [RegExp, SchemaKind][] = [
  [/team|people|staff|partners|members|speakers|authors/i, 'Person'],
  [/faq|questions/i, 'Question'],
  [/testimonial|review|quote|what clients say/i, 'Review'],
  [/service|what we do|offer/i, 'Service'],
  [/product|shop|menu|catalog/i, 'Product'],
  [/event|workshop|course|concert/i, 'Event'],
  [/case|work|project|portfolio/i, 'CreativeWork'],
  [/news|article|insight|post|journal/i, 'Article']
]

/** Which field each property takes, guessed from labels (each field once). */
export { SCHEMA_PROPS }

export function guessProps(
  kind: SchemaKind,
  fields: CollectionField[],
  titleField: string
): Record<string, string> {
  const props: Record<string, string> = {}
  const used = new Set<string>()
  for (const spec of SCHEMA_PROPS[kind]) {
    const fits = fields.filter((f) => spec.types.includes(f.type) && !used.has(f.key))
    const isName = /^(name|headline)$/.test(spec.prop)
    const field = isName
      ? fits.find((f) => f.key === titleField)
      : (fits.find((f) => f.key !== titleField && spec.guess.test(f.label)) ??
        (spec.prop === 'name' && kind === 'Question'
          ? fits.find((f) => f.key === titleField)
          : undefined))
    if (field) {
      props[spec.prop] = field.key
      used.add(field.key)
    }
  }
  return props
}

/** A first guess from the collection's name ("Team" → people). */
function guessSchema(
  fields: CollectionField[],
  titleField: string,
  name: string
): CollectionSchema | null {
  const kind = KIND_BY_NAME.find(([pattern]) => pattern.test(name))?.[1]
  return kind ? { type: kind, props: guessProps(kind, fields, titleField) } : null
}

const CURRENCY: [RegExp, string][] = [
  [/€|\beur\b/i, 'EUR'],
  [/£|\bgbp\b/i, 'GBP'],
  [/\bchf\b/i, 'CHF'],
  [/₴|\buah\b|грн/i, 'UAH'],
  [/\bsek\b|\bkr\b/i, 'SEK'],
  [/\$|\busd\b/i, 'USD']
]

/** "from €48,000" → an Offer (a starting price as a minimum). */
function offerOf(text: string): Record<string, unknown> | null {
  const digits = text.match(/\d[\d.,\s]*/)?.[0]
  if (!digits) return null
  const compact = digits.replace(/\s/g, '')
  // "48,000" and "48.000" are thousands; "12,50" and "12.50" are decimals.
  const number =
    /[.,]\d{3}(?!\d)/.test(compact) && !/[.,]\d{1,2}$/.test(compact)
      ? compact.replace(/[.,]/g, '')
      : compact.replace(/[.,](?=\d{1,2}$)/, '.').replace(/[.,](?=\d{3})/g, '')
  const currency = CURRENCY.find(([pattern]) => pattern.test(text))?.[1]
  const from = /\b(from|starting|da|ab|від|desde|à partir)\b/i.test(text)
  return {
    '@type': 'Offer',
    ...(from
      ? {
          priceSpecification: {
            '@type': 'PriceSpecification',
            minPrice: number,
            ...(currency ? { priceCurrency: currency } : {})
          }
        }
      : { price: number }),
    ...(currency ? { priceCurrency: currency } : {})
  }
}

export interface LdContext {
  site: SiteSettings
  /** The site's business node, when Site details describe one. */
  business: { '@id': string } | null
}

export function ldContext(site: SiteSettings): LdContext {
  return { site, business: businessRef(site) }
}

/** One entry as a schema.org node; `url`: its own page, when it has one. */
export function entryNode(
  collection: Collection,
  entry: CollectionEntry,
  ctx: LdContext,
  url: string | null
): Record<string, unknown> | null {
  const schema = collection.schema
  if (!schema) return null
  const node: Record<string, unknown> = { '@type': schema.type }
  if (url) {
    node['@id'] = `${url}#${schema.type.toLowerCase()}`
    node.url = url
  }
  const text = (prop: string): string => {
    const key = schema.props[prop]
    const value = key ? entry.values[key] : undefined
    const field = collection.fields.find((f) => f.key === key)
    if (field?.type === 'list' && typeof value === 'string')
      return value
        .split('\n')
        .map((line) => titleText(line))
        .filter(Boolean)
        .join('; ')
    if (field?.type === 'longtext' && typeof value === 'string')
      return titleText(
        value
          .split('\n')
          .map((line) => line.replace(/^\s*(#{2,3}|[-*>]|\d+[.)])\s+/, ''))
          .join(' ')
      )
    return titleText(value)
  }
  for (const { prop } of SCHEMA_PROPS[schema.type]) {
    const key = schema.props[prop]
    if (!key) continue
    const value = entry.values[key]
    if (prop === 'image') {
      const src = value && typeof value === 'object' ? value.src : ''
      if (src) node.image = src.startsWith('/') && ctx.site.baseUrl ? ctx.site.baseUrl + src : src
      continue
    }
    const said = text(prop)
    if (!said) continue
    if (prop === 'price') {
      const offer = offerOf(said)
      if (offer) node.offers = offer
    } else if (prop === 'acceptedAnswer') {
      node.acceptedAnswer = { '@type': 'Answer', text: said }
    } else if (prop === 'author' && schema.type === 'Review') {
      node.author = { '@type': 'Person', name: said }
    } else if (prop === 'author') {
      node.author = { '@type': 'Person', name: said }
    } else if (prop === 'reviewRating') {
      const rating = said.match(/\d+([.,]\d+)?/)?.[0]
      if (rating)
        node.reviewRating = {
          '@type': 'Rating',
          ratingValue: rating.replace(',', '.'),
          bestRating: '5'
        }
    } else if (prop === 'audience') {
      node.audience = { '@type': 'Audience', audienceType: said }
    } else if (prop === 'brand') {
      node.brand = { '@type': 'Brand', name: said }
    } else if (prop === 'location') {
      node.location = { '@type': 'Place', name: said }
    } else if (prop === 'email') {
      node.email = said.replace(/^mailto:/i, '')
    } else if (prop === 'telephone') {
      node.telephone = said.replace(/^tel:/i, '')
    } else if (prop === 'sameAs') {
      if (/^https?:/i.test(said)) node.sameAs = said
    } else if (prop === 'datePublished' && /^\d{4}$/.test(said)) {
      node.datePublished = said
    } else {
      node[prop] = said
    }
  }
  // The site's business, described once on the home page, is who provides, employs, made
  // or was reviewed.
  if (ctx.business) {
    if (schema.type === 'Person') node.worksFor = ctx.business
    if (schema.type === 'Service') node.provider = ctx.business
    if (schema.type === 'CreativeWork' || schema.type === 'Article') node.publisher = ctx.business
    if (schema.type === 'Review') node.itemReviewed = ctx.business
    if (schema.type === 'Event') node.organizer = ctx.business
  }
  const named = ['name', 'headline', 'reviewBody'].some((prop) => node[prop])
  return named ? node : null
}

/** A list's structured data: an ItemList of its entries, or an FAQ page of questions. */
export function listLd(
  collection: Collection,
  entries: CollectionEntry[],
  ctx: LdContext,
  urlOf: (entry: CollectionEntry) => string | null
): Record<string, unknown> | null {
  if (!collection.schema || !entries.length) return null
  const absoluteUrl = (entry: CollectionEntry): string | null => {
    const url = urlOf(entry)
    return url ? (ctx.site.baseUrl ? ctx.site.baseUrl + url : url) : null
  }
  const nodes = entries
    .map((entry) => ({ entry, node: entryNode(collection, entry, ctx, absoluteUrl(entry)) }))
    .filter((n): n is { entry: CollectionEntry; node: Record<string, unknown> } => Boolean(n.node))
  if (!nodes.length) return null
  if (collection.schema.type === 'Question')
    return {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: nodes.map(({ node }) => node)
    }
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: collection.name,
    numberOfItems: nodes.length,
    itemListElement: nodes.map(({ node }, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: node
    }))
  }
}

const LD_ATTR = 'data-craftpages-collection-ld'

/** A page with a list's own JSON-LD script added, replaced or removed. */
export function withListLd(
  source: string,
  mark: string,
  data: Record<string, unknown> | null
): string {
  const pattern = new RegExp(
    `[ \\t]*<script\\b[^>]*\\b${LD_ATTR}="${mark.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>[\\s\\S]*?<\\/script>\\n?`,
    'i'
  )
  const tag = data
    ? `<script type="application/ld+json" ${LD_ATTR}="${escapeAttr(mark)}">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`
    : null
  const current = pattern.exec(source)
  if (current) {
    const indent = current[0].match(/^[ \t]*/)![0]
    const next = tag ? `${indent}${tag}${current[0].endsWith('\n') ? '\n' : ''}` : ''
    return current[0] === next
      ? source
      : source.slice(0, current.index) + next + source.slice(current.index + current[0].length)
  }
  if (!tag) return source
  const headEnd = source.search(/<\/head>/i)
  if (headEnd < 0) return source
  const lineStart = source.lastIndexOf('\n', headEnd - 1) + 1
  if (!/^[ \t]*$/.test(source.slice(lineStart, headEnd)))
    return source.slice(0, headEnd) + tag + source.slice(headEnd)
  // On a line of its own, indented like the line before it.
  const previous = source.slice(source.lastIndexOf('\n', lineStart - 2) + 1, lineStart)
  const indent = previous.match(/^[ \t]*/)![0]
  return source.slice(0, lineStart) + `${indent}${tag}\n` + source.slice(lineStart)
}

/** Removes every list JSON-LD script of a collection from a page. */
function withoutCollectionLd(source: string, id: string): string {
  return source.replace(
    new RegExp(
      `[ \\t]*<script\\b[^>]*\\b${LD_ATTR}="${id}/[^"]*"[^>]*>[\\s\\S]*?<\\/script>\\n?`,
      'gi'
    ),
    ''
  )
}

// ---------- Entry pages ----------

export const entryPath = (pages: EntryPages, slug: string): string =>
  normalizePath(pages.pattern.replace('{slug}', slug))

export function normalizePattern(pattern: string): string {
  const value = normalizePath(pattern.trim() || '/items/{slug}/')
  if (!value.includes('{slug}')) throw new Error('The address must contain {slug}.')
  if (value.split('{slug}').length > 2) throw new Error('Use {slug} once in the address.')
  return value
}

interface PageContext {
  site: SiteSettings
  ld: LdContext
  homeNodes: Record<string, unknown>[]
  /** Address of the first page the collection is listed on: its nav item stays current. */
  listUrl: string | null
  /** The design page's path (its addresses are made root-absolute from there). */
  templatePath: string
  /** On a site with languages: the page's language and og:locale. */
  lang?: string
  locale?: string
  /** hreflang links to the entry's pages in the other languages. */
  alternates?: string[]
}

function absolute(site: SiteSettings, path: string): string {
  return site.baseUrl ? site.baseUrl + path : path
}

export function renderEntryPage(
  templateSource: string,
  collection: Collection,
  entry: CollectionEntry,
  url: string,
  ctx: PageContext
): string {
  const pages = collection.entryPages!
  const source = relocate(templateSource, ctx.templatePath)
  const document = parseWithLocations(source)
  const body = bodyOf(document)
  if (!body) throw new Error(`${pages.template} has no <body>.`)
  const elements = new Map<string, Element | null>()
  for (const field of collection.fields) {
    const locator = pages.bindings[field.key]
    elements.set(field.key, locator ? resolveLocator(document, locator) : null)
  }
  const { patches, removals } = fillPatches(
    source,
    collection.fields,
    entry,
    (key) => elements.get(key) ?? null,
    find(document, (e) => e.tagName === 'main') ?? body,
    {},
    false
  )
  const html = applyPatches(source, withRemovals(source, patches, removals))

  const { site } = ctx
  const name = titleText(entry.values[collection.titleField]) || entry.slug
  const described = collection.schema?.props.description ?? collection.schema?.props.reviewBody
  const describing =
    collection.fields.find((f) => f.key === described) ??
    collection.fields.find(
      (f) => (f.type === 'text' || f.type === 'richtext') && f.key !== collection.titleField
    )
  const description = describing ? titleText(entry.values[describing.key]).slice(0, 300) : ''
  const imageField = collection.fields.find((f) => f.type === 'image')
  const imageValue = imageField && (entry.values[imageField.key] as ImageValue | undefined)
  const image = imageValue?.src
    ? imageValue.src.startsWith('/')
      ? absolute(site, imageValue.src)
      : imageValue.src
    : site.seo.defaultImage
      ? absolute(site, site.seo.defaultImage)
      : null
  const title = titleOf(site, name)
  const main = entryNode(collection, entry, ctx.ld, absolute(site, url))
  let page = finishPage(html, {
    url: absolute(site, url),
    ogType: 'website',
    title: name,
    description,
    image,
    jsonLd: {
      '@type': 'WebPage',
      '@id': absolute(site, url),
      name,
      url: absolute(site, url),
      ...(ctx.lang ? { inLanguage: ctx.lang } : {}),
      ...(description ? { description } : {}),
      ...(main ? { mainEntity: main } : {})
    },
    extraHead: [
      `<meta name="${COLLECTION_META}" content="${escapeAttr(collection.id)}">`,
      `<meta name="${ENTRY_META}" content="${escapeAttr(entry.id)}">`,
      ...(ctx.alternates ?? []),
      // A design without og:locale gets one; one it has is set below.
      ...(ctx.locale && !/property=["']og:locale["']/i.test(templateSource)
        ? [`<meta property="og:locale" content="${escapeAttr(ctx.locale)}">`]
        : [])
    ],
    currentPath: ctx.listUrl ?? undefined,
    baseUrl: site.baseUrl,
    fallbackSiteNodes: ctx.homeNodes,
    lang: ctx.lang
  })
  page = page.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeText(title)}</title>`)
  const seoPatches: Patch[] = []
  const doc = parseWithLocations(page)
  const head = find(doc, (e) => e.tagName === 'head')
  const meta = (key: string): Element | null =>
    head
      ? find(head, (e) => e.tagName === 'meta' && (attr(e, 'name') ?? attr(e, 'property')) === key)
      : null
  const set = (key: string, value: string): void => {
    if (!value) return
    const element = meta(key)
    if (element) seoPatches.push(...attrPatches(page, element, { content: value }))
  }
  set('description', description)
  set('og:title', name)
  set('og:description', description)
  if (ctx.locale) set('og:locale', ctx.locale)
  const canonical = head
    ? find(head, (e) => e.tagName === 'link' && attr(e, 'rel') === 'canonical')
    : null
  if (canonical) seoPatches.push(...attrPatches(page, canonical, { href: absolute(site, url) }))
  return applyPatches(page, seoPatches)
}

// ---------- Writing ----------

async function readSite(root: string, path: string): Promise<string | null> {
  try {
    return await readFile(resolveInWorkspace(root, path), 'utf8')
  } catch {
    return null
  }
}

/** Entry pages on the site, by the collection that made them: file → entry id. */
async function ownedEntryPages(root: string, id: string): Promise<Map<string, string>> {
  const owned = new Map<string, string>()
  const mark = `<meta name="${COLLECTION_META}" content="${escapeAttr(id)}">`
  for (const file of await listFiles(root)) {
    if (!file.path.endsWith('.html') || file.path.startsWith(APP_DIR)) continue
    const html = (await readSite(root, file.path)) ?? ''
    if (!html.includes(mark)) continue
    const entry = html.match(/<meta name="craftpages:entry" content="([^"]*)">/)
    owned.set(file.path, entry?.[1] ?? '')
  }
  return owned
}

/** Every collection's entry pages: they are written by the app, so never a design. */
export async function entryPageFiles(root: string): Promise<string[]> {
  const files: string[] = []
  for (const file of await listFiles(root)) {
    if (!file.path.endsWith('.html') || file.path.startsWith(APP_DIR)) continue
    if (((await readSite(root, file.path)) ?? '').includes(`<meta name="${COLLECTION_META}"`))
      files.push(file.path)
  }
  return files
}

/**
 * Writes a collection into the site: its lists on their pages (pages with unsaved edits
 * wait), and its entry pages, with redirects for entries that moved or went. With `gone`,
 * that collection was deleted: its entry pages go and its lists stay as they are.
 */
export async function generateCollection(
  root: string,
  collection: Collection,
  gone = false
): Promise<CollectionGenerate> {
  if (collection.entryPages && !gone) await searchOnDesigns(root)
  const plan = await planCollection(root, collection, gone)
  const historyId = plan.writes.length
    ? await writeFiles(root, plan.writes, `Collection: ${collection.name}`)
    : null
  // What was read from translated pages is kept before those pages are written over again.
  if (plan.harvested) await writeCollection(root, collection)
  if (plan.writes.length) await afterWrite(root)
  return { written: plan.written, removed: plan.removed, kept: plan.kept, historyId }
}

/** Derived files that follow the pages: the sitemap (when automatic) and search index. */
export async function afterWrite(root: string): Promise<void> {
  const site = await getSiteSettings(root)
  if (site.seo.sitemapAuto) await writeSitemap(root).catch(() => null)
  await refreshSearch(root).catch(() => null)
}

export interface CollectionPlan {
  writes: FileWrite[]
  written: string[]
  removed: string[]
  kept: string[]
  /** Translations were read from another language's page into the collection (save it). */
  harvested: boolean
}

/** What writing a collection into the site would change, without writing it. */
export async function planCollection(
  root: string,
  collection: Collection,
  gone = false
): Promise<CollectionPlan> {
  const site = await getSiteSettings(root)
  const writes: FileWrite[] = []
  const written: string[] = []
  const removed: string[] = []
  const kept: string[] = []
  const pages = gone ? null : collection.entryPages
  const langs = await languagesFor(root, site, collection)
  const { base, codes, analysis } = langs
  const keep = (page: string): void => {
    if (!kept.includes(page)) kept.push(page)
  }

  // Each entry's page in each language: in the collection's own language when published, in
  // another once something of it is translated.
  const urlIn = (entry: CollectionEntry, code: string): string | null => {
    if (!pages || entry.status !== 'published') return null
    if (code !== base && !isTranslated(entry, code)) return null
    return normalizePath(
      patternIn(pages, code, langs).replace(
        '{slug}',
        code === base ? entry.slug : slugIn(entry, code)
      )
    )
  }
  const original = new Map(collection.entries.map((entry) => [entry.id, entry]))
  /** Card links in a language: its own page there, else the original one. */
  const linkIn =
    (code: string) =>
    (entry: CollectionEntry): string | null => {
      const own = original.get(entry.id) ?? entry
      return urlIn(own, code) ?? urlIn(own, base)
    }

  // The pages showing each list and single value: its page and that page's translations.
  const shownOn = (page: string): [string, string][] => {
    const group = analysis?.groupOf.get(page)
    const own = langs.codeOf(page)
    if (!group) return [[own, page]]
    return Object.entries(group.pages)
  }

  // Translations already on another language's page (a site translated before it had
  // collections) are read once, before anything there is written.
  let harvested = false
  if (!gone && analysis) {
    for (const list of collection.lists) {
      for (const [code, page] of shownOn(list.page)) {
        if (code === base || list.wording?.[code] !== undefined || hasDraft(page)) continue
        const source = await readSite(root, page)
        if (source === null) continue
        harvest(collection, list, code, source, page)
        harvested = true
      }
    }
  }
  const views = new Map<string, Collection>([[base, collection]])
  const viewOf = (code: string): Collection => {
    if (!views.has(code)) views.set(code, viewIn(collection, code, langs.localizer(code, urlIn)))
    return views.get(code)!
  }

  // Lists, in place, with their structured data; then single values.
  const ld = ldContext(site)
  const listed = new Map<string, string>()
  if (!gone) {
    for (const list of collection.lists) {
      for (const [code, page] of shownOn(list.page)) {
        if (hasDraft(page)) {
          keep(page)
          continue
        }
        const source = listed.get(page) ?? (await readSite(root, page))
        if (source === null) continue
        const view = viewOf(code)
        const viewList = view.lists.find((l) => l.id === list.id)!
        const urlOf = linkIn(code)
        let html: string
        try {
          html = renderList(source, view, viewList, urlOf, collection)
        } catch (error) {
          // A translation whose page no longer has the list is left as it is.
          if (page === list.page) throw error
          continue
        }
        // One description per page: the list that shows the most entries there.
        const fullest = view.lists
          .filter((l) => l.page === list.page)
          .reduce((a, b) =>
            entriesFor(view, b, collection).length > entriesFor(view, a, collection).length ? b : a
          )
        const data =
          fullest.id === list.id
            ? listLd(view, entriesFor(view, viewList, collection), ld, urlOf)
            : null
        listed.set(page, withListLd(html, `${collection.id}/${list.id}`, data))
      }
    }
    for (const single of collection.singles ?? []) {
      for (const [code, page] of shownOn(single.page)) {
        if (hasDraft(page)) {
          keep(page)
          continue
        }
        const source = listed.get(page) ?? (await readSite(root, page))
        if (source === null) continue
        listed.set(page, renderSingle(source, viewOf(code), single))
      }
    }
    for (const [page, html] of listed) {
      if (html !== (await readSite(root, page))) {
        writes.push({ path: page, content: html })
        written.push(page)
      }
    }
  }

  // Entry pages, in every language the entry has one in.
  const outputs = new Map<string, string>()
  const urls = new Map<string, Map<string, string>>()
  if (pages) {
    const template = await readSite(root, pages.template)
    if (template === null) throw new Error(`The entry page design ${pages.template} is missing.`)
    for (const code of codes) {
      const design = await designIn(root, pages, template, code, langs)
      const home = await readSite(root, langs.homeOf(code))
      const firstList = collection.lists[0]
      const listPage = firstList
        ? (shownOn(firstList.page).find(([c]) => c === code)?.[1] ?? firstList.page)
        : null
      const language = site.languages.find((l) => l.code === code)
      const ctx: PageContext = {
        site,
        ld,
        homeNodes: home ? pageSiteNodes(home) : [],
        // Compared as link paths are: with a trailing slash (/team.html/).
        listUrl: listPage ? addressOfFile(listPage).replace(/([^/])$/, '$1/') : null,
        templatePath: design.path,
        ...(analysis ? { lang: code, locale: language?.locale || defaultOgLocale(code) } : {})
      }
      const view = viewOf(code)
      const own = new Map<string, string>()
      for (const entry of view.entries) {
        const url = urlIn(original.get(entry.id)!, code)
        if (!url) continue
        const alternates = analysis
          ? alternatesOf(original.get(entry.id)!, codes, urlIn, langs)
          : []
        outputs.set(
          fileOfPath(url),
          renderEntryPage(design.source, view, entry, url, { ...ctx, alternates })
        )
        own.set(entry.id, url)
      }
      urls.set(code, own)
    }
  }
  const owned = await ownedEntryPages(root, collection.id)
  const conflicts: string[] = []
  for (const path of outputs.keys()) {
    if (!owned.has(path) && (await readSite(root, path)) !== null) conflicts.push(path)
  }
  if (conflicts.length)
    throw new Error(
      `These pages already exist and weren’t made by this collection, so they won’t be overwritten: ${conflicts.join(', ')}. Change the slug or the address pattern.`
    )
  for (const [path, html] of outputs) {
    if (html !== (await readSite(root, path))) {
      writes.push({ path, content: html })
      written.push(path)
    }
  }

  // Pages no longer made: removed, their address redirected to the entry's new page (in the
  // same language, else its original), or to the page that lists the collection.
  const redirectsBefore = await readSite(root, '_redirects')
  const redirects = readRedirects(redirectsBefore, COLLECTIONS_BLOCK)
  const fallback = collection.lists[0] ? addressOfFile(collection.lists[0].page) : '/'
  const listIn = (code: string): string | null => {
    const first = collection.lists[0]
    const page = first && shownOn(first.page).find(([c]) => c === code)?.[1]
    return page ? addressOfFile(page) : null
  }
  for (const [path, entryId] of owned) {
    if (outputs.has(path)) continue
    writes.push({ path, content: null })
    removed.push(path)
    const code = langs.codeOf(path)
    redirects[addressOfFile(path)] =
      urls.get(code)?.get(entryId) ?? urls.get(base)?.get(entryId) ?? listIn(code) ?? fallback
  }
  // A live address must not redirect, and chains collapse to their end.
  for (const own of urls.values()) for (const url of own.values()) delete redirects[url]
  for (const from of Object.keys(redirects)) {
    let to = redirects[from]
    for (let hops = 0; redirects[to] && hops < 10; hops++) to = redirects[to]
    if (to === from) delete redirects[from]
    else redirects[from] = to
  }
  const redirectsText = writeRedirects(redirectsBefore, redirects, COLLECTIONS_BLOCK)
  if (redirectsText !== null && redirectsText !== redirectsBefore) {
    writes.push({ path: '_redirects', content: redirectsText })
    written.push('_redirects')
  }
  const htaccess = await htaccessWrite(root, site, redirects, COLLECTIONS_BLOCK)
  if (htaccess) {
    writes.push(htaccess)
    written.push('.htaccess')
  }

  return { writes, written, removed, kept, harvested }
}

// ---------- Languages ----------

/** How a collection sits on a site's languages. */
interface Langs {
  /** The language of the collection's own values. */
  base: string
  /** Every language pages are written in: the base one first. */
  codes: string[]
  /** Null on a site in one language. */
  analysis: Analysis | null
  site: SiteSettings
  codeOf: (path: string) => string
  /** A language's folder ('' for the root one). */
  folderOf: (code: string) => string
  /** A language's home page (for its site-wide structured data). */
  homeOf: (code: string) => string
  /** Addresses in a language: links to pages (and entry pages) go to that language's. */
  localizer: (
    code: string,
    urlIn: (entry: CollectionEntry, code: string) => string | null
  ) => (href: string) => string
}

async function languagesFor(
  root: string,
  site: SiteSettings,
  collection: Collection
): Promise<Langs> {
  const multi = site.languages.length > 1
  const analysis = multi ? await analyzeLanguages(root, site) : null
  const rootCode = rootLanguage(site.languages)?.code ?? ''
  const codeOf = (path: string): string =>
    multi ? (languageOfPath(path, site.languages)?.code ?? rootCode) : ''
  const first = collection.lists[0]?.page ?? collection.entryPages?.template ?? 'index.html'
  const base = codeOf(first)
  const folderOf = (code: string): string =>
    site.languages.find((language) => language.code === code)?.path ?? ''
  const pageSet = new Set(analysis?.pages ?? [])
  return {
    base,
    codes: multi ? [base, ...site.languages.map((l) => l.code).filter((c) => c !== base)] : [''],
    analysis,
    site,
    codeOf,
    folderOf,
    homeOf: (code) => {
      const own = `${folderOf(code)}index.html`
      if (!analysis || pageSet.has(own)) return own
      return analysis.pages.find((page) => analysis.codeOf.get(page) === code) ?? 'index.html'
    },
    localizer: (code, urlIn) => {
      if (!analysis || code === base) return (href) => href
      return (href) => {
        const link = resolveLink(href, 'index.html', site)
        if (!link) return href
        const hash = link.hash ? `#${link.hash}` : ''
        // An entry's page: the same entry's page in this language, when it has one.
        const path = normalizePath('/' + link.path)
        const entry = collection.entries.find((e) => urlIn(e, base) === path)
        if (entry) return (urlIn(entry, code) ?? path) + hash
        const file = fileFor(link.path, pageSet)
        const target = file ? analysis.groupOf.get(file)?.pages[code] : undefined
        return target ? urlOfPage(target, site) + hash : href
      }
    }
  }
}

/** An address pattern moved from one language's folder into another's. */
function movedInto(path: string, from: string, to: string): string {
  const bare = path.replace(/^\/+/, '')
  const inside = from && bare.startsWith(from) ? bare.slice(from.length) : bare
  return to + inside
}

/** The entry page address pattern in a language: its own, or the pattern inside its folder. */
export function patternIn(
  pages: EntryPages,
  code: string,
  langs: Pick<Langs, 'base' | 'folderOf'>
): string {
  if (code === langs.base) return pages.pattern
  const own = pages.patterns?.[code]?.trim()
  if (own) return normalizePath(own)
  return normalizePath(movedInto(pages.pattern, langs.folderOf(langs.base), langs.folderOf(code)))
}

/** Where a language's copy of the entry page design is (whether it exists or not). */
const designPathIn = (template: string, code: string, langs: Langs): string =>
  code === langs.base
    ? template
    : movedInto(template, langs.folderOf(langs.base), langs.folderOf(code))

/**
 * The design a language's entry pages are made from: its own copy of the design page when
 * there is one (with its own wording), else the design with that language's header, footer
 * and navigation, like the blog does.
 */
async function designIn(
  root: string,
  pages: EntryPages,
  template: string,
  code: string,
  langs: Langs
): Promise<{ path: string; source: string; own: boolean }> {
  if (code === langs.base) return { path: pages.template, source: template, own: true }
  const path = designPathIn(pages.template, code, langs)
  const own = await readSite(root, path)
  if (own !== null && !own.includes(`<meta name="${COLLECTION_META}"`))
    return { path, source: own, own: true }
  const reference = langs.homeOf(code)
  const referenceSource = await readSite(root, reference)
  return {
    path: pages.template,
    source:
      referenceSource && reference !== langs.homeOf(langs.base)
        ? languageLayout(template, pages.template, referenceSource, reference)
        : template,
    own: false
  }
}

/** hreflang links between an entry's pages, with the root language's as x-default. */
function alternatesOf(
  entry: CollectionEntry,
  codes: string[],
  urlIn: (entry: CollectionEntry, code: string) => string | null,
  langs: Langs
): string[] {
  const order = (code: string): number => langs.site.languages.findIndex((l) => l.code === code)
  const members = codes
    .map((code) => ({ code, url: urlIn(entry, code) }))
    .filter((m): m is { code: string; url: string } => Boolean(m.url))
    .sort((a, b) => order(a.code) - order(b.code))
  if (members.length < 2) return []
  const rootCode = rootLanguage(langs.site.languages)?.code
  const fallback = members.find((m) => m.code === rootCode) ?? members[0]
  return [...members, { code: 'x-default', url: fallback.url }].map(
    (m) =>
      `<link rel="alternate" hreflang="${escapeAttr(m.code)}" href="${escapeAttr(absolute(langs.site, m.url))}">`
  )
}

/** A collection as one language shows it: translated values, and cards with their own words. */
function viewIn(
  collection: Collection,
  code: string,
  localize: (href: string) => string
): Collection {
  return {
    ...collection,
    entries: collection.entries.map((entry) => ({
      ...entry,
      values: valuesIn(collection, entry, code, localize)
    })),
    lists: collection.lists.map((list) => ({
      ...list,
      card: wordedCard(collection, list, list.wording?.[code])
    }))
  }
}

interface FixedText {
  key: string
  path: number[]
  /** An attribute's text (alt, title, aria-label), or null for the element's own text. */
  attr: string | null
  text: string
  rich: boolean
}

const WORDED_ATTRS = ['alt', 'title', 'aria-label', 'placeholder']

const within = (path: number[], outer: number[]): boolean =>
  outer.length <= path.length && outer.every((n, i) => n === path[i])

/**
 * A card's own words: text and labels that belong to its design rather than to a field
 * ("Read the case study", "Partner since"). A link field only sets an address, so the words
 * of its link are the card's.
 */
export function fixedTexts(collection: Collection, list: CollectionList): FixedText[] {
  const fragment = parseFragment(list.card, { sourceCodeLocationInfo: true })
  const card = fragment.childNodes.find(isElement)
  if (!card) return []
  const linkKeys = new Set(collection.fields.filter((f) => f.type === 'link').map((f) => f.key))
  const covering = [
    ...Object.entries(list.bindings)
      .filter(([key]) => !linkKeys.has(key) && collection.fields.some((f) => f.key === key))
      .map(([, path]) => path),
    ...(list.slots ?? []).filter((slot) => slot.attr === null).map((slot) => slot.path)
  ]
  const found: FixedText[] = []
  const visit = (element: Element): void => {
    const path = pathFrom(card, element) ?? []
    if (covering.some((outer) => within(path, outer))) return
    if (/^(svg|script|style|template)$/.test(element.tagName)) return
    for (const name of WORDED_ATTRS) {
      const value = attr(element, name)
      if (value?.trim())
        found.push({ key: `${path.join('.')}@${name}`, path, attr: name, text: value, rich: false })
    }
    const holdsField = covering.some((inner) => within(inner, path))
    if (!holdsField && holdsText(element)) {
      const { value, rich } = textValue(list.card, element)
      if (plain(value.replace(/<[^>]+>/g, ' ')))
        found.push({ key: path.join('.'), path, attr: null, text: value, rich })
      return
    }
    children(element).forEach(visit)
  }
  visit(card)
  return found
}

/** A list's card with its own words in a language. */
function wordedCard(
  collection: Collection,
  list: CollectionList,
  texts: Record<string, string> | undefined
): string {
  if (!texts || !Object.keys(texts).length) return list.card
  const fragment = parseFragment(list.card, { sourceCodeLocationInfo: true })
  const card = fragment.childNodes.find(isElement)
  if (!card) return list.card
  const patches: Patch[] = []
  for (const fixed of fixedTexts(collection, list)) {
    const text = texts[fixed.key]
    if (text === undefined || !text.trim()) continue
    const element = follow(card, fixed.path)
    if (!element) continue
    if (fixed.attr) {
      patches.push(...attrPatches(list.card, element, { [fixed.attr]: text }))
      continue
    }
    const holder = textHolder(element)
    const at = holder.sourceCodeLocation
    if (at?.startTag && at.endTag)
      patches.push({
        start: at.startTag.endOffset,
        end: at.endTag.startOffset,
        text: fixed.rich ? safeInline(text) : escapeText(text)
      })
  }
  return applyPatches(list.card, patches)
}

/**
 * Reads what a language's page shows in a list before the collection first writes it there:
 * the card's own words, and entry values that differ from the collection's (translated by hand
 * or by an AI before the list was a collection). Items are matched to entries by their slug
 * in an id or anchor, else by image, else by order.
 */
function harvest(
  collection: Collection,
  list: CollectionList,
  code: string,
  source: string,
  page: string
): void {
  const wording: Record<string, string> = {}
  list.wording = { ...list.wording, [code]: wording }
  let container: Element
  try {
    container = containerIn(parseWithLocations(source), collection, list)
  } catch {
    return
  }
  const design = parseFragment(list.card).childNodes.find(isElement)
  const items = children(container).filter((item) => item.tagName === design?.tagName)
  if (!items.length) return

  for (const fixed of fixedTexts(collection, list)) {
    const element = follow(items[0], fixed.path)
    if (!element) continue
    const value = fixed.attr
      ? (attr(element, fixed.attr) ?? '')
      : holdsText(element)
        ? textValue(source, element).value
        : ''
    if (plain(value) && plain(value) !== plain(fixed.text)) wording[fixed.key] = value
  }

  const shown = entriesFor(collection, list)
  const slugSlot = (list.slots ?? []).find((slot) => slot.attr && slot.template.includes('{slug}'))
  const imageKey = collection.fields.find((f) => f.type === 'image' && list.bindings[f.key])?.key
  const used = new Set<string>()
  const entryOf = (item: Element, index: number): CollectionEntry | undefined => {
    if (slugSlot) {
      const element = follow(item, slugSlot.path)
      const value = element && attr(element, slugSlot.attr!)
      const [before, after] = slugSlot.template.split('{slug}')
      if (value?.startsWith(before) && value.endsWith(after)) {
        const slug = value.slice(before.length, value.length - after.length)
        const found = shown.find((e) => e.slug === slug && !used.has(e.id))
        if (found) return found
      }
    }
    if (imageKey) {
      const element = follow(item, list.bindings[imageKey])
      const img =
        element && (element.tagName === 'img' ? element : find(element, (e) => e.tagName === 'img'))
      const src = img ? rootAbsolute(attr(img, 'src') ?? '', page) : ''
      const found =
        src &&
        shown.find(
          (e) =>
            !used.has(e.id) &&
            typeof e.values[imageKey] === 'object' &&
            (e.values[imageKey] as ImageValue).src === src
        )
      if (found) return found
    }
    const byOrder = shown[index]
    return byOrder && !used.has(byOrder.id) ? byOrder : undefined
  }

  const now = new Date().toISOString()
  items.forEach((item, index) => {
    const entry = entryOf(item, index)
    if (!entry) return
    used.add(entry.id)
    const translation: EntryTranslation = entry.translations?.[code] ?? {
      values: {},
      from: {},
      modified: now
    }
    let found = false
    for (const field of collection.fields) {
      const path = list.bindings[field.key]
      if (!path || !translatable(field) || field.type === 'link') continue
      if (wordsOf(translation.values[field.key])) continue
      const element = follow(item, path)
      if (!element) continue
      const value = readValue(source, { type: field.type, path, element }, element, page)
      const own = entry.values[field.key]
      if (field.type === 'image') {
        const alt = typeof value === 'object' ? value.alt : ''
        if (!alt.trim() || alt.trim() === wordsOf(own)) continue
        translation.values[field.key] = { src: '', alt }
      } else {
        const text = typeof value === 'string' ? value : ''
        if (!plain(text) || titleText(text) === titleText(own)) continue
        translation.values[field.key] = text
      }
      translation.from[field.key] = originalKey(own)
      found = true
    }
    if (found) {
      translation.modified = now
      entry.translations = { ...entry.translations, [code]: translation }
    }
  })
}

/** What the app shows for translating a collection: languages, card words, designs. */
export async function collectionLanguages(root: string, id: string): Promise<CollectionLanguages> {
  const collection = await readCollection(root, id)
  const site = await getSiteSettings(root)
  if (site.languages.length < 2)
    return { base: '', languages: [], lists: [], designs: {}, patterns: {} }
  const langs = await languagesFor(root, site, collection)
  const designs: CollectionLanguages['designs'] = {}
  const patterns: CollectionLanguages['patterns'] = {}
  const pages = collection.entryPages
  if (pages) {
    for (const code of langs.codes) {
      const path = designPathIn(pages.template, code, langs)
      const own = code === langs.base || (await readSite(root, path)) !== null
      designs[code] = { path: own ? path : pages.template, own }
      patterns[code] = patternIn(pages, code, langs)
    }
  }
  return {
    base: langs.base,
    languages: site.languages,
    lists: collection.lists.map((list) => {
      const group = langs.analysis?.groupOf.get(list.page)
      return {
        id: list.id,
        page: list.page,
        texts: fixedTexts(collection, list).map(({ key, text }) => ({ key, text })),
        pages: group ? { ...group.pages } : { [langs.base]: list.page }
      }
    }),
    designs,
    patterns
  }
}

/**
 * A copy of the entry page design in a language's folder, with that language's header, footer
 * and navigation: its own text (a "Back to all work" link) can then be translated in the page
 * editor. Kept off the published site, like the design itself.
 */
export async function copyEntryDesign(root: string, id: string, code: string): Promise<string> {
  const collection = await readCollection(root, id)
  const pages = collection.entryPages
  if (!pages) throw new Error('This collection has no entry pages.')
  const site = await getSiteSettings(root)
  const langs = await languagesFor(root, site, collection)
  if (code === langs.base || !site.languages.some((l) => l.code === code))
    throw new Error(`“${code}” isn’t another language of the site.`)
  const template = await readSite(root, pages.template)
  if (template === null) throw new Error(`The entry page design ${pages.template} is missing.`)
  const path = designPathIn(pages.template, code, langs)
  if ((await readSite(root, path)) !== null) throw new Error(`${path} exists already.`)
  const design = await designIn(root, pages, template, code, langs)
  let source = relocate(design.source, design.path)
  const document = parseWithLocations(source)
  const html = find(document, (e) => e.tagName === 'html')
  if (html?.sourceCodeLocation?.startTag)
    source = applyPatches(source, attrPatches(source, html, { lang: code }))
  await writeFiles(
    root,
    [{ path, content: source }],
    `Collection: ${collection.name} design (${code})`
  )
  const fresh = await getSiteSettings(root)
  if (isPublished(fresh, path))
    await saveSiteSettings(root, {
      deploy: { exclude: [...fresh.deploy.exclude, pagePattern(path)] }
    })
  return path
}

// ---------- Changes from the app ----------

function checkEntries(collection: Collection): void {
  const slugs = new Set<string>()
  for (const entry of collection.entries) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug))
      throw new Error(`“${entry.slug}” can’t be used in an address: use a-z, 0-9 and dashes.`)
    if (slugs.has(entry.slug)) throw new Error(`Two entries use the slug “${entry.slug}”.`)
    slugs.add(entry.slug)
  }
  // Each language's addresses are unique among themselves, too.
  const codes = new Set(collection.entries.flatMap((e) => Object.keys(e.translations ?? {})))
  for (const code of codes) {
    const taken = new Set<string>()
    for (const entry of collection.entries) {
      const own = entry.translations?.[code]?.slug
      if (own && !isSlug(own))
        throw new Error(`“${own}” can’t be used in an address: use a-z, 0-9 and dashes.`)
      const slug = slugIn(entry, code)
      if (taken.has(slug)) throw new Error(`Two entries use the slug “${slug}” in ${code}.`)
      taken.add(slug)
    }
  }
}

/**
 * Sets translations into one language. A changed value remembers the original it was
 * translated from; "up to date" takes every original as it is now.
 */
export function applyTranslations(
  before: Collection,
  collection: Collection,
  update: CollectionTranslationUpdate
): void {
  const code = update.language
  const basis = update.basis
  if (
    basis &&
    (before.entries.length !== Object.keys(basis).length ||
      before.entries.some((entry) => basis[entry.id] !== entry.modified))
  )
    throw new Error(
      `The entries of “${collection.name}” changed since they were shown here (an assistant or another window changed them). They are shown again now: save once more to add your change.`
    )
  const now = new Date().toISOString()
  const fields = collection.fields.filter(translatable)
  for (const change of update.entries ?? []) {
    const entry = collection.entries.find((e) => e.id === change.id)
    if (!entry) throw new Error(`No entry with id ${change.id}.`)
    const old = entry.translations?.[code]
    const next: EntryTranslation = {
      values: {},
      from: {},
      ...(change.slug?.trim() ? { slug: change.slug.trim() } : {}),
      modified: old?.modified ?? now
    }
    for (const field of fields) {
      const given = change.values[field.key]
      const value: FieldValue | undefined =
        field.type === 'image'
          ? given && typeof given === 'object'
            ? { src: String(given.src ?? ''), alt: String(given.alt ?? '') }
            : undefined
          : typeof given === 'string'
            ? given
            : undefined
      const empty =
        value === undefined ||
        (typeof value === 'string' ? !value.trim() : !value.src && !value.alt.trim())
      if (empty) continue
      next.values[field.key] = value
      const same = originalKey(old?.values[field.key]) === originalKey(value)
      next.from[field.key] =
        same && old?.from[field.key] !== undefined
          ? old.from[field.key]
          : originalKey(entry.values[field.key])
    }
    if (JSON.stringify({ ...old, modified: '' }) !== JSON.stringify({ ...next, modified: '' }))
      next.modified = now
    const translations = { ...entry.translations }
    if (Object.keys(next.values).length || next.slug) translations[code] = next
    else delete translations[code]
    entry.translations = Object.keys(translations).length ? translations : undefined
  }
  for (const id of update.upToDate ?? []) {
    const entry = collection.entries.find((e) => e.id === id)
    const translation = entry?.translations?.[code]
    if (!entry || !translation) continue
    for (const key of Object.keys(translation.values))
      translation.from[key] = originalKey(entry.values[key])
    translation.modified = now
  }
  checkEntries(collection)
}

/** Keeps values to the collection's fields and their types. */
function cleanValues(
  collection: Collection,
  values: Record<string, FieldValue>
): Record<string, FieldValue> {
  const clean: Record<string, FieldValue> = {}
  for (const field of collection.fields) {
    const value = values[field.key]
    if (field.type === 'image') {
      const image = value && typeof value === 'object' ? value : { src: '', alt: '' }
      clean[field.key] = { src: String(image.src ?? ''), alt: String(image.alt ?? '') }
    } else {
      clean[field.key] = typeof value === 'string' ? value : ''
    }
  }
  return clean
}

const SWAPPABLE: Record<CollectionFieldType, CollectionFieldType[]> = {
  text: ['text', 'richtext', 'number', 'date'],
  richtext: ['richtext', 'text'],
  number: ['number', 'text'],
  date: ['date', 'text'],
  image: ['image'],
  link: ['link'],
  list: ['list'],
  longtext: ['longtext']
}

type EntryDraft = NonNullable<CollectionUpdate['entries']>[number]

/**
 * Sets a collection's entries from the app's (or the AI's) list: known ids keep their id,
 * new ones get one, an empty slug is made from the entry's name (unique in the collection).
 */
export function applyEntries(
  before: Collection,
  collection: Collection,
  entries: EntryDraft[]
): void {
  const now = new Date().toISOString()
  const previous = new Map(before.entries.map((entry) => [entry.id, entry]))
  const taken = new Set(entries.map((entry) => (entry.slug || '').trim()).filter(Boolean))
  collection.entries = entries.map((entry) => {
    const values = cleanValues(collection, entry.values ?? {})
    const old = entry.id ? previous.get(entry.id) : undefined
    const slug =
      (entry.slug || '').trim() ||
      uniqueSlug(titleText(values[collection.titleField]) || 'item', taken)
    const next: CollectionEntry = {
      id: old?.id ?? newId(),
      slug,
      status: entry.status === 'draft' ? 'draft' : 'published',
      values,
      modified: old?.modified ?? now,
      // Translations are changed on their own (applyTranslations), never dropped here.
      ...(old?.translations ? { translations: old.translations } : {})
    }
    if (!old || JSON.stringify(old) !== JSON.stringify({ ...next, modified: old.modified }))
      next.modified = now
    return next
  })
  checkEntries(collection)
}

/** Saves a change to a collection and writes it into the site. */
export async function updateCollection(
  root: string,
  id: string,
  update: CollectionUpdate
): Promise<{ collection: Collection; generated: CollectionGenerate }> {
  const before = await readCollection(root, id)
  const collection: Collection = structuredClone(before)
  if (update.name !== undefined) {
    const name = update.name.trim()
    if (!name) throw new Error('Give the collection a name.')
    const others = (await readCollections(root)).filter((c) => c.id !== id)
    if (others.some((c) => c.name.toLowerCase() === name.toLowerCase()))
      throw new Error(`There is a collection called “${name}” already.`)
    collection.name = name
  }
  if (update.fields) {
    // Labels and compatible types only: a field's place in the card stays where it was read.
    collection.fields = collection.fields.map((field) => {
      const change = update.fields!.find((f) => f.key === field.key)
      if (!change) return field
      const type = SWAPPABLE[field.type].includes(change.type) ? change.type : field.type
      const next: CollectionField = {
        key: field.key,
        label: change.label.trim() || field.label,
        type
      }
      const translate = change.translate ?? field.translate
      if (translate !== undefined && canTranslate(next)) next.translate = translate
      return next
    })
  }
  for (const added of update.addFields ?? []) {
    const label = added.label.trim()
    if (!label) throw new Error('Give the new field a name.')
    if (collection.fields.some((f) => f.label.toLowerCase() === label.toLowerCase()))
      throw new Error(`There is a field called “${label}” already.`)
    const key = keyOf(label, new Set(collection.fields.map((f) => f.key)))
    collection.fields.push({ key, label, type: added.type })
    for (const entry of collection.entries)
      entry.values[key] = added.type === 'image' ? { src: '', alt: '' } : ''
  }
  if (update.titleField !== undefined) {
    if (!collection.fields.some((f) => f.key === update.titleField))
      throw new Error('Unknown field.')
    collection.titleField = update.titleField
  }
  if (update.translations) {
    if (collection.source)
      throw new Error(
        `The entries of “${collection.name}” are read from ${collection.source.path}: translate them there (columns like title.${update.translations.language}), then refresh.`
      )
    const site = await getSiteSettings(root)
    if (!site.languages.some((l) => l.code === update.translations!.language))
      throw new Error(`“${update.translations.language}” isn’t one of the site’s languages.`)
    applyTranslations(before, collection, update.translations)
  }
  for (const change of update.wording ?? []) {
    const list = collection.lists.find((l) => l.id === change.list)
    if (!list) throw new Error('Unknown list.')
    const keys = new Set(fixedTexts(collection, list).map((fixed) => fixed.key))
    list.wording = {
      ...list.wording,
      [change.language]: Object.fromEntries(
        Object.entries(change.texts).filter(([key, text]) => keys.has(key) && text.trim())
      )
    }
  }
  if (update.entries) {
    if (collection.source)
      throw new Error(
        `The entries of “${collection.name}” are read from ${collection.source.path}: change them there, then refresh.`
      )
    const basis = update.basis
    if (
      basis &&
      (before.entries.length !== Object.keys(basis).length ||
        before.entries.some((entry) => basis[entry.id] !== entry.modified))
    )
      throw new Error(
        `The entries of “${collection.name}” changed since they were shown here (an assistant or another window changed them). They are shown again now: save once more to add your change.`
      )
    applyEntries(before, collection, update.entries)
  }
  if (update.source !== undefined) {
    if (update.source) {
      const path = update.source.path.trim().replace(/^\/+/, '')
      const { entries } = await readSource(root, collection, path)
      collection.entries = entries
      checkEntries(collection)
      collection.source = { path, read: new Date().toISOString() }
      await keepPrivate(root, path)
    } else {
      collection.source = null
    }
  }
  if (update.schema !== undefined) {
    if (update.schema && !SCHEMA_PROPS[update.schema.type])
      throw new Error('Unknown kind of entry.')
    const given = update.schema && Object.keys(update.schema.props).length
    collection.schema = update.schema && {
      type: update.schema.type,
      props: !given
        ? guessProps(update.schema.type, collection.fields, collection.titleField)
        : Object.fromEntries(
            Object.entries(update.schema.props).filter(
              ([prop, key]) =>
                SCHEMA_PROPS[update.schema!.type].some((p) => p.prop === prop) &&
                collection.fields.some((f) => f.key === key)
            )
          )
    }
  }
  const unmarking: FileWrite[] = []
  if (update.removeLists?.length || update.removeSingles?.length) {
    unmarking.push(
      ...(await unmark(root, collection, update.removeLists ?? [], update.removeSingles ?? []))
    )
    collection.lists = collection.lists.filter((l) => !update.removeLists?.includes(l.id))
    collection.singles = (collection.singles ?? []).filter(
      (s) => !update.removeSingles?.includes(s.id)
    )
  }
  if (update.lists) {
    collection.lists = collection.lists.map((list) => {
      const change = update.lists!.find((l) => l.id === list.id)
      if (!change) return list
      const known = (field?: string): boolean =>
        Boolean(field && collection.fields.some((f) => f.key === field))
      return {
        ...list,
        sort: change.sort && known(change.sort.field) ? change.sort : null,
        limit: change.limit && change.limit > 0 ? Math.floor(change.limit) : null,
        filter:
          change.filter && known(change.filter.field) && change.filter.value.trim()
            ? { field: change.filter.field, value: change.filter.value.trim() }
            : null
      }
    })
  }
  if (update.entryPages !== undefined) {
    if (update.entryPages) {
      const pages = update.entryPages
      if (!pages.template) throw new Error('Choose the page entry pages are made from.')
      if ((await readSite(root, pages.template)) === null)
        throw new Error(`${pages.template} isn’t in the site folder.`)
      collection.entryPages = {
        template: pages.template,
        pattern: normalizePattern(pages.pattern),
        bindings: Object.fromEntries(
          Object.entries(pages.bindings).filter(([key]) =>
            collection.fields.some((f) => f.key === key)
          )
        ) as Record<string, ElementLocator>,
        cardLink:
          pages.cardLink &&
          collection.fields.some((f) => f.key === pages.cardLink && f.type === 'link')
            ? pages.cardLink
            : null
      }
      const patterns = Object.fromEntries(
        Object.entries(pages.patterns ?? {})
          .filter(([, pattern]) => pattern.trim())
          .map(([code, pattern]) => [code, normalizePattern(pattern)])
      )
      if (Object.keys(patterns).length) collection.entryPages.patterns = patterns
      await retireTemplate(root, collection.entryPages.template, before.entryPages?.template)
    } else {
      collection.entryPages = null
    }
  }
  if (unmarking.length) await writeFiles(root, unmarking, `Collection: ${collection.name}`)
  const generated = await generateCollection(root, collection)
  await writeCollection(root, collection)
  return { collection, generated }
}

/**
 * The page entry pages are made from is their design, not a page of the site: it comes off
 * the published site once, when first chosen. The home page never does.
 */
async function retireTemplate(root: string, template: string, previous?: string): Promise<void> {
  if (template === previous || /^index\.html?$/i.test(template)) return
  const site = await getSiteSettings(root)
  if (!isPublished(site, template)) return
  await saveSiteSettings(root, {
    deploy: { exclude: [...site.deploy.exclude, pagePattern(template)] }
  })
}

/** Deletes a collection: its entry pages go, its lists keep the cards they show now. */
export async function deleteCollection(root: string, id: string): Promise<CollectionGenerate> {
  const collection = await readCollection(root, id)
  const generated = await generateCollection(root, collection, true)
  // The marks come off, so the page editor can edit those parts as plain HTML again.
  const writes = await unmark(root, collection, null, null)
  if (writes.length) await writeFiles(root, writes, `Collection removed: ${collection.name}`)
  await unlink(fileOf(root, id)).catch(() => {})
  return generated
}

/** The collection whose list holds this element (for the page editor's right-click). */
export async function collectionAround(
  root: string,
  element: Element
): Promise<{ id: string; name: string } | null> {
  for (
    let node: Element | null = element;
    node && 'tagName' in node;
    node = node.parentNode as Element | null
  ) {
    const mark = attr(node, COLLECTION_ATTR)
    if (!mark) continue
    const id = mark.split('/')[0]
    try {
      const collection = await readCollection(root, id)
      return { id, name: collection.name }
    } catch {
      return null
    }
  }
  return null
}

/** The number of items of the repeating list around an element, if it's in one. */
export function listItemsAround(source: string, n: number): number | null {
  const list = listAt(source, n)
  if (!list || list.container.attrs.some((a) => a.name === COLLECTION_ATTR)) return null
  return list.items.length
}

// ---------- Showing a collection in another list ----------

const compatible = (a: CollectionFieldType, b: CollectionFieldType): boolean =>
  a === b || (TEXTISH.has(a) && TEXTISH.has(b))
const TEXTISH = new Set<CollectionFieldType>(['text', 'richtext', 'number', 'date'])

const sameValue = (a: FieldValue | undefined, b: FieldValue | undefined): boolean => {
  if (a === undefined || b === undefined) return false
  if (typeof a !== 'string' || typeof b !== 'string')
    return typeof a === 'object' && typeof b === 'object' && a.src === b.src && a.src !== ''
  const x = titleText(a).toLowerCase()
  return x !== '' && x === titleText(b).toLowerCase()
}

interface Matched {
  list: { container: Element; items: Element[]; document: Document }
  read: ReadList
  collection: Collection
  /** The entry each item shows (by title, else by order), or null. */
  assigned: (CollectionEntry | null)[]
  matched: number
  targets: Record<string, string>
}

/** How a list on a page lines up with a collection: its items with entries, its parts with fields. */
async function matchItems(root: string, page: string, n: number, id: string): Promise<Matched> {
  const source = await readPage(root, page)
  const list = listAt(source, n)
  if (!list) throw new Error('This isn’t inside a repeating list.')
  if (list.container.attrs.some((a) => a.name === COLLECTION_ATTR))
    throw new Error('This list is a collection already.')
  const collection = await readCollection(root, id)
  const entries = collection.entries.filter((e) => e.status === 'published')
  const first = readList(source, list.container, list.items, page)

  // Items to entries: the part that reads like the entries' titles decides; the rest by order.
  let best: { key: string; hits: number } | null = null
  for (const field of first.fields.filter((f) => TEXTISH.has(f.type))) {
    const hits = first.rows.filter((row) =>
      entries.some((e) => sameValue(row[field.key], e.values[collection.titleField]))
    ).length
    if (hits && (!best || hits > best.hits)) best = { key: field.key, hits }
  }
  const assigned: (CollectionEntry | null)[] = first.rows.map(() => null)
  const used = new Set<string>()
  if (best) {
    first.rows.forEach((row, i) => {
      const entry = entries.find(
        (e) => !used.has(e.id) && sameValue(row[best!.key], e.values[collection.titleField])
      )
      if (entry) {
        assigned[i] = entry
        used.add(entry.id)
      }
    })
  }
  const matched = assigned.filter(Boolean).length
  const rest = entries.filter((e) => !used.has(e.id))
  assigned.forEach((entry, i) => {
    if (!entry) assigned[i] = rest.shift() ?? null
  })

  // With the slugs known, ids and anchors that carry them become slots.
  const tokens = assigned.every(Boolean) ? assigned.map((e) => e!.slug) : null
  const read = readList(source, list.container, list.items, page, tokens)

  // Parts to fields: the field whose values the part repeats, else one with its name.
  const targets: Record<string, string> = {}
  const taken = new Set<string>()
  const scored = read.fields.flatMap((part) =>
    collection.fields
      .filter((field) => compatible(part.type, field.type))
      .map((field) => ({
        part: part.key,
        field: field.key,
        score: read.rows.filter((row, i) =>
          sameValue(row[part.key], assigned[i]?.values[field.key])
        ).length
      }))
      .filter((s) => s.score > 0)
  )
  for (const s of scored.sort((a, b) => b.score - a.score)) {
    if (targets[s.part] !== undefined || taken.has(s.field)) continue
    targets[s.part] = s.field
    taken.add(s.field)
  }
  // A part that repeats no field's values is new: its own text stays (a shorter blurb).
  for (const part of read.fields) if (targets[part.key] === undefined) targets[part.key] = 'new'
  return { list, read, collection, assigned, matched, targets }
}

/** A new field's name: its part's, with the page's when a field has that name already. */
function newLabel(collection: Collection, label: string, page: string): string {
  if (!collection.fields.some((f) => f.label.toLowerCase() === label.toLowerCase())) return label
  const name = page
    .replace(/(^|\/)index\.html?$/i, '$1home')
    .replace(/\.html?$/i, '')
    .split('/')
    .filter(Boolean)
    .pop()
  return `${label} (${name || 'home'})`
}

/** What showing a collection in this list would do, without writing anything. */
export async function matchList(
  root: string,
  page: string,
  n: number,
  id: string
): Promise<ListMatch> {
  const m = await matchItems(root, page, n, id)
  return {
    collection: m.collection.name,
    parts: m.read.fields.map((field) => {
      const value = m.read.rows[0]?.[field.key]
      return {
        ...field,
        label:
          m.targets[field.key] === 'new' ? newLabel(m.collection, field.label, page) : field.label,
        sample: plain(
          typeof value === 'string' ? value.replace(/<[^>]+>/g, ' ') : (value?.src ?? '')
        ),
        target: m.targets[field.key]
      }
    }),
    items: m.read.items.length,
    matched: m.matched,
    published: m.collection.entries.filter((e) => e.status === 'published').length
  }
}

/**
 * Shows a collection in another list (the home page's "What we do" from Services): the list's
 * first item becomes the design, its parts fill from the fields chosen, and parts that are
 * new to the collection become fields, filled from the items they were read from.
 */
export async function addList(
  root: string,
  page: string,
  n: number,
  id: string,
  targets: Record<string, string>,
  labels: Record<string, string> = {}
): Promise<Collection> {
  if (hasDraft(page)) throw new Error('This page has unsaved edits: save or discard them first.')
  const m = await matchItems(root, page, n, id)
  const collection = structuredClone(m.collection)
  const source = await readPage(root, page)
  const keys = new Set(collection.fields.map((f) => f.key))
  const bindings: Record<string, number[]> = {}
  const bound = new Set<string>()
  for (const part of m.read.fields) {
    const target = targets[part.key] ?? m.targets[part.key]
    if (!target) continue
    if (target === 'new') {
      const label = labels[part.key]?.trim() || newLabel(collection, part.label, page)
      const key = keyOf(label, keys)
      collection.fields.push({ key, label, type: part.type })
      const blank: FieldValue = part.type === 'image' ? { src: '', alt: '' } : ''
      for (const entry of collection.entries) {
        const at = m.assigned.findIndex((e) => e?.id === entry.id)
        entry.values[key] = at >= 0 ? (m.read.rows[at][part.key] ?? blank) : blank
      }
      bindings[key] = m.read.bindings[part.key]
      continue
    }
    const field = collection.fields.find((f) => f.key === target)
    if (!field || bound.has(target) || !compatible(part.type, field.type)) continue
    bindings[target] = m.read.bindings[part.key]
    bound.add(target)
  }
  const spans = m.list.items.map((item) => item.sourceCodeLocation!)
  const gap = spans.length > 1 ? source.slice(spans[0].endOffset, spans[1].startOffset) : '\n'
  const listId = `l${Math.max(0, ...collection.lists.map((l) => Number(l.id.slice(1)) || 0)) + 1}`
  const published = collection.entries.filter((e) => e.status === 'published').length
  collection.lists.push({
    id: listId,
    page,
    container: locatorOf(bodyOf(m.list.document)!, m.list.container),
    card: outerOf(source, m.list.items[0]),
    gap: /^\s*$/.test(gap) ? gap : '\n',
    bindings,
    sort: null,
    // A preview of fewer items than there are entries ("the people you will work with")
    // keeps showing that many.
    limit: m.list.items.length < published ? m.list.items.length : null,
    filter: null,
    slots: m.read.slots
  })
  await generateCollection(root, collection)
  await writeCollection(root, collection)
  return collection
}

// ---------- Single values ----------

/** The element the editor numbered `n`, in the page as saved. */
function numbered(source: string, n: number): { element: Element; document: Document } | null {
  const analysis = analyze(source)
  const element = numberedElements(analysis.document)[n - 1]
  return element ? { element, document: analysis.document } : null
}

/** An element that can show one value: text with no other markup inside, an image or a link. */
export const holdsValue = (element: Element): boolean =>
  element.tagName === 'img' || (holdsText(element) && children(textHolder(element)).length === 0)

/** Shows one value of one entry in an element of a page ("from €48,000" in the hero). */
export async function addSingle(
  root: string,
  page: string,
  n: number,
  id: string,
  entryId: string,
  fieldKey: string
): Promise<Collection> {
  if (hasDraft(page)) throw new Error('This page has unsaved edits: save or discard them first.')
  const source = await readPage(root, page)
  const at = numbered(source, n)
  if (!at) throw new Error('That part of the page has changed. Try again.')
  const collection = await readCollection(root, id)
  const field = collection.fields.find((f) => f.key === fieldKey)
  if (!collection.entries.some((e) => e.id === entryId) || !field) throw new Error('Unknown field.')
  const { element } = at
  if (
    field.type === 'image'
      ? element.tagName !== 'img'
      : !holdsValue(element) || element.tagName === 'img'
  )
    throw new Error(
      field.type === 'image' ? 'Choose an image for an image field.' : 'Choose a piece of text.'
    )
  if (attr(element, VALUE_ATTR) !== undefined)
    throw new Error('This shows a collection value already.')
  const singles = collection.singles ?? []
  const single: SingleBinding = {
    id: `s${Math.max(0, ...singles.map((s) => Number(s.id.slice(1)) || 0)) + 1}`,
    page,
    locator: locatorOf(bodyOf(at.document)!, element),
    entryId,
    field: fieldKey
  }
  collection.singles = [...singles, single]
  await generateCollection(root, collection)
  await writeCollection(root, collection)
  return collection
}

/** The collection value shown in this element, if any (the page editor's right-click). */
export async function singleAround(
  root: string,
  element: Element
): Promise<{ id: string; name: string; field: string } | null> {
  const mark = attr(element, VALUE_ATTR)
  if (!mark) return null
  const [id, singleId] = mark.split('/')
  try {
    const collection = await readCollection(root, id)
    const single = collection.singles?.find((s) => s.id === singleId)
    const field = collection.fields.find((f) => f.key === single?.field)
    return single ? { id, name: collection.name, field: field?.label ?? single.field } : null
  } catch {
    return null
  }
}

/** Takes marks off pages: lists (with their JSON-LD) and single values, as they show now. */
async function unmark(
  root: string,
  collection: Collection,
  lists: string[] | null,
  singles: string[] | null
): Promise<FileWrite[]> {
  const pages = new Set([
    ...collection.lists.filter((l) => !lists || lists.includes(l.id)).map((l) => l.page),
    ...(collection.singles ?? [])
      .filter((s) => !singles || singles.includes(s.id))
      .map((s) => s.page)
  ])
  const writes: FileWrite[] = []
  for (const page of pages) {
    let source = await readSite(root, page)
    if (source === null) continue
    const before = source
    const document = parseWithLocations(source)
    const patches: Patch[] = []
    walk(document, (element) => {
      const list = attr(element, COLLECTION_ATTR)
      const value = attr(element, VALUE_ATTR)
      if (list?.startsWith(`${collection.id}/`) && (!lists || lists.includes(list.split('/')[1])))
        patches.push(...attrPatches(source!, element, { [COLLECTION_ATTR]: null }))
      if (
        value?.startsWith(`${collection.id}/`) &&
        (!singles || singles.includes(value.split('/')[1]))
      )
        patches.push(...attrPatches(source!, element, { [VALUE_ATTR]: null }))
      return true
    })
    source = applyPatches(source, patches)
    if (lists)
      for (const list of lists) source = withListLd(source, `${collection.id}/${list}`, null)
    else source = withoutCollectionLd(source, collection.id)
    if (source !== before) writes.push({ path: page, content: source })
  }
  return writes
}

// ---------- Entries from a file ----------

/** Rows of a CSV file (comma or semicolon, quoted fields, a header row). */
export function parseCsv(text: string): Record<string, string>[] {
  const input = text.replace(/^\uFEFF/, '')
  const firstLine = input.split(/\r?\n/, 1)[0] ?? ''
  const delimiter =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < input.length; i++) {
    const c = input[i]
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === delimiter) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && input[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  const [header, ...body] = rows.filter((r) => r.some((c) => c.trim() !== ''))
  if (!header) return []
  return body.map((cells) =>
    Object.fromEntries(header.map((name, i) => [name.trim(), cells[i] ?? '']))
  )
}

const CSV_ESCAPE = (value: string): string =>
  /[",;\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value

/**
 * Columns of a file's rows: slug, status, a column per field (an image's alt in "<key> alt"),
 * then per other language its slug and translated fields ("slug.it", "title.it", "photo alt.it").
 */
function fileRows(collection: Collection, codes: string[]): Record<string, string>[] {
  const fields = collection.fields
  const worded = fields.filter(translatable)
  return collection.entries.map((entry) => {
    const row: Record<string, string> = { slug: entry.slug, status: entry.status }
    for (const field of fields) {
      const value = entry.values[field.key]
      if (field.type === 'image') {
        const image = value && typeof value === 'object' ? value : { src: '', alt: '' }
        row[field.key] = image.src
        row[`${field.key} alt`] = image.alt
      } else row[field.key] = typeof value === 'string' ? value : ''
    }
    for (const code of codes) {
      const translation = entry.translations?.[code]
      row[`slug.${code}`] = translation?.slug ?? ''
      for (const field of worded) {
        const value = translation?.values[field.key]
        if (field.type === 'image') {
          const image = value && typeof value === 'object' ? value : { src: '', alt: '' }
          row[`${field.key}.${code}`] = image.src
          row[`${field.key} alt.${code}`] = image.alt
        } else row[`${field.key}.${code}`] = typeof value === 'string' ? value : ''
      }
    }
    return row
  })
}

/** Entries as CSV (see fileRows for the columns). */
export function toCsv(collection: Collection, codes: string[] = []): string {
  const rows = fileRows(collection, codes)
  const header = rows[0]
    ? Object.keys(rows[0])
    : Object.keys(fileRows({ ...collection, entries: [blankEntry(collection)] }, codes)[0])
  const lines = [header.join(',')]
  for (const row of rows) lines.push(header.map((key) => CSV_ESCAPE(row[key] ?? '')).join(','))
  return lines.join('\n') + '\n'
}

const blankEntry = (collection: Collection): CollectionEntry => ({
  id: '',
  slug: '',
  status: 'published',
  values: Object.fromEntries(
    collection.fields.map((f) => [f.key, f.type === 'image' ? { src: '', alt: '' } : ''])
  ),
  modified: ''
})

/** Entries as JSON: an array of objects, images as {src, alt}; translations as in CSV. */
export function toJson(collection: Collection, codes: string[] = []): string {
  const worded = collection.fields.filter(translatable)
  return (
    JSON.stringify(
      collection.entries.map((entry) => ({
        slug: entry.slug,
        status: entry.status,
        ...Object.fromEntries(collection.fields.map((f) => [f.key, entry.values[f.key] ?? ''])),
        ...Object.fromEntries(
          codes.flatMap((code) => {
            const translation = entry.translations?.[code]
            return [
              [`slug.${code}`, translation?.slug ?? ''],
              ...worded.map((f) => [
                `${f.key}.${code}`,
                translation?.values[f.key] ?? (f.type === 'image' ? { src: '', alt: '' } : '')
              ])
            ]
          })
        )
      })),
      null,
      2
    ) + '\n'
  )
}

/** The site's languages other than the collection's own, for its file's columns. */
async function otherLanguages(root: string, collection: Collection): Promise<string[]> {
  const site = await getSiteSettings(root)
  if (site.languages.length < 2) return []
  const { base } = await languagesFor(root, site, collection)
  return site.languages.map((l) => l.code).filter((code) => code !== base)
}

const squash = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '')

/** Entries read from the collection's file: columns match fields by key or label. */
export async function readSource(
  root: string,
  collection: Collection,
  path: string
): Promise<{ entries: CollectionEntry[]; read: SourceRead }> {
  if (!/\.(csv|json)$/i.test(path)) throw new Error('Choose a .csv or .json file.')
  const codes = await otherLanguages(root, collection)
  const text = await readSite(root, path)
  if (text === null) throw new Error(`${path} isn’t in the site folder.`)
  let rows: Record<string, unknown>[]
  if (/\.json$/i.test(path)) {
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch (error) {
      throw new Error(`${path} isn’t valid JSON: ${(error as Error).message}`)
    }
    const list = Array.isArray(data)
      ? data
      : data && typeof data === 'object'
        ? (Object.values(data as object).find(Array.isArray) as unknown[] | undefined)
        : undefined
    if (!list) throw new Error(`${path} has no list of entries.`)
    rows = list.filter(
      (row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object'
    )
  } else {
    rows = parseCsv(text)
  }
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))]
  // "title.it", "title (it)", "Title [it]": a translation; else the field itself.
  const languageOf = (c: string): { name: string; code: string } | null => {
    const match = /^(.*?)\s*(?:[.:]\s*|\(|\[)([a-z]{2,3}(?:-[a-z0-9]{2,8})*)[)\]]?\s*$/i.exec(c)
    return match && codes.some((code) => code.toLowerCase() === match[2].toLowerCase())
      ? {
          name: match[1],
          code: codes.find((code) => code.toLowerCase() === match[2].toLowerCase())!
        }
      : null
  }
  const column = (field: CollectionField, alt = false, code?: string): string | undefined =>
    columns.find((c) => {
      const lang = languageOf(c)
      if ((lang?.code ?? undefined) !== code) return false
      const name = lang ? lang.name : c
      return [field.key, field.label].some(
        (wanted) => squash(name) === squash(wanted) + (alt ? 'alt' : '')
      )
    })
  const slugColumn = (code: string): string | undefined =>
    columns.find((c) => {
      const lang = languageOf(c)
      return lang?.code === code && squash(lang.name) === 'slug'
    })
  const used = new Set<string>(columns.filter((c) => /^(slug|status|id)$/i.test(c.trim())))
  for (const field of collection.fields) {
    for (const code of [undefined, ...codes]) {
      if (code && !translatable(field)) continue
      const c = column(field, false, code)
      if (c) used.add(c)
      const a = field.type === 'image' ? column(field, true, code) : undefined
      if (a) used.add(a)
    }
  }
  for (const code of codes) {
    const c = slugColumn(code)
    if (c) used.add(c)
  }
  const str = (value: unknown): string =>
    value === null || value === undefined
      ? ''
      : Array.isArray(value)
        ? value.map(str).join('\n')
        : typeof value === 'object'
          ? ''
          : String(value)
  const known = new Map(collection.entries.map((e) => [e.slug, e]))
  const taken = new Set<string>()
  const now = new Date().toISOString()
  const entries = rows.map((row) => {
    const get = (key?: string): unknown =>
      key === undefined ? undefined : row[key as keyof typeof row]
    const values: Record<string, FieldValue> = {}
    for (const field of collection.fields) {
      const raw = get(column(field))
      if (field.type === 'image') {
        const object =
          raw && typeof raw === 'object' && !Array.isArray(raw)
            ? (raw as Record<string, unknown>)
            : null
        const src = str(object ? (object.src ?? object.url) : raw).trim()
        values[field.key] = {
          src: src && !/^([a-z][a-z0-9+.-]*:|\/)/i.test(src) ? '/' + src.replace(/^\.\//, '') : src,
          alt: str(object ? object.alt : get(column(field, true))).trim()
        }
      } else values[field.key] = str(raw).trim()
    }
    const key = (name: string): string | undefined =>
      Object.keys(row).find((c) => c.trim().toLowerCase() === name)
    const wanted = str(get(key('slug'))).trim()
    const slug = uniqueSlug(
      isSlug(wanted) ? wanted : titleText(values[collection.titleField]) || 'item',
      taken
    )
    const old = known.get(slug)
    const status: EntryStatus = /^(draft|hidden|no|false|0)$/i.test(str(get(key('status'))).trim())
      ? 'draft'
      : 'published'
    // Translations in the file are what the site shows: up to date with its originals.
    const translations: Record<string, EntryTranslation> = {}
    for (const code of codes) {
      const translated: Record<string, FieldValue> = {}
      for (const field of collection.fields.filter(translatable)) {
        if (field.type === 'image') {
          const raw = get(column(field, false, code))
          const object =
            raw && typeof raw === 'object' && !Array.isArray(raw)
              ? (raw as Record<string, unknown>)
              : null
          const src = str(object ? (object.src ?? object.url) : raw).trim()
          const alt = str(object ? object.alt : get(column(field, true, code))).trim()
          if (src || alt)
            translated[field.key] = {
              src:
                src && !/^([a-z][a-z0-9+.-]*:|\/)/i.test(src)
                  ? '/' + src.replace(/^\.\//, '')
                  : src,
              alt
            }
        } else {
          const text = str(get(column(field, false, code))).trim()
          if (text) translated[field.key] = text
        }
      }
      const ownSlug = str(get(slugColumn(code))).trim()
      if (!Object.keys(translated).length && !ownSlug) continue
      const before = known.get(slug)?.translations?.[code]
      const next: EntryTranslation = {
        values: translated,
        ...(ownSlug ? { slug: isSlug(ownSlug) ? ownSlug : slugify(ownSlug) } : {}),
        from: Object.fromEntries(
          Object.keys(translated).map((key) => [key, originalKey(values[key])])
        ),
        modified: before?.modified ?? now
      }
      if (JSON.stringify({ ...before, modified: '' }) !== JSON.stringify({ ...next, modified: '' }))
        next.modified = now
      translations[code] = next
    }
    const entry: CollectionEntry = {
      id: old?.id ?? `f-${slug}`.slice(0, 40),
      slug,
      status,
      values,
      modified: old?.modified ?? now,
      ...(Object.keys(translations).length ? { translations } : {})
    }
    if (
      old &&
      JSON.stringify({ ...old, modified: '' }) !== JSON.stringify({ ...entry, modified: '' })
    )
      entry.modified = now
    return entry
  })
  return {
    entries,
    read: {
      entries: entries.length,
      ignored: columns.filter((c) => !used.has(c)),
      missing: collection.fields.filter((f) => !column(f)).map((f) => f.label)
    }
  }
}

/** Reads the collection's file again and writes the site from it. */
export async function refreshCollection(
  root: string,
  id: string
): Promise<{ collection: Collection; read: SourceRead; generated: CollectionGenerate }> {
  const collection = await readCollection(root, id)
  if (!collection.source) throw new Error('This collection’s entries are entered in CraftPages.')
  const { entries, read } = await readSource(root, collection, collection.source.path)
  collection.entries = entries
  checkEntries(collection)
  collection.source = { ...collection.source, read: new Date().toISOString() }
  const generated = await generateCollection(root, collection)
  await writeCollection(root, collection)
  return { collection, read, generated }
}

/** Writes the entries to a file in the site folder, which they're read from from now on. */
export async function exportCollection(
  root: string,
  id: string,
  path: string
): Promise<Collection> {
  const target = path.trim().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\//, '')
  if (!/\.(csv|json)$/i.test(target)) throw new Error('Choose a .csv or .json file.')
  resolveInWorkspace(root, target)
  const collection = await readCollection(root, id)
  if ((await readSite(root, target)) !== null)
    throw new Error(`${target} exists already: choose it as the file instead, or another name.`)
  const codes = await otherLanguages(root, collection)
  const content = /\.json$/i.test(target) ? toJson(collection, codes) : toCsv(collection, codes)
  await writeFiles(root, [{ path: target, content }], `Collection: ${collection.name} → ${target}`)
  collection.source = { path: target, read: new Date().toISOString() }
  await keepPrivate(root, target)
  await writeCollection(root, collection)
  return collection
}

/** A data file is the collection's source, not a page: it stays off the published site. */
async function keepPrivate(root: string, path: string): Promise<void> {
  const site = await getSiteSettings(root)
  if (!isPublished(site, path)) return
  await saveSiteSettings(root, {
    deploy: { exclude: [...site.deploy.exclude, pagePattern(path)] }
  })
}

/** The site's .csv and .json files, for choosing a collection's file. */
export async function dataFiles(root: string): Promise<string[]> {
  return (await listFiles(root))
    .map((file) => file.path)
    .filter(
      (path) =>
        /\.(csv|json)$/i.test(path) &&
        !path.startsWith(APP_DIR) &&
        !/(^|\/)(node_modules|\.)/.test(path)
    )
    .sort()
}
