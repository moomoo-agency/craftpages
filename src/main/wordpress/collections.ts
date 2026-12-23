import { readFile } from 'fs/promises'
import { join } from 'path'
import { attr, parseWithLocations, textContent, type Element } from '../html/dom'
import { bodyOf, locatorOf } from '../html/locator'
import { numberedElements } from '../html/spots'
import { makeCollection, readCollection, updateCollection } from '../collections'
import { writeFiles } from '../history'
import { readRedirects, saveRedirects } from '../redirects-site'
import type {
  CollectionFieldType,
  ElementLocator,
  EntryPages,
  FieldValue,
  WordPressCollectionImport
} from '../../shared/types'
import type { WpContent, WpEntry, WpField, WpMetaValue, WpPostType, WpUrls } from './export-types'
import { allIn, findIn, hasClass, imageKey, sitePath } from './blog'
import { slugify } from '../../shared/blog-urls'
import { rewriteOrigins } from './clean'

/**
 * WordPress custom post types → collections. The page that lists the entries (the post type
 * archive, else the page with the most of them) gives the card design, through "Make this
 * list a collection". Its fields are matched to WordPress's fields by their values; fields the
 * card doesn't show are added; then every entry comes in from content.json, and the exported
 * single pages become the entry pages.
 */

export type CollectionImport = WordPressCollectionImport

const norm = (text: string): string =>
  text
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()


interface Candidate {
  key: string
  label: string
  type: CollectionFieldType | null
  /** The comparable form for each WordPress entry. */
  compare: (entry: WpEntry) => string
  /** The collection value for each entry. */
  value: (entry: WpEntry, as: CollectionFieldType) => FieldValue | null
}

const SKIP_META = new Set(['footnotes'])

export async function importCollections(
  root: string,
  content: WpContent,
  urls: WpUrls,
  hosts: string[],
  homePath: string,
  onType?: (index: number, count: number, label: string) => void
): Promise<CollectionImport[]> {
  const out: CollectionImport[] = []
  const types = content.postTypes.filter(
    (t) => !t.builtin && content.entries.some((e) => e.type === t.name && e.status === 'publish')
  )
  for (const [index, type] of types.entries()) {
    onType?.(index, types.length, type.label || type.name)
    try {
      out.push(await importType(root, content, urls, type, hosts, homePath))
    } catch (error) {
      console.error(`WordPress import: ${type.name}`, error)
      out.push({
        postType: type.name,
        label: type.label,
        collection: null,
        entries: 0,
        page: null,
        entryPages: null,
        matched: [],
        added: [],
        skipped: [],
        problem: (error as Error).message
      })
    }
  }
  return out
}

