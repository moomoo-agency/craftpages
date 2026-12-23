import { mkdir, readFile, rm, writeFile } from 'fs/promises'
import { join } from 'path'
import { parse } from 'parse5'
import { attr, children, isElement, parseWithLocations, textContent, walk, type Document, type Element } from '../html/dom'
import { bodyOf, locatorOf, pathFrom } from '../html/locator'
import { saveTemplates } from '../blog'
import { generateBlog } from '../blog-generate'
import { writeFiles } from '../history'
import { APP_DIR, getSiteSettings, saveSiteSettings } from '../settings'
import { readRedirects, saveRedirects } from '../redirects-site'
import { listPath, normalizePath, postPath, slugify } from '../../shared/blog-urls'
import type { CardFields, ListLayout, PostLayout, PostRecord, WordPressBlogImport } from '../../shared/types'
import type { WpContent, WpEntry, WpUrls } from './export-types'
import { rewriteOrigins } from './clean'

/**
 * WordPress posts → the CraftPages blog. The exported page of one post becomes the post
 * layout and the blog page the list layout, with their parts found by WordPress's own class
 * names (block themes and classic themes). Every post is written as a post record and the
 * blog is generated once.
 */

export type BlogImport = WordPressBlogImport

const hasClass = (element: Element, ...names: string[]): boolean => {
  const classes = (attr(element, 'class') ?? '').split(/\s+/)
  return names.some((name) => classes.includes(name))
}

const findIn = (root: Element | Document, test: (e: Element) => boolean): Element | null => {
  let found: Element | null = null
  walk(root, (element) => {
    if (found) return false
    if (test(element)) {
      found = element
      return false
    }
    return true
  })
  return found
}

const allIn = (root: Element | Document, test: (e: Element) => boolean): Element[] => {
  const out: Element[] = []
  walk(root, (element) => {
    if (test(element)) out.push(element)
    return true
  })
  return out
}

const pathOf = (url: string | null): string => {
  if (!url) return ''
  try {
    return normalizePath(decodeURI(new URL(url).pathname))
  } catch {
    return ''
  }
}

/** The old site's address, as a path prefix to strip from entry URLs (subfolder installs). */
const sitePath = (content: WpContent, url: string | null): string => {
  const home = pathOf(content.site.url).replace(/\/$/, '')
  const path = pathOf(url)
  return home && path.startsWith(home + '/') ? path.slice(home.length) : path
}

const newId = (): string =>
  Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)

const DYNAMIC = /<!--\s+wp:(?!(?:paragraph|heading|list|list-item|quote|image|gallery|separator|spacer|buttons|button|columns|column|group|cover|media-text|table|code|preformatted|pullquote|verse|html|embed|video|audio|file|details|freeform)\b)[a-z0-9/-]+[^>]*\/-->|<!--\s+wp:shortcode|\[[a-z][a-z0-9_-]*[\s\]]/i

/** The post body as block markup, or WordPress's rendered HTML when blocks need PHP. */
function bodyOfEntry(entry: WpEntry, hosts: string[], homePath: string): { html: string; rendered: boolean } {
  const isBlocks = /<!--\s+wp:/.test(entry.content)
  if (isBlocks && !DYNAMIC.test(entry.content)) {
    return { html: rewriteOrigins(entry.content, hosts, homePath), rendered: false }
  }
  // Classic editor content (paragraphs from line breaks) or shortcodes: the rendered HTML.
  const html = rewriteOrigins(entry.contentHtml, hosts, homePath).trim()
  return { html: `<!-- wp:html -->\n${html}\n<!-- /wp:html -->`, rendered: true }
}

/** An image file's name without WordPress's size suffix: photo-1024x768.jpg → photo.jpg. */
export const imageKey = (src: string): string =>
  (src.split('?')[0].split('/').pop() ?? '').replace(/-(\d+x\d+|scaled)(?=\.[a-z0-9]+$)/gi, '').toLowerCase()

const words = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * The element that holds the post's text, for themes with their own class names: the innermost
 * element whose text has the start and the end of the post's text.
 */
