import { readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { listFiles } from '../workspace'
import type { WpContent, WpUrls } from './export-types'
import type { WordPressForm, WordPressServerNeed } from '../../shared/types'

/**
 * The clean-up pass over an unzipped WordPress export, done once on import:
 * - links to the old site's address become site paths (`https://old.site/about/` → `/about/`),
 *   also in CSS, scripts and escaped JSON (`https:\/\/old.site\/`);
 * - WordPress leftovers that point at a server are removed (feeds, oEmbed, REST API, RSD,
 *   shortlink, generator, emoji script) and `?ver=` is dropped from asset links;
 * - what still needs a server is listed, page by page, for the report.
 */

export type ServerNeed = WordPressServerNeed

export interface CleanResult {
  /** Text files changed. */
  changed: number
  /** Pages per server need (site paths of the HTML files). */
  needs: Partial<Record<ServerNeed, string[]>>
  /** Images and files still loaded from other sites' WordPress uploads, by host. */
  externalUploads: Record<string, number>
  /** HTML files inside WordPress's own folders (plugin demos, readme pages): not pages. */
  notPages: string[]
}

const FORM_START = /<(form|div)\b[^>]*class\s*=\s*["'][^"']*\b(wpcf7|wpforms|gform_wrapper|nf-form-cont|fluentform|frm_forms|elementor-form|wp-block-craftforms-form)\b[^>]*>/gi

/**
 * The forms of a page, each by its fields: the same newsletter popup on 400 pages is one
 * form. Named by the popup around it, else the heading before it.
 */
function formsIn(text: string): { key: string; name: string }[] {
  const found: { key: string; name: string }[] = []
  for (const match of text.matchAll(FORM_START)) {
    const at = match.index ?? 0
    const end = text.indexOf('</form>', at)
    const body = text.slice(at, end > at ? end : at + 8000)
    const fields = [...body.matchAll(/<(?:input|select|textarea)\b[^>]*\bname\s*=\s*["']([^"']+)["']/gi)]
      .map((m) => m[1])
      .filter((name) => !/^(_|cf-|g-recaptcha|honeypot)/i.test(name))
    const key = `${match[2].toLowerCase()}:${[...new Set(fields)].sort().join(',')}`
    if (found.some((form) => form.key === key)) continue
    const before = text.slice(Math.max(0, at - 6000), at)
    const dialogs = [...before.matchAll(/<dialog\b[^>]*\baria-label\s*=\s*["']([^"']+)["']/gi)]
    const lastDialog = dialogs[dialogs.length - 1]
    const open = lastDialog && !before.slice((lastDialog.index ?? 0)).includes('</dialog>')
    const headings = [...before.slice(-3000).matchAll(/<h[1-6]\b[^>]*>([\s\S]{2,200}?)<\/h[1-6]>/gi)]
    const heading = headings.length
      ? headings[headings.length - 1][1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      : ''
    found.push({ key, name: (open ? lastDialog[1] : heading).slice(0, 60) })
  }
  return found
}

const TEXT = /\.(html?|css|js|mjs|json|svg|xml|txt|webmanifest)$/i

/** Hosts of the old site: with and without www. */
function oldHosts(content: WpContent, urls: WpUrls): { hosts: string[]; homePath: string } {
  const hosts = new Set<string>()
  let homePath = ''
  for (const url of [urls.home, content.site.url, content.site.siteUrl]) {
    try {
      const parsed = new URL(url)
      const bare = parsed.host.replace(/^www\./, '')
      hosts.add(bare)
      hosts.add(`www.${bare}`)
      if (url === urls.home) homePath = parsed.pathname.replace(/\/+$/, '')
    } catch {
      // Not a URL: nothing to rewrite.
    }
  }
  return { hosts: [...hosts], homePath }
}

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

/** Rewrites absolute links to the old site into site paths. Exported for tests. */
export function rewriteOrigins(text: string, hosts: string[], homePath: string): string {
  if (!hosts.length) return text
  const host = hosts.map(escapeRe).join('|')
  const path = homePath ? homePath.split('/').map(escapeRe).join('(?:\\\\?/)') : ''
  // https://host/…, //host/…, and the JSON-escaped https:\/\/host\/…
  const re = new RegExp(
    `(?:https?:)?(\\\\?/)\\1(?:${host})(?::\\d+)?${path}(?=(\\\\?/)|["'\\s)<>?#,;]|$)`,
    'gi'
  )
  return text.replace(re, (_match: string, slash: string, next: string | undefined) =>
    next ? '' : slash
  )
}

const LINK_DROP_RELS = new Set([
  'edituri',
  'wlwmanifest',
  'shortlink',
  'pingback',
  'https://api.w.org/'
])
const FEED_TYPES =
  /application\/(rss\+xml|atom\+xml|json\+oembed|json)|text\/xml\+oembed/i

const attrOf = (tag: string, name: string): string =>
  (new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 'is').exec(tag)?.[2] ?? '').trim()

/** Removes WordPress's server-only head links, generator metas and the emoji script. */
export function dropLeftovers(html: string): string {
  let out = html.replace(/[ \t]*<link\b[^>]*>[ \t]*\r?\n?/gi, (tag) => {
    const rel = attrOf(tag, 'rel').toLowerCase()
    if (LINK_DROP_RELS.has(rel)) return ''
    if (rel === 'alternate' && FEED_TYPES.test(attrOf(tag, 'type'))) return ''
    if (rel === 'dns-prefetch' && /s\.w\.org/.test(attrOf(tag, 'href'))) return ''
    if (rel === 'stylesheet' && /\/plugins\/wpdiscuz\//i.test(attrOf(tag, 'href'))) return ''
    return tag
  })
  out = out.replace(/[ \t]*<meta\b[^>]*name\s*=\s*["']generator["'][^>]*>[ \t]*\r?\n?/gi, '')
  out = out.replace(
    /[ \t]*<script\b[^>]*>[\s\S]*?<\/script>[ \t]*\r?\n?/gi,
    (tag) => {
      const open = tag.slice(0, tag.indexOf('>') + 1)
      if (/herd-studio\//.test(attrOf(open, 'src')) || /__HERD_EARLY_ERRORS__/.test(tag)) return ''
      // Comment plugins: the comments need a server, and their scripts call admin-ajax.
      if (/wpdiscuz/i.test(open) || /wpdiscuzAjaxObj|wpdiscuz-/.test(tag.slice(0, 400))) return ''
      if (/wp-emoji-settings|_wpemojiSettings|wp-emoji-release|wp-emoji-loader/.test(tag)) return ''
      // WordPress's prefetch rules (they name /wp-admin/, /wp-content/ and its PHP files).
      if (/type\s*=\s*["']speculationrules["']/i.test(open)) return ''
      return tag
    }
  )
  // ?ver= on the site's own assets: the files are versioned by the app at publish instead.
  out = out.replace(
    /((?:src|href)\s*=\s*["']\/[^"'?\s]+)\?ver=[^"'\s]*(["'])/gi,
    '$1$2'
  )
  return out
}

/**
 * What a page still needs a server for, found in its markup (tags and attributes), not in its
 * text: an article that mentions WooCommerce is not a shop. Comments are left out: the export
 * page already warned about them, and the blog drops the comment boxes.
 */
const NEEDS: [ServerNeed, RegExp][] = [
  ['search', /<form\b[^>]*(role\s*=\s*["']search["']|class\s*=\s*["'][^"']*search)[^>]*>|<input\b[^>]*name\s*=\s*["']s["']/i],
  ['forms', /class\s*=\s*["'][^"']*\b(wpcf7|wpforms|gform_wrapper|nf-form-cont|fluentform|frm_forms|elementor-form|wp-block-craftforms-form)\b/i],
  // Calls to WordPress from the page's own scripts; CraftForms forms are counted as forms.
  ['ajax', /admin-ajax\.php|["'\\/]wp-json\\?\/(?!craftforms)/i],
  ['login', /<(a|form)\b[^>]*(href|action)\s*=\s*["'][^"']*(wp-login\.php|\/wp-admin\/)/i],
  ['shop', /class\s*=\s*["'][^"']*\b(woocommerce|add_to_cart_button|wc-block-cart)\b/i]
]

const UPLOADS = /(?:https?:)?\/\/([a-z0-9.-]+)(?::\d+)?\/[^"'\s)]*wp-content\/uploads\//gi

export async function cleanExport(root: string, content: WpContent, urls: WpUrls): Promise<CleanResult> {
  const { hosts, homePath } = oldHosts(content, urls)
  const result: CleanResult = { changed: 0, needs: {}, externalUploads: {}, notPages: [] }
  for (const file of await listFiles(root)) {
    if (!TEXT.test(file.path)) continue
    const full = join(root, file.path)
    const before = await readFile(full, 'utf8')
    const isHtml = /\.html?$/i.test(file.path)
    let text = rewriteOrigins(before, hosts, homePath)
    if (isHtml) {
      text = dropLeftovers(text)
      if (/^(wp-content|wp-includes|wp-admin)\//.test(file.path)) result.notPages.push(file.path)
    }
    if (text !== before) {
      await writeFile(full, text)
      result.changed++
    }
  }
  return result
}

/** What still needs a server, page by page: run after the conversions (blog pages change). */
export async function scanNeeds(
  root: string,
  ownHosts: string[] = []
): Promise<Pick<CleanResult, 'needs' | 'externalUploads'> & { forms: WordPressForm[] }> {
  // The site's own address stays absolute where it must (og:image, canonical): not external.
  const own = new Set(ownHosts.map((h) => h.toLowerCase()))
  const result: Pick<CleanResult, 'needs' | 'externalUploads'> = { needs: {}, externalUploads: {} }
  const forms = new Map<string, WordPressForm>()
  for (const file of await listFiles(root)) {
    if (!/\.html?$/i.test(file.path) || /^(wp-content|wp-includes|wp-admin)\//.test(file.path)) continue
    if (/(^|\/)(post|list)-layout(-\d+)?\.html$/.test(file.path)) continue
    const text = await readFile(join(root, file.path), 'utf8')
    for (const [need, re] of NEEDS) {
      if (re.test(text)) (result.needs[need] ??= []).push(file.path)
    }
    if (result.needs.forms?.[result.needs.forms.length - 1] === file.path)
      for (const form of formsIn(text)) {
        const entry = forms.get(form.key) ?? { name: form.name, pages: [] }
        if (!entry.name) entry.name = form.name
        entry.pages.push(file.path)
        forms.set(form.key, entry)
      }
    for (const m of text.matchAll(UPLOADS)) {
      if (own.has(m[1].toLowerCase())) continue
      result.externalUploads[m[1]] = (result.externalUploads[m[1]] ?? 0) + 1
    }
  }
  return { ...result, forms: [...forms.values()].sort((a, b) => b.pages.length - a.pages.length) }
}
