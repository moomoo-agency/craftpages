import { mkdir, readdir, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { APP_DIR, getSiteSettings, saveSiteSettings } from '../settings'
import { broadcast } from '../state'
import { readZip, closeZip } from './zip-read'
import { cleanExport, scanNeeds } from './clean'
import { importBlog } from './blog'
import { importCollections } from './collections'
import type { WpContent, WpUrls } from './export-types'
import type { WordPressImportReport, WordPressImportStep, WordPressServerNeed } from '../../shared/types'

/**
 * Import a WordPress export (the zip from the CraftPages Export plugin) as a new site:
 * unzip → clean up → posts into the blog → custom post types into collections → report.
 *
 * Split in two because the conversions need the new folder open as the project (drafts,
 * settings and history belong to the open project): unpackWordPress() before opening it,
 * convertWordPress() after.
 */

export const WP_DIR = `${APP_DIR}/wordpress`

/** Plugins whose features need a server, by need. */
const SERVER_PLUGINS: Record<string, WordPressServerNeed> = {
  woocommerce: 'shop',
  'easy-digital-downloads': 'shop',
  'contact-form-7': 'forms',
  'wpforms-lite': 'forms',
  wpforms: 'forms',
  gravityforms: 'forms',
  'ninja-forms': 'forms',
  fluentform: 'forms',
  formidable: 'forms',
  'craftforms-premium': 'forms',
  craftforms: 'forms',
  wpdiscuz: 'comments',
  memberpress: 'login',
  'paid-memberships-pro': 'login',
  'ultimate-member': 'login',
  buddypress: 'login',
  bbpress: 'login',
  'restrict-content': 'login'
}

export interface Unpacked {
  root: string
  content: WpContent
  urls: WpUrls
  files: number
}

/** Reads the zip's content.json without unpacking, to name the new folder. */
export async function peekWordPress(zip: string): Promise<{ name: string; host: string }> {
  const entries = await readZip(zip)
  try {
    const content = entries.find((e) => e.name === 'content.json')
    if (!content) throw new Error('This zip isn’t a WordPress export from the CraftPages Export plugin (no content.json).')
    const doc = JSON.parse((await content.read()).toString('utf8')) as WpContent
    return { name: doc.site.name, host: new URL(doc.site.url).host }
  } finally {
    await closeZip(entries)
  }
}

/** Unzips into `root` (a new or empty folder) and cleans the pages up. */
/**
 * Import progress for the window: one bar over all steps. Each step owns a part of the bar
 * (unpacking the files is the longest on most sites).
 */
const STEPS: Record<WordPressImportStep, [number, number]> = {
  unpack: [0, 40],
  clean: [40, 55],
  blog: [55, 75],
  collections: [75, 92],
  check: [92, 98],
  open: [98, 100]
}
let lastSent = 0
export function importProgress(step: WordPressImportStep, part = 0, detail?: string): void {
  const [from, to] = STEPS[step]
  const percent = Math.round(from + (to - from) * Math.min(1, Math.max(0, part)))
  const now = Date.now()
  // Unpacking reports every file: at most ten updates a second.
  if (step === 'unpack' && part > 0 && part < 1 && now - lastSent < 100) return
  lastSent = now
  broadcast({ type: 'wordpress-progress', step, percent, detail })
}

export async function unpackWordPress(zip: string, root: string): Promise<Unpacked> {
  await mkdir(root, { recursive: true })
  const existing = (await readdir(root)).filter((name) => !name.startsWith('.'))
  if (existing.length) throw new Error('Choose a new or empty folder for the site.')

  const entries = await readZip(zip)
  let content: WpContent
  let urls: WpUrls
  let files = 0
  try {
    const contentEntry = entries.find((e) => e.name === 'content.json')
    const urlsEntry = entries.find((e) => e.name === 'urls.json')
    if (!contentEntry || !urlsEntry)
      throw new Error('This zip isn’t a WordPress export from the CraftPages Export plugin.')
    content = JSON.parse((await contentEntry.read()).toString('utf8')) as WpContent
    urls = JSON.parse((await urlsEntry.read()).toString('utf8')) as WpUrls
    if (content.format !== 1)
      throw new Error('This export was made by a newer CraftPages Export plugin: update CraftPages first.')

    const siteEntries = entries.filter((e) => e.name.startsWith('site/')).length || 1
    importProgress('unpack', 0)
    for (const entry of entries) {
      if (!entry.name.startsWith('site/')) continue
      importProgress('unpack', files / siteEntries, `${files.toLocaleString('en')} / ${siteEntries.toLocaleString('en')}`)
      const relative = entry.name.slice('site/'.length)
      // Never outside the folder, never into the app's own folder.
      if (!relative || relative.split('/').some((p) => p === '..' || p === '') || relative.startsWith(APP_DIR))
        continue
      const target = join(root, relative)
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, await entry.read())
      files++
    }
    await mkdir(join(root, WP_DIR), { recursive: true })
    await writeFile(join(root, WP_DIR, 'content.json'), JSON.stringify(content))
    await writeFile(join(root, WP_DIR, 'urls.json'), JSON.stringify(urls, null, 2))
  } finally {
    await closeZip(entries)
  }
  return { root, content, urls, files }
}