function contentByText(body: Element, entry: WpEntry): Element | null {
  const text = words(entry.contentHtml.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' '))
    .replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim()
  if (text.length < 80) return null
  const head = text.slice(0, 60)
  const tail = text.slice(-40)
  const plain = (e: Element): string => words(textContent(e)).replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ')
  const all = allIn(body, (e) => !['script', 'style'].includes(e.tagName) && plain(e).includes(head) && plain(e).includes(tail))
  return all.find((e) => !all.some((other) => other !== e && pathFrom(e, other))) ?? null
}

const POST_LISTS = ['wp-block-query', 'wp-block-post-template', 'wp-block-latest-posts', 'related-posts']

/** Whether an element belongs to a list of posts beside the post, or to another post's card. */
function inOtherPosts(element: Element, content: Element, id: number): boolean {
  for (let up: Element | null = element; up && isElement(up); up = up.parentNode as Element | null) {
    if (up === content || pathFrom(up, content)) return false
    if (hasClass(up, ...POST_LISTS)) return true
    const other = (attr(up, 'class') ?? '').match(/(?:^|\s)post-(\d+)(?=\s|$)/)
    if (other && Number(other[1]) !== id) return true
  }
  return false
}

/** The post layout's parts, found in the exported page of one post. */
function postLayoutOf(
  source: string,
  entry: WpEntry,
  featuredSrc: string
): { layout: PostLayout; missing: string[] } | null {
  const document = parse(source)
  const body = bodyOf(document)
  if (!body) return null
  const content =
    findIn(body, (e) =>
      hasClass(e, 'wp-block-post-content', 'entry-content', 'post-content', 'article-content', 'single-content')
    ) ?? contentByText(body, entry)
  if (!content) return null
  const missing: string[] = []
  const loc = (element: Element | null, name: string): ReturnType<typeof locatorOf> | null => {
    if (!element) {
      missing.push(name)
      return null
    }
    return locatorOf(body, element)
  }
  // "More posts" under the post has the same class names. A theme that shows no date (or no
  // picture) in the post itself must not get the first related card's.
  const own = (e: Element): boolean => !inOtherPosts(e, content, entry.id)
  const findOwn = (test: (e: Element) => boolean): Element | null =>
    findIn(body, (e) => test(e) && own(e))
  const title =
    findOwn((e) => /^h[12]$/.test(e.tagName) && hasClass(e, 'wp-block-post-title', 'entry-title', 'post-title')) ??
    findOwn((e) => /^h[1-3]$/.test(e.tagName) && words(textContent(e)) === words(entry.title))
  const dateBox = findOwn((e) => hasClass(e, 'wp-block-post-date', 'posted-on', 'entry-date', 'post-date'))
  const date =
    (dateBox && (dateBox.tagName === 'time' ? dateBox : findIn(dateBox, (e) => e.tagName === 'time'))) ??
    dateBox ??
    findOwn((e) => e.tagName === 'time' && attr(e, 'datetime') !== undefined)
  const imageBox =
    findOwn((e) => hasClass(e, 'wp-block-post-featured-image', 'post-thumbnail', 'featured-image')) ??
    findOwn((e) => e.tagName === 'img' && hasClass(e, 'wp-post-image')) ??
    (featuredSrc ? findOwn((e) => e.tagName === 'img' && imageKey(attr(e, 'src') ?? '') === imageKey(featuredSrc)) : null)
  const tags = findOwn((e) => hasClass(e, 'taxonomy-post_tag', 'tags-links', 'post-tags'))
  const category = findOwn((e) => hasClass(e, 'taxonomy-category', 'cat-links', 'post-categories'))
  const author =
    findOwn((e) => hasClass(e, 'wp-block-post-author-name', 'author-name', 'byline')) ??
    byText(body, entry.author, content, own)
  const inContent = (e: Element | null): Element | null =>
    e && pathFrom(content, e) ? null : e
  return {
    layout: {
      regions: [locatorOf(body, content)],
      title: loc(inContent(title), 'title'),
      date: loc(inContent(date), 'date'),
      image: entry.featuredImage ? loc(inContent(imageBox), 'featured image') : imageBox ? locatorOf(body, imageBox) : null,
      tags: entry.terms.post_tag?.length ? loc(inContent(tags), 'tags') : tags ? locatorOf(body, tags) : null,
      category: loc(inContent(category), 'category'),
      author: author && !pathFrom(content, author) ? [locatorOf(body, author)] : null,
      remove: outermost(
        allIn(body, (e) =>
          hasClass(e, 'wp-block-comments', 'comments-area', 'wp-block-post-navigation-link', 'post-navigation', 'wp-block-post-comments-form') ||
          // Themes' own comment boxes (commentsArea, comments) and comment plugins (wpDiscuz).
          (!pathFrom(content, e) && (attr(e, 'class') ?? '').split(/\s+/).some((c) => /^(comments?([-_]?area|[-_]?wrap(per)?)?|wpdiscuz.*|wpd-.*)$/i.test(c)))
        )
      ).map((e) => locatorOf(body, e))
    },
    missing
  }
}

