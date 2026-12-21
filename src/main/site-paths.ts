import { posix } from 'path'
import type { SiteSettings } from '../shared/types'

/** Site addresses ↔ files, the way static hosts serve them. */

/**
 * decodeURI that doesn't throw: an address with a broken escape (%E0 from an old Latin-1 file
 * name, a stray %) stays as written.
 */
export function safeDecodeURI(text: string): string {
  try {
    return decodeURI(text)
  } catch {
    return text
  }
}

/**
 * Site path of a page file: about/index.html → /about/, contact.html → /contact.
 * With the site's settings, a site published to a web host keeps the extension
 * (contact.html → /contact.html): Apache and nginx serve the file by its name, and
 * don't find /contact unless the server is set up to.
 */
export function urlOfPage(path: string, site?: Pick<SiteSettings, 'deploy'>): string {
  if (path === 'index.html') return '/'
  if (path.endsWith('/index.html')) return '/' + path.slice(0, -'index.html'.length)
  if (site?.deploy?.target === 'server') return '/' + path
  return '/' + path.replace(/\.html?$/, '')
}

/**
 * Where a link points inside the site: a file path (with the #fragment),
 * or null for external links, mailto: and the like.
 */
export function resolveLink(
  href: string,
  fromPath: string,
  site: SiteSettings
): { path: string; hash: string } | null {
  let value = href.trim()
  if (!value || /^(mailto:|tel:|javascript:|data:)/i.test(value)) return null
  if (site.baseUrl && value.startsWith(site.baseUrl))
    value = value.slice(site.baseUrl.length) || '/'
  if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(value)) return null
  const [withoutHash, hash = ''] = value.split('#')
  const pathPart = withoutHash.split('?')[0]
  if (!pathPart) return { path: fromPath, hash } // same-page anchor
  const base = posix.dirname('/' + fromPath)
  const absolute = pathPart.startsWith('/') ? pathPart : posix.join(base, pathPart)
  return { path: safeDecodeURI(posix.normalize(absolute)).replace(/^\/+/, ''), hash }
}

/** The file a site path is served from (Cloudflare Pages rules), or null. */
export function fileFor(path: string, files: Set<string>): string | null {
  const clean = path.replace(/\/+$/, '')
  const candidates =
    path.endsWith('/') || !clean
      ? [`${clean ? clean + '/' : ''}index.html`]
      : [clean, `${clean}.html`, `${clean}/index.html`]
  return candidates.find((candidate) => files.has(candidate)) ?? null
}