/** The conversions, with the new folder open as the project. */
export async function convertWordPress(unpacked: Unpacked): Promise<WordPressImportReport> {
  const { root, content, urls } = unpacked
  const hosts = hostsOf(content, urls)
  const homePath = (() => {
    try {
      return new URL(urls.home).pathname.replace(/\/+$/, '')
    } catch {
      return ''
    }
  })()

  // WordPress escapes titles for HTML (&#038;, &#8217;): plain text from here on.
  for (const entry of content.entries) {
    entry.title = decodeEntities(entry.title)
    entry.excerpt = decodeEntities(entry.excerpt)
  }
  for (const taxonomy of content.taxonomies) {
    for (const term of taxonomy.terms) term.name = decodeEntities(term.name)
  }
  content.site.name = decodeEntities(content.site.name)

  importProgress('clean')
  const cleaned = await cleanExport(root, content, urls)
  const site = await getSiteSettings(root)
  const notPages = cleaned.notPages.length
    ? ['wp-content/**', 'wp-includes/**', 'wp-admin/**']
    : []
  await saveSiteSettings(root, {
    siteName: content.site.name || site.siteName,
    locale: content.site.language || site.locale,
    notPages: [...new Set([...(site.notPages ?? []), ...notPages])]
  })

  importProgress('blog')
  const blog = await importBlog(root, content, urls, hosts, homePath)
  importProgress('collections')
  const collections = await importCollections(root, content, urls, hosts, homePath, (index, count, label) =>
    importProgress('collections', index / count, label)
  )

  importProgress('check')
  const scanned = await scanNeeds(root, hosts)
  const plugins = content.plugins
    .filter((p) => SERVER_PLUGINS[p.slug])
    .map((p) => ({ name: p.name, need: SERVER_PLUGINS[p.slug] }))
  const report: WordPressImportReport = {
    root,
    siteName: content.site.name,
    oldAddress: content.site.url,
    pages: urls.pages.filter((p) => p.file).length,
    files: unpacked.files,
    blog,
    collections,
    needs: scanned.needs,
    forms: scanned.forms,
    plugins,
    externalUploads: scanned.externalUploads,
    exportProblems: urls.problems.length,
    at: new Date().toISOString()
  }
  await writeFile(join(root, WP_DIR, 'report.json'), JSON.stringify(report, null, 2))
  return report
}

function hostsOf(content: WpContent, urls: WpUrls): string[] {
  const hosts = new Set<string>()
  for (const url of [urls.home, content.site.url, content.site.siteUrl]) {
    try {
      const bare = new URL(url).host.replace(/^www\./, '')
      hosts.add(bare)
      hosts.add(`www.${bare}`)
    } catch {
      // Not a URL.
    }
  }
  return [...hosts]
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' }

/** HTML entities to text: &#038; → &, &#8217; → ’, &amp; → &. */
export function decodeEntities(text: string): string {
  return (text ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(n) ? String.fromCodePoint(n) : match
    }
    return NAMED[code.toLowerCase()] ?? match
  })
}