/** The list layout's parts, found in the exported blog page by its post cards. */
function listLayoutOf(source: string, posts: WpEntry[], toPath: (e: WpEntry) => string): ListLayout | null {
  const document = parse(source)
  const body = bodyOf(document)
  if (!body) return null
  const ids = new Set(posts.map((p) => `post-${p.id}`))
  let cards = allIn(body, (e) =>
    (attr(e, 'class') ?? '').split(/\s+/).some((c) => ids.has(c))
  )
  let postOf = (card: Element): WpEntry | undefined => posts.find((p) => hasClass(card, `post-${p.id}`))
  if (!cards.length) ({ cards, postOf } = cardsByLinks(body, posts, toPath))
  const heading =
    findIn(body, (e) => hasClass(e, 'wp-block-query-title', 'page-title', 'archive-title')) ??
    findIn(body, (e) => e.tagName === 'h1')
  const pagination = findIn(body, (e) =>
    hasClass(e, 'wp-block-query-pagination', 'pagination', 'nav-links', 'navigation', 'posts-navigation')
  )
  if (!cards.length) {
    const main = findIn(body, (e) => e.tagName === 'main') ?? body
    return { container: locatorOf(body, main), card: null, heading: heading ? locatorOf(body, heading) : null, pagination: null }
  }
  const first = cards[0]
  const parent = first.parentNode as Element
  const post = postOf(first)!
  const at = (e: Element | null): number[] | null => (e ? pathFrom(first, e) : null)
  const fields: CardFields = {
    title: at(findIn(first, (e) => hasClass(e, 'wp-block-post-title', 'entry-title', 'post-title')) ?? findIn(first, (e) => /^h[2-4]$/.test(e.tagName))),
    // Themes that show the whole post in the list (Twenty Twenty-Five): the excerpt goes in
    // the paragraph excerptParagraph() left there.
    excerpt: at(
      findIn(first, (e) => hasClass(e, 'wp-block-post-excerpt__excerpt', 'entry-summary', 'post-excerpt')) ??
        findIn(first, (e) => hasClass(e, 'wp-block-post-excerpt')) ??
        findIn(first, (e) => e.tagName === 'p' && hasClass(e, 'cp-wp-excerpt')) ??
        // Own theme: the paragraph that shows the start of the excerpt.
        (post.excerpt
          ? findIn(first, (e) => e.tagName === 'p' && words(textContent(e)).length > 20 && words(post.excerpt).startsWith(words(textContent(e)).replace(/(\.\.\.|…|\[…\])$/, '').slice(0, 30)))
          : null)
    ),
    date: at(findIn(first, (e) => e.tagName === 'time') ?? findIn(first, (e) => hasClass(e, 'wp-block-post-date', 'posted-on'))),
    image: at(findIn(first, (e) => e.tagName === 'img')),
    tags: at(findIn(first, (e) => hasClass(e, 'taxonomy-post_tag', 'tags-links'))),
    category: at(findIn(first, (e) => hasClass(e, 'taxonomy-category', 'cat-links'))),
    author: at(findIn(first, (e) => hasClass(e, 'wp-block-post-author-name', 'author-name', 'byline')) ?? byText(first, post.author, null))
  }
  const own = toPath(post)
  fields.links = allIn(first, (e) => e.tagName === 'a' && normalizePath(attr(e, 'href') ?? '') === own)
    .map((e) => pathFrom(first, e)!)
  fields.link = fields.links[0] ?? null
  return {
    container: locatorOf(body, parent),
    card: { element: locatorOf(body, first), fields },
    pagination: pagination && !pathFrom(parent, pagination) ? locatorOf(body, pagination) : null,
    heading: heading && !pathFrom(parent, heading) ? locatorOf(body, heading) : null
  }
}

