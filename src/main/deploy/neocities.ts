import { readFile } from 'fs/promises'
import { posix } from 'path'
import type { Remote, ServerConnection } from './server'

/**
 * Neocities (neocities.org), through its API with the site's API key (Neocities →
 * Settings → the site → API key). It's a `Remote` like FTP and SFTP, so publishing,
 * the publish record and "published from somewhere else" work the same way.
 *
 * - Folders are made by uploading into them; there's nothing to create first.
 * - An upload replaces the file whole, so there's no write-aside-and-rename.
 * - Free sites take only the file types Neocities lists (no .htaccess, no video):
 *   anything else is skipped and reported. Supporter sites take any file.
 * - One request at a time, as Neocities asks of API clients.
 * - The site's 404.html also goes up as not_found.html, the page Neocities shows.
 */

export const NEOCITIES_HOST = 'neocities.org'
// CRAFTPAGES_NEOCITIES_API points tests at a stand-in server.
const API = process.env.CRAFTPAGES_NEOCITIES_API ?? `https://${NEOCITIES_HOST}/api`
const TIMEOUT = 60_000

/** What a free Neocities site accepts (neocities.org/site_files/allowed_types, 2026-11). */
const FREE_TYPES = new Set(
  (
    'apng asc atom avif bin cjs css csv dae eot epub geojson gif glb glsl gltf gpg htm html ico ' +
    'jpeg jpg js json jxl key kml knowl less manifest map markdown md mf mid midi mjs mtl obj ' +
    'opml osdx otf pdf pgp pls png py rdf resolvehandle rss sass scss sf2 svg text toml ts tsv ' +
    'ttf txt webapp webmanifest webp woff woff2 xcf xml xsl xslt yaml yml'
  ).split(' ')
)

export interface NeocitiesInfo {
  sitename: string
  /** A custom domain, if the site has one. */
  domain: string | null
  supporter: boolean
}

/** The site's address: its own domain, or <name>.neocities.org. */
export const neocitiesUrl = (info: Pick<NeocitiesInfo, 'sitename' | 'domain'>): string =>
  info.domain ? `https://${info.domain}/` : `https://${info.sitename}.neocities.org/`

interface ApiError {
  result: 'error'
  error_type?: string
  message?: string
}

/** The site-relative path Neocities wants: no leading slash. */
const rel = (path: string): string => posix.normalize(path).replace(/^\/+/, '').replace(/^\.$/, '')

function neocitiesError(status: number, body: ApiError | null): Error {
  if (status === 403 || body?.error_type === 'invalid_auth')
    return new Error(
      'Neocities didn’t accept the API key. Copy it again from Neocities → Settings → your site → API key.'
    )
  if (status === 429)
    return new Error(
      'Neocities is limiting requests for now. Wait a few minutes and publish again.'
    )
  return new Error(`Neocities: ${body?.message ?? `answered ${status}`}`)
}

export async function neocitiesInfo(token: string): Promise<NeocitiesInfo> {
  const client = neocitiesClient(token)
  return client.info()
}

function neocitiesClient(token: string): {
  info: () => Promise<NeocitiesInfo>
  call: (path: string, init?: RequestInit) => Promise<Response>
} {
  const call = async (path: string, init: RequestInit = {}): Promise<Response> => {
    let response: Response
    try {
      response = await fetch(`${API}/${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(TIMEOUT)
      })
    } catch (error) {
      const message = (error as Error).message
      throw new Error(
        /timeout|aborted/i.test(message)
          ? 'Neocities didn’t answer in time.'
          : `Can’t reach Neocities (${message}). Check the internet connection.`
      )
    }
    return response
  }
  return {
    call,
    info: async () => {
      const response = await call('info')
      const body = (await response.json().catch(() => null)) as
        { result: 'success'; info: NeocitiesInfo } | ApiError | null
      if (!response.ok || body?.result !== 'success')
        throw neocitiesError(response.status, body as ApiError | null)
      return {
        sitename: body.info.sitename,
        domain: body.info.domain || null,
        supporter: Boolean(body.info.supporter)
      }
    }
  }
}

export async function openNeocities(connection: ServerConnection): Promise<Remote> {
  const { call, info } = neocitiesClient(connection.token)
  const site = await info()

  // One request at a time.
  let queue: Promise<unknown> = Promise.resolve()
  const run = <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task)
    queue = next.catch(() => null)
    return next
  }

  const json = async (response: Response): Promise<Record<string, unknown>> => {
    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null
    if (!response.ok || body?.result !== 'success')
      throw neocitiesError(response.status, body as ApiError | null)
    return body
  }

  const writeBytes = (path: string, data: Buffer): Promise<void> =>
    run(async () => {
      const form = new FormData()
      form.append(rel(path), new Blob([new Uint8Array(data)]), posix.basename(path))
      await json(await call('upload', { method: 'POST', body: form }))
    })

  const readBytes = (path: string): Promise<Buffer | null> =>
    run(async () => {
      const response = await call(`download?path=${encodeURIComponent(rel(path))}`)
      if (response.status === 404) return null
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ApiError | null
        // A missing file answers as an error too.
        if (body?.error_type && /missing|not_found|no_such/i.test(body.error_type)) return null
        throw neocitiesError(response.status, body)
      }
      return Buffer.from(await response.arrayBuffer())
    })

  const remove = (path: string): Promise<void> =>
    run(async () => {
      const form = new URLSearchParams()
      form.append('filenames[]', rel(path))
      const response = await call('delete', { method: 'POST', body: form })
      const body = (await response.json().catch(() => null)) as ApiError | null
      if (response.ok && (body as { result?: string } | null)?.result === 'success') return
      // Already gone is what removing wanted.
      if (body?.error_type && /missing|not_found/i.test(body.error_type)) return
      throw neocitiesError(response.status, body)
    })

  return {
    home: '/',
    // Not a dot-folder: Neocities only documents which file types it takes.
    manifest: '_craftpages/manifest.json',
    // Neocities shows not_found.html for a missing page; CraftPages writes 404.html.
    copies: { '404.html': 'not_found.html' },
    label: neocitiesUrl(site)
      .replace(/^https:\/\//, '')
      .replace(/\/$/, ''),
    accepts: (path) => {
      if (site.supporter) return true
      const name = posix.basename(path)
      const dot = name.lastIndexOf('.')
      return dot > 0 && FREE_TYPES.has(name.slice(dot + 1).toLowerCase())
    },
    list: (dir) =>
      run(async () => {
        const body = await json(await call(`list?path=${encodeURIComponent(rel(dir) || '/')}`))
        const files = (body.files ?? []) as { path: string; is_directory: boolean }[]
        return files.map((file) => ({ name: posix.basename(file.path), dir: file.is_directory }))
      }),
    readBytes,
    writeBytes,
    readText: async (path) => (await readBytes(path))?.toString('utf8') ?? null,
    writeText: (path, text) => writeBytes(path, Buffer.from(text)),
    upload: async (local, remote) => writeBytes(remote, await readFile(local)),
    ensureDir: async () => undefined,
    remove,
    rename: (from, to) =>
      run(async () => {
        const form = new URLSearchParams({ path: rel(from), new_path: rel(to) })
        await json(await call('rename', { method: 'POST', body: form }))
      }),
    replace: writeBytes,
    close: async () => undefined
  }
}