async function importType(
  root: string,
  content: WpContent,
  urls: WpUrls,
  type: WpPostType,
  hosts: string[],
  homePath: string
): Promise<CollectionImport> {
  const entries = content.entries
    .filter((e) => e.type === type.name && !e.protected && (e.status === 'publish' || e.status === 'draft'))
    .sort((a, b) =>
      (a.status === 'draft' ? 1 : 0) - (b.status === 'draft' ? 1 : 0) ||
      (a.menuOrder !== b.menuOrder ? a.menuOrder - b.menuOrder : String(b.date).localeCompare(String(a.date)))
    )
  const result: CollectionImport = {
    postType: type.name,
    label: type.label,
    collection: null,
    entries: 0,
    page: null,
    entryPages: null,
    matched: [],
    added: [],
    skipped: []
  }
  const byClass = new Map(entries.map((e) => [`post-${e.id}`, e]))
  const cardsOf = (element: Element): WpEntry | undefined => {
    for (const name of (attr(element, 'class') ?? '').split(/\s+/)) {
      const entry = byClass.get(name)
      if (entry) return entry
    }
    return undefined
  }

  // The page listing them: the archive, else the list page with the most cards.
  const archive = type.archiveUrl ? urls.pages.find((p) => p.url === type.archiveUrl)?.file : null
  const pages = urls.pages
    .filter((p) => p.file && p.kind !== 'single' && p.kind !== 'paged' && p.kind !== 'notfound')
    .map((p) => p.file!)
  let best: { file: string; source: string; cards: Element[]; numbered: Element[] } | null = null
  for (const file of archive ? [archive, ...pages.filter((p) => p !== archive)] : pages) {
    const source = await readFile(join(root, file), 'utf8').catch(() => '')
    if (!source.includes('post-')) continue
    const document = parseWithLocations(source)
    const found = allIn(document, (e) => Boolean(cardsOf(e)))
    // Cards side by side only (one parent): a related-items box inside a card doesn't count.
    const parent = found[0]?.parentNode
    const cards = found.filter((e) => e.parentNode === parent)
    if (cards.length && (!best || (file === archive && cards.length > 1) || cards.length > best.cards.length)) {
      best = { file, source, cards, numbered: numberedElements(document) }
      if (file === archive && cards.length > 1) break
    }
  }
  if (!best) throw new Error(`No page lists the ${type.label.toLowerCase()} as cards.`)
  result.page = best.file

  const n = best.numbered.indexOf(best.cards[0]) + 1
  if (n < 1) throw new Error('The list’s first card couldn’t be found again.')
  const made = await makeCollection(root, best.file, n, type.label)
  result.collection = made.id
  const shown = best.cards.map(cardsOf) as WpEntry[]

  // WordPress values to match against and import.
  const candidates = candidatesFor(content, type, entries, hosts, homePath, result)

  // Match each card field to a WordPress value by comparing what the cards show.
  const mapping = new Map<string, Candidate>()
  const used = new Set<string>()
  for (const field of made.fields) {
    const values = made.entries.map((entry) => entry.values[field.key])
    let pick: { candidate: Candidate; score: number } | null = null
    for (const candidate of candidates) {
      if (used.has(candidate.key)) continue
      let score = 0
      values.forEach((value, i) => {
        const entry = shown[i]
        if (!entry || value === undefined) return
        const wanted = candidate.compare(entry)
        if (!wanted) return
        const have = typeof value === 'string' ? (field.type === 'image' ? imageKey(value) : norm(value)) : imageKey(value.src)
        if (have && have === wanted) score++
      })
      if (score && (!pick || score > pick.score)) pick = { candidate, score }
    }
    if (pick && pick.score >= Math.max(1, Math.ceil(values.length / 2))) {
      mapping.set(field.key, pick.candidate)
      used.add(pick.candidate.key)
      result.matched.push(pick.candidate.label)
    }
  }

  // Fields the card doesn't show.
  const extra = candidates.filter((c) => !used.has(c.key) && c.type && entries.some((e) => {
    const v = c.value(e, c.type!)
    return v && (typeof v === 'string' ? v.trim() : v.src)
  }))
  const labels = new Map(made.fields.map((f) => [f.key, f.label]))
  for (const [key, candidate] of mapping) labels.set(key, candidate.label)
  const taken = new Set([...labels.values()].map((l) => l.toLowerCase()))
  const adding = extra.filter((c) => !taken.has(c.label.toLowerCase()) && Boolean(taken.add(c.label.toLowerCase())))
  await updateCollection(root, made.id, {
    fields: made.fields.map((f) => ({ key: f.key, label: labels.get(f.key)!, type: f.type })),
    addFields: adding.map((c) => ({ label: c.label, type: c.type! }))
  })
  const withFields = await readCollection(root, made.id)
  for (const candidate of adding) {
    const field = withFields.fields.find((f) => f.label === candidate.label)
    if (field) {
      mapping.set(field.key, candidate)
      result.added.push(candidate.label)
    }
  }
  const titleField = [...mapping].find(([, c]) => c.key === 'title')?.[0]

  // Every entry from WordPress. Card fields with no WordPress value keep the first card's.
  const firstValues = made.entries[0]?.values ?? {}
  const empty = (type: CollectionFieldType): FieldValue => (type === 'image' ? { src: '', alt: '' } : '')
  await updateCollection(root, made.id, {
    ...(titleField ? { titleField } : {}),
    entries: entries.map((entry) => {
      const shownAt = shown.indexOf(entry)
      const values: Record<string, FieldValue> = {}
      for (const field of withFields.fields) {
        const candidate = mapping.get(field.key)
        const value = candidate?.value(entry, field.type)
        values[field.key] =
          value ?? (shownAt >= 0 ? made.entries[shownAt].values[field.key] : undefined) ??
          (field.type === 'link' ? firstValues[field.key] ?? '' : empty(field.type))
      }
      return { slug: decodeURIComponent(entry.slug) || slugify(entry.title) || String(entry.id), status: entry.status === 'publish' ? 'published' : 'draft', values }
    })
  })
  result.entries = entries.length

  // Entry pages from the exported single pages.
  const live = entries.filter((e) => e.status === 'publish' && e.file && e.url)
  const sample = live[0]
  if (sample) {
    const path = sitePath(content, sample.url)
    const slug = decodeURIComponent(sample.slug)
    const pattern = path.endsWith(`/${slug}/`) ? path.slice(0, path.length - slug.length - 1) + '{slug}/' : null
    const consistent =
      pattern !== null &&
      live.every((e) => sitePath(content, e.url) === pattern.replace('{slug}', decodeURIComponent(e.slug)))
    if (consistent && pattern) {
      const source = await readFile(join(root, sample.file!), 'utf8')
      const current = await readCollection(root, made.id)
      const found = entryBindings(source, current.fields, mapping, sample)
      const bindings = found.bindings
      // A second entry's page tells the shared parts (header, footer) from the entry's own.
      const other = live.find((e) => e !== sample)
      const otherSource = other ? await readFile(join(root, other.file!), 'utf8').catch(() => '') : ''
      const unmapped = unmappedShare(found, otherSource)
      if (Object.keys(bindings).length && unmapped > 0.25) {
        result.entryPagesNote = { reason: 'unmapped', share: Math.round(unmapped * 100) }
      } else if (Object.keys(bindings).length) {
        const cardLink = current.fields.find(
          (f) => f.type === 'link' && shown.length > 0 &&
            shown.every((e, i) => {
              const v = made.entries[i]?.values[f.key]
              return typeof v === 'string' && v.replace(/\/?$/, '/') === sitePath(content, e.url)
            })
        )?.key
        // The design moves next to the entries (kept off the site by the collection); the
        // exported entry pages make way for the generated ones.
        const folder = pattern.replace(/^\//, '').replace(/\{slug\}\/$/, '')
        const design = `${folder}${type.name.replace(/[^a-z0-9-]+/gi, '-')}-design.html`
        await writeFiles(
          root,
          [
            { path: design, content: source },
            ...live.map((e) => ({ path: e.file!, content: null }))
          ],
          `WordPress import: ${type.label} entry pages`
        )
        const entryPages: EntryPages = { template: design, pattern, bindings, cardLink: cardLink ?? null }
        await updateCollection(root, made.id, { entryPages })
        result.entryPages = pattern
      }
    } else {
      result.entryPagesNote = { reason: 'pattern' }
    }
  }

  // The list shows every entry now: its page 2, 3… go.
  const listPath = sitePath(content, urls.pages.find((p) => p.file === best!.file)?.url ?? null)
  const paged = urls.pages
    .filter((p) => p.kind === 'paged' && p.file && sitePath(content, p.url).startsWith(listPath + 'page/'))
    .map((p) => p.file!)
  if (paged.length && listPath !== '/') {
    // …and the list's page links, which pointed at them.
    const listSource = await readFile(join(root, best.file), 'utf8')
    const doc = parseWithLocations(listSource)
    const links = allIn(doc, (e) =>
      hasClass(e, 'wp-block-query-pagination', 'pagination', 'posts-navigation', 'nav-links')
    ).filter((e, _i, all) => !all.some((other) => other !== e && contains(other, e)))
    let trimmed = listSource
    for (const e of links.sort((x, y) => y.sourceCodeLocation!.startOffset - x.sourceCodeLocation!.startOffset)) {
      const { startOffset, endOffset } = e.sourceCodeLocation!
      trimmed = trimmed.slice(0, startOffset) + trimmed.slice(endOffset)
    }
    await writeFiles(
      root,
      [
        ...paged.map((path) => ({ path, content: null })),
        ...(trimmed !== listSource ? [{ path: best.file, content: trimmed }] : [])
      ],
      `WordPress import: ${type.label} pages 2+`
    )
    const rules = await readRedirects(root)
    if (!rules.some((r) => r.from === `${listPath}page/*`)) {
      rules.push({ from: `${listPath}page/*`, to: listPath, status: 301 })
      await saveRedirects(root, rules)
    }
  }
  return result
}

/** Where each field shows on the sample entry's own page. */
/** Content built from layout blocks rather than text, images and simple blocks. */
function richLayout(html: string): boolean {
  const simple = html.replace(/<figure\b[^>]*wp-block-(image|embed|video|audio|table|pullquote)[\s\S]*?<\/figure>/gi, '')
  const boxes = simple.match(/<(div|section|article|aside|form)\b[^>]*class\s*=/gi) ?? []
  return boxes.length > 2
}

interface FoundBindings {
  bindings: Record<string, ElementLocator>
  body: Element | null
  elements: Element[]
}

const plainText = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** Text pieces of an element, scripts and styles left out. */
function textPieces(root: Element, out: { text: string; node: Element }[] = []): { text: string; node: Element }[] {
  for (const child of root.childNodes ?? []) {
    if (child.nodeName === '#text') {
      const text = plainText((child as unknown as { value: string }).value)
      if (text) out.push({ text, node: root })
    } else if ('tagName' in child && !['script', 'style', 'noscript', 'template'].includes(child.tagName)) {
      textPieces(child as Element, out)
    }
  }
  return out
}

/**
 * How much of the sample entry's own text (not in another entry's page) no binding covers.
 * Pages that a theme builds from many fields would lose that text on every generated page.
 */
function unmappedShare(found: FoundBindings, otherSource: string): number {
  if (!found.body) return 1
  const inside = (node: Element): boolean =>
    found.elements.some((e) => e === node || contains(e, node))
  const otherBody = otherSource ? bodyOf(parseWithLocations(otherSource)) : null
  const shared = new Set(otherBody ? textPieces(otherBody).map((p) => p.text) : [])
  const own = textPieces(found.body).filter((p) => !shared.has(p.text))
  const total = own.reduce((n, p) => n + p.text.length, 0)
  if (total < 200) return 0
  const loose = own.filter((p) => !inside(p.node)).reduce((n, p) => n + p.text.length, 0)
  return loose / total
}

function entryBindings(
  source: string,
  fields: { key: string; type: CollectionFieldType }[],
  mapping: Map<string, Candidate>,
  sample: WpEntry
): FoundBindings {
  const document = parseWithLocations(source)
  const body = bodyOf(document)
  if (!body) return { bindings: {}, body: null, elements: [] }
  const bindings: Record<string, ElementLocator> = {}
  const usedElements = new Set<Element>()
  // A bound part replaces its whole element, so bound parts must not nest: the content area
  // goes first, and a match inside (or around) a part already bound is left out.
  const nests = (e: Element): boolean =>
    [...usedElements].some((used) => used === e || contains(used, e) || contains(e, used))
  const ordered = [...fields].sort(
    (a, b) => Number(mapping.get(b.key)?.key === 'content') - Number(mapping.get(a.key)?.key === 'content')
  )
  for (const field of ordered) {
    const candidate = mapping.get(field.key)
    if (!candidate) continue
    let element: Element | null = null
    if (candidate.key === 'content') {
      element = findIn(body, (e) => hasClass(e, 'wp-block-post-content', 'entry-content'))
      // Only where the page shows the post's own text, not a wrapper around a whole design.
      const own = plainText(sample.contentHtml.replace(/<[^>]+>/g, ' ')).length
      if (element && (own < 40 || plainText(textContent(element)).length > own * 1.5 + 300)) element = null
      // Content made of layout blocks (sections, columns, forms) would become plain long text
      // and lose its design: such pages keep their exported HTML.
      if (richLayout(sample.contentHtml)) element = null
    } else if (field.type === 'image') {
      const want = candidate.compare(sample)
      element = want ? findIn(body, (e) => e.tagName === 'img' && imageKey(attr(e, 'src') ?? '') === want && !usedElements.has(e)) : null
    } else if (field.type === 'link') {
      const value = candidate.value(sample, 'link')
      element = typeof value === 'string' && value
        ? findIn(body, (e) => e.tagName === 'a' && attr(e, 'href') === value)
        : null
    } else {
      const want = candidate.compare(sample)
      if (want) {
        // The innermost element showing exactly this text.
        const all = allIn(body, (e) => !usedElements.has(e) && e.tagName !== 'title' && norm(textContent(e)) === want)
        element = all.find((e) => !all.some((other) => other !== e && contains(e, other))) ?? null
        if (candidate.key === 'title') {
          element = all.find((e) => e.tagName === 'h1') ?? element
        }
      }
    }
    if (element && !['body', 'main', 'html'].includes(element.tagName) && !nests(element)) {
      usedElements.add(element)
      bindings[field.key] = locatorOf(body, element)
    }
  }
  return { bindings, body, elements: [...usedElements] }
}

const contains = (ancestor: Element, element: Element): boolean => {
  for (let node = element.parentNode as Element | null; node; node = node.parentNode as Element | null) {
    if (node === ancestor) return true
  }
  return false
}

/** The WordPress values of a post type: title, excerpt, image, content, terms, fields. */
function candidatesFor(
  content: WpContent,
  type: WpPostType,
  entries: WpEntry[],
  hosts: string[],
  homePath: string,
  result: CollectionImport
): Candidate[] {
  const attachment = (id: WpMetaValue | undefined): { src: string; alt: string } | null => {
    const a = id !== null && id !== undefined ? content.attachments[String(id)] : undefined
    return a?.file ? { src: `/${a.file}`, alt: a.alt } : null
  }
  const titleOf = (id: WpMetaValue): string =>
    content.entries.find((e) => String(e.id) === String(id))?.title ?? ''
  const text = (value: WpMetaValue | undefined): string =>
    value === null || value === undefined ? '' : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : typeof value === 'object' ? '' : String(value)

  const list: Candidate[] = [
    {
      key: 'title',
      label: 'Title',
      type: 'text',
      compare: (e) => norm(e.title),
      value: (e) => e.title
    },
    {
      key: 'excerpt',
      label: 'Excerpt',
      type: 'text',
      compare: (e) => norm(e.excerpt),
      value: (e) => e.excerpt
    },
    {
      key: 'featured',
      label: 'Featured image',
      type: 'image',
      compare: (e) => {
        const a = attachment(e.featuredImage)
        return a ? imageKey(a.src) : ''
      },
      value: (e, as) => {
        const a = attachment(e.featuredImage)
        return as === 'image' ? (a ?? { src: '', alt: '' }) : a?.src ?? ''
      }
    },
    {
      key: 'url',
      label: 'Address',
      type: null,
      compare: (e) => sitePath(content, e.url).toLowerCase(),
      value: (e) => sitePath(content, e.url)
    },
    {
      key: 'content',
      label: 'Content',
      type: 'longtext',
      compare: () => '',
      value: (e) => htmlToLongtext(rewriteOrigins(e.contentHtml, hosts, homePath))
    }
  ]
  for (const tax of type.taxonomies) {
    const taxonomy = content.taxonomies.find((t) => t.name === tax)
    if (!taxonomy) continue
    const names = (e: WpEntry): string =>
      (e.terms[tax] ?? []).map((slug) => taxonomy.terms.find((t) => t.slug === slug)?.name ?? slug).join(', ')
    list.push({ key: `term:${tax}`, label: taxonomy.label, type: 'text', compare: (e) => norm(names(e)), value: (e) => names(e) })
    // The first term's page, for a card's link to it (null: no list field added for it).
    const termLink = (e: WpEntry): string => {
      const term = taxonomy.terms.find((t) => t.slug === (e.terms[tax] ?? [])[0])
      return term?.url ? sitePath(content, term.url) : ''
    }
    list.push({ key: `termlink:${tax}`, label: `${taxonomy.label} link`, type: null, compare: (e) => termLink(e).toLowerCase(), value: (e) => termLink(e) })
  }

  // Field definitions for this type; registered meta only when no field plugin covers the key.
  const defined = new Map<string, WpField>()
  for (const group of content.fieldGroups) {
    if (!group.postTypes.includes(type.name)) continue
    for (const field of group.fields) {
      if (SKIP_META.has(field.name) || defined.has(field.name)) continue
      defined.set(field.name, field)
    }
  }
  // Meta keys present on entries without a definition. ACF keeps repeater and group rows as
  // flat keys (members_work_0_utente): those belong to their field, not fields of their own.
  const rowKey = (key: string): boolean =>
    /_\d+_/.test(key) && [...defined.keys()].some((name) => key.startsWith(`${name}_`))
  for (const entry of entries) {
    for (const key of Object.keys(entry.meta)) {
      if (!defined.has(key) && !SKIP_META.has(key) && !key.startsWith('_') && !/^\d+$/.test(key) && !rowKey(key)) {
        defined.set(key, { name: key, label: key.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase()), type: 'found' })
      }
    }
  }
  for (const field of defined.values()) {
    const found = fieldKind(field, entries, content)
    if (found.skip !== undefined) {
      result.skipped.push({ field: field.label, reason: found.skip })
      continue
    }
    const kind = found as { type: CollectionFieldType; relation?: boolean }
    const raw = (e: WpEntry): WpMetaValue | undefined => e.meta[field.name]
    const asString = (e: WpEntry): string => {
      const v = raw(e)
      if (kind.relation) return (Array.isArray(v) ? v : v ? [v] : []).map(titleOf).filter(Boolean).join(', ')
      if (kind.type === 'link' && v && typeof v === 'object' && !Array.isArray(v)) return text((v as Record<string, WpMetaValue>).url)
      if (kind.type === 'date') return toIsoDate(text(v))
      if (kind.type === 'longtext') return htmlToLongtext(rewriteOrigins(text(v), hosts, homePath))
      if (kind.type === 'richtext') return rewriteOrigins(text(v), hosts, homePath).replace(/<br\s*\/?>\s*\n?/gi, '<br>')
      return text(v)
    }
    list.push({
      key: `meta:${field.name}`,
      label: field.label || field.name,
      type: kind.type,
      compare: (e) => (kind.type === 'image' ? (attachment(raw(e))?.src ? imageKey(attachment(raw(e))!.src) : '') : norm(kind.type === 'date' ? text(raw(e)) : asString(e))),
      value: (e, as) => {
        if (kind.type === 'image') {
          const a = attachment(raw(e))
          return as === 'image' ? (a ?? { src: '', alt: '' }) : a?.src ?? ''
        }
        // Shown on the card as text: the value as WordPress formatted it.
        if (kind.type === 'date' && as !== 'date') return text(raw(e))
        return asString(e)
      }
    })
  }
  return list
}