/**
 * Post cards of a theme with its own class names: per post, the outermost element around its
 * link that holds no other post's link; the cards are those that share a parent.
 */
function cardsByLinks(
  body: Element,
  posts: WpEntry[],
  toPath: (e: WpEntry) => string
): { cards: Element[]; postOf: (card: Element) => WpEntry | undefined } {
  const byPath = new Map(posts.map((p) => [toPath(p), p]))
  const linked = (e: Element): Set<WpEntry> =>
    new Set(allIn(e, (a) => a.tagName === 'a').map((a) => byPath.get(normalizePath(attr(a, 'href') ?? ''))).filter((p): p is WpEntry => !!p))
  const found = new Map<Element, WpEntry>()
  for (const a of allIn(body, (e) => e.tagName === 'a')) {
    const post = byPath.get(normalizePath(attr(a, 'href') ?? ''))
    if (!post) continue
    let card: Element = a
    for (let up = a.parentNode as Element | null; up && up !== body && isElement(up); up = up.parentNode as Element | null) {
      if (linked(up).size > 1) break
      card = up
    }
    found.set(card, post)
  }
  // The largest group of cards with the same parent and tag.
  const groups = new Map<string, Element[]>()
  for (const card of found.keys()) {
    const parent = card.parentNode as Element
    const key = `${pathFrom(body, parent)?.join('.') ?? ''}|${card.tagName}|${attr(card, 'class') ?? ''}`
    groups.set(key, [...(groups.get(key) ?? []), card])
  }
  const cards = [...groups.values()].sort((a, b) => b.length - a.length)[0] ?? []
  return { cards: cards.length >= 2 ? cards : [], postOf: (card) => found.get(card) }
}

/** The innermost element showing exactly this text (an author's name), outside `skip`. */
function byText(
  root: Element,
  text: string,
  skip: Element | null,
  accept: (e: Element) => boolean = () => true
): Element | null {
  const want = words(text ?? '')
  if (!want) return null
  const all = allIn(root, (e) => words(textContent(e)) === want && !(skip && pathFrom(skip, e)) && accept(e))
  return all.find((e) => !all.some((other) => other !== e && pathFrom(e, other))) ?? null
}

const outermost = (elements: Element[]): Element[] =>
  elements.filter((e) => !elements.some((other) => other !== e && pathFrom(other, e)))

/**
 * A list whose cards show the whole post (the theme's post-content block): the first card's
 * body becomes one paragraph, so the excerpt goes there in the theme's own text width.
 */
function excerptParagraph(source: string, posts: WpEntry[]): string {
  if (!source) return source
  const ids = new Set(posts.map((p) => `post-${p.id}`))
  const document = parseWithLocations(source)
  const card = findIn(document, (e) => (attr(e, 'class') ?? '').split(/\s+/).some((c) => ids.has(c)))
  if (!card || findIn(card, (e) => hasClass(e, 'wp-block-post-excerpt', 'entry-summary'))) return source
  const body = findIn(card, (e) => hasClass(e, 'wp-block-post-content', 'entry-content'))
  const location = body?.sourceCodeLocation
  if (!body || !location?.startTag || !location.endTag) return source
  const firstP = findIn(body, (e) => e.tagName === 'p')
  const pClass = (firstP && attr(firstP, 'class')) || ''
  const text = textContent(body).replace(/\s+/g, ' ').trim().slice(0, 160)
  const paragraph = `<p class="${`${pClass} cp-wp-excerpt`.trim()}">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`
  return source.slice(0, location.startTag.endOffset) + paragraph + source.slice(location.endTag.startOffset)
}

/** The blog's address pattern from WordPress's permalinks: kept when it ends in the post name. */
function permalinkOf(structure: string): { permalink: string; kept: boolean } {
  const m = /^((?:\/[a-z0-9_-]+)*)\/%postname%\/?$/i.exec(structure.trim())
  if (m) return { permalink: `${m[1]}/%postname%/`, kept: true }
  return { permalink: '/%postname%/', kept: false }
}

export async function importBlog(
  root: string,
  content: WpContent,
  urls: WpUrls,
  hosts: string[],
  homePath: string
): Promise<BlogImport | null> {
  const all = content.entries.filter((e) => e.type === 'post')
  if (!all.length) return null
  const skipped = all.filter((e) => e.protected || e.status === 'private').map((e) => e.title)
  const posts = all.filter((e) => !e.protected && e.status !== 'private')
  const live = posts.filter((e) => e.status === 'publish' && e.file)

  // Where the blog lives.
  const blogPage = content.site.pageForPosts
    ? content.entries.find((e) => e.id === content.site.pageForPosts)
    : null
  const listFile = blogPage?.file ?? (content.site.showOnFront === 'posts' ? 'index.html' : null)
  const list = blogPage?.url ? sitePath(content, blogPage.url) : '/blog/'
  const { permalink, kept } = permalinkOf(content.site.permalinkStructure)

  const site = await getSiteSettings(root)
  await saveSiteSettings(root, {
    blog: {
      ...site.blog,
      permalink,
      listPath: list === '/' ? '/blog/' : list,
      postsPerPage: content.site.postsPerPage || site.blog.postsPerPage,
      title: blogPage?.title || site.blog.title
    }
  })

  // Layouts: the richest published post (image, tags, category) and the blog page.
  const sample = [...live].sort((a, b) => score(b) - score(a))[0]
  let layout: BlogImport['layout'] = null
  let missing: string[] = []
  if (sample && listFile) {
    const postSource = await readFile(join(root, sample.file!), 'utf8')
    let listSource = await readFile(join(root, listFile), 'utf8').catch(() => '')
    const excerptReady = excerptParagraph(listSource, live)
    if (excerptReady !== listSource) {
      listSource = excerptReady
      await writeFile(join(root, listFile), listSource)
    }
    const featured = sample.featuredImage ? content.attachments[String(sample.featuredImage)]?.file : ''
    const postLayout = postLayoutOf(postSource, sample, featured ? `/${featured}` : '')
    const listLayout = listSource ? listLayoutOf(listSource, live, (e) => sitePath(content, e.url)) : null
    if (postLayout && listLayout) {
      await saveTemplates(root, {
        post: sample.file!,
        list: listFile,
        postLayout: postLayout.layout,
        listLayout
      })
      layout = { post: sample.file!, list: listFile }
      missing = postLayout.missing
    } else {
      missing = [postLayout ? 'post list' : 'article area']
    }
  }

  // Posts as records; the blog writes their pages.
  const termName = (tax: string, slug: string): string =>
    content.taxonomies.find((t) => t.name === tax)?.terms.find((t) => t.slug === slug)?.name ?? slug
  let rendered = 0
  const records: PostRecord[] = posts.map((entry) => {
    const body = bodyOfEntry(entry, hosts, homePath)
    if (body.rendered) rendered++
    const image = entry.featuredImage ? content.attachments[String(entry.featuredImage)] : null
    const categories = (entry.terms.category ?? []).filter((slug) => slug !== 'uncategorized')
    return {
      id: newId(),
      title: entry.title || '(no title)',
      slug: slugify(decodeURIComponent(entry.slug || entry.title)) || newId(),
      status: entry.status === 'publish' || entry.status === 'future' ? 'published' : 'draft',
      date: isoOr(entry.date, entry.modified),
      modified: isoOr(entry.modified, entry.date),
      excerpt: entry.excerpt.trim(),
      cover: image?.file ? { src: `/${image.file}`, alt: image.alt } : null,
      content: body.html,
      tags: (entry.terms.post_tag ?? []).map((slug) => termName('post_tag', slug)),
      category: categories[0] ? termName('category', categories[0]) : '',
      author: entry.author
    }
  })

  if (layout) {
    const dir = join(root, APP_DIR, 'posts')
    await mkdir(dir, { recursive: true })
    for (const record of records) {
      await writeFile(join(dir, `${record.id}.json`), JSON.stringify(record, null, 2))
    }
    // The exported pages of the posts and the blog's page 2, 3…: the blog writes its own.
    // (The sample post stays: the blog moves it aside as its layout.)
    const blogHome = listPath((await getSiteSettings(root)).blog.listPath)
    const replaced = [
      ...live.filter((e) => e.file !== sample.file).map((e) => e.file!),
      ...urls.pages
        .filter((p) => p.file && p.kind === 'paged' && sitePath(content, p.url).startsWith(`${blogHome}page/`))
        .map((p) => p.file!)
    ]
    if (replaced.length) {
      await writeFiles(root, replaced.map((path) => ({ path, content: null })), 'WordPress import: posts become blog posts')
    }
    await generateBlog(root)
    // The pages are written: the records were only the way in.
    await rm(dir, { recursive: true, force: true })

    // WordPress's own term and author pages give way to the blog's.
    const current = await getSiteSettings(root)
    const home = listPath(current.blog.listPath)
    const gone = urls.pages
      .filter((p) => p.file && (p.kind === 'term' || p.kind === 'author' || p.kind === 'paged'))
      .filter((p) => /\/(category|tag|author)\/|\/page\/\d+\/?$/.test(sitePath(content, p.url)))
      .filter((p) => !sitePath(content, p.url).startsWith(home))
      .map((p) => p.file!)
    const oldPosts = kept
      ? []
      : live
          .filter((e) => sitePath(content, e.url) !== postPath(current.blog.permalink, slugify(e.slug)))
          .map((e) => e.file!)
    const removals = [...new Set([...gone, ...oldPosts])]
    if (removals.length) {
      await writeFiles(root, removals.map((path) => ({ path, content: null })), 'WordPress import: old archive pages')
    }
    const rules = await readRedirects(root)
    const add = (from: string, to: string): void => {
      if (!rules.some((r) => r.from === from)) rules.push({ from, to, status: 301 })
    }
    const base = content.site.categoryBase || 'category'
    const tagBase = content.site.tagBase || 'tag'
    add(`/${base}/*`, `${home}category/:splat`)
    add(`/${tagBase}/*`, `${home}tag/:splat`)
    add('/author/*', home)
    if (!kept) {
      for (const entry of live) {
        const from = sitePath(content, entry.url)
        const to = postPath(current.blog.permalink, slugify(entry.slug))
        if (from !== to) add(from, to)
      }
    }
    await saveRedirects(root, rules)
  }

  return {
    posts: records.filter((r) => r.status === 'published').length,
    drafts: records.filter((r) => r.status === 'draft').length,
    skipped,
    layout,
    missing,
    listPath: list,
    permalink,
    rendered
  }
}

/** WordPress gives drafts no GMT date (false): fall back to the other date, else now. */
const isoOr = (...dates: unknown[]): string =>
  (dates.find((d) => typeof d === 'string' && d && !Number.isNaN(new Date(d).getTime())) as string) ??
  new Date().toISOString()

const score = (e: WpEntry): number =>
  (e.featuredImage ? 4 : 0) + (e.terms.post_tag?.length ? 2 : 0) + (e.terms.category?.length ? 1 : 0)

// Re-exported for the collections step.
export { findIn, allIn, hasClass, sitePath }
export const elementChildren = children
export const elementIs = isElement