/** What a WordPress field becomes. */
function fieldKind(
  field: WpField,
  entries: WpEntry[],
  content: WpContent
): { type: CollectionFieldType; relation?: boolean; skip?: undefined } | { skip: string; type?: undefined } {
  // Registered meta (register_post_meta types) says only how a value is stored: decide by the values.
  const registered = ['string', 'integer', 'array', 'object', 'boolean'].includes(field.type)
  switch (registered ? 'found' : field.type) {
    case 'text':
    case 'email':
    case 'select':
    case 'radio':
    case 'button_group':
    case 'true_false':
    case 'color_picker':
    case 'time_picker':
    case 'oembed':
      return { type: 'text' }
    case 'textarea':
      return { type: 'richtext' }
    case 'wysiwyg':
      return { type: 'longtext' }
    case 'number':
    case 'range':
    case 'integer':
      return { type: 'number' }
    case 'url':
    case 'link':
    case 'page_link':
      return { type: 'link' }
    case 'image':
    case 'single_image':
    case 'file':
      return { type: 'image' }
    case 'date_picker':
    case 'date':
    case 'date_time_picker':
      // Kept as WordPress formatted it ("8 August 2024"): a date field would show 2024-08-08.
      return { type: 'text' }
    case 'relationship':
    case 'post_object':
    case 'post':
      return { type: 'text', relation: true }
    case 'gallery':
    case 'image_advanced':
      return { skip: 'galleries aren’t a collection field yet' }
    case 'repeater':
    case 'flexible_content':
    case 'group':
    case 'clone':
      return { skip: 'fields inside fields (repeaters, groups) aren’t a collection field yet' }
  }
  // Registered meta or keys found on entries: decide by the values.
  const values = entries.map((e) => e.meta[field.name]).filter((v) => v !== undefined && v !== '' && v !== null)
  if (!values.length) return { skip: 'no entry has a value' }
  // IDs: of other entries (a relation, shown as their titles) or of images (a gallery).
  const ids = new Set(content.entries.map((e) => String(e.id)))
  const isEntry = (x: WpMetaValue): boolean => /^\d+$/.test(String(x)) && ids.has(String(x))
  const isImage = (x: WpMetaValue): boolean => /^\d+$/.test(String(x)) && String(x) in content.attachments
  if (values.some((v) => typeof v === 'object')) {
    if (values.every((v) => Array.isArray(v) && v.every(isEntry))) return { type: 'text', relation: true }
    if (values.every((v) => Array.isArray(v) && v.every(isImage))) return { skip: 'galleries aren’t a collection field yet' }
    return { skip: 'lists and groups of values aren’t a collection field yet' }
  }
  // Single numbers that look like years stay numbers, even when a post has that ID.
  const years = values.every((v) => /^(19|20)\d\d$/.test(String(v)))
  if (!years && values.every(isEntry)) return { type: 'text', relation: true }
  if (!years && values.every(isImage)) return { type: 'image' }
  if (values.every((v) => /^-?\d+(\.\d+)?$/.test(String(v)))) return { type: 'number' }
  if (values.every((v) => /^https?:\/\//.test(String(v)))) return { type: 'link' }
  return { type: 'text' }
}

/** "17 September 2024", "20240917", "2024-09-17" → 2024-09-17; else the text as it was. */
function toIsoDate(text: string): string {
  if (/^\d{8}$/.test(text)) return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10)
  const date = new Date(`${text} 12:00 UTC`)
  return Number.isNaN(date.getTime()) ? text : date.toISOString().slice(0, 10)
}

/** Rendered HTML → the long text format (blank-line paragraphs, ## headings, - and 1. lists, > quotes). */
export function htmlToLongtext(html: string): string {
  const inline = (s: string): string =>
    s
      .replace(/<(\/?)(strong|b|em|i|a|code)\b([^>]*)>/gi, (m) => m.replace(/\s(class|id|style|rel|target)="[^"]*"/g, ''))
      .replace(/<(?!\/?(strong|b|em|i|a|code)\b)[^>]+>/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
  const blocks: string[] = []
  // The open lists, innermost last: a numbered one counts its items.
  const lists: { ordered: boolean; count: number }[] = []
  let lastList: (typeof lists)[number] | null = null
  const track = (tag: string): void => {
    if (tag.startsWith('</')) lists.pop()
    else lists.push({ ordered: /^<ol\b/i.test(tag), count: 0 })
  }
  const re = /<\/?(?:ol|ul)\b[^>]*>|<(h[1-6]|p|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    if (!m[1]) {
      track(m[0])
      continue
    }
    const tag = m[1].toLowerCase()
    const body = inline(m[2])
    const list = tag === 'li' ? (lists[lists.length - 1] ?? null) : null
    if (body) {
      if (tag === 'li') {
        const line = list?.ordered ? `${++list.count}. ${body}` : `- ${body}`
        // Lists stay together: one line each.
        if (list && list === lastList) blocks[blocks.length - 1] += `\n${line}`
        else blocks.push(line)
      } else if (tag === 'blockquote') blocks.push(`> ${body}`)
      else if (/^h[1-2]$/.test(tag)) blocks.push(`## ${body}`)
      else if (/^h[3-6]$/.test(tag)) blocks.push(`### ${body}`)
      else blocks.push(body)
      lastList = list
    }
    // A list inside this block was read with it.
    for (const inner of m[2].match(/<\/?(?:ol|ul)\b[^>]*>/gi) ?? []) track(inner)
  }
  return blocks.join('\n\n').trim()
}
