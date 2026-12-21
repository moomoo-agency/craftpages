import { mkdir, readdir, readFile, rename, stat, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { writeFiles, type FileWrite } from './history'
import { hasDraft } from './drafts'
import { APP_DIR } from './settings'
import { safeDecodeURI } from './site-paths'
import { broadcast } from './state'
import { listFiles } from './workspace'
import type { RemoteMediaHost, RemoteMediaProgress } from '../shared/types'

/**
 * WordPress uploads that a site still loads from another site (an imported copy whose images
 * stayed on the old domain, or on a media offload host). They are downloaded into the site at
 * the same path (/wp-content/uploads/…), in batches, with the progress kept on disk: an
 * interrupted download resumes where it stopped. When a host is done (or stopped), every page,
 * stylesheet, draft and collection that named its files is pointed at the local copies.
 */

const STATE_FILE = 'media-downloads.json'
/** Files fetched per batch; the state is saved after each one. */
const BATCH = 25
/** Requests at the same time inside a batch. */
const PARALLEL = 5
const TIMEOUT = 60_000

/** Media files worth bringing over (images, video, audio, documents). */
const MEDIA_EXT = /\.(jpe?g|png|gif|webp|avif|svg|ico|bmp|tiff?|mp4|webm|m4v|mov|ogv|mp3|m4a|ogg|wav|pdf)$/i

/**
 * An upload URL: absolute or protocol-relative, plain or JSON-escaped (https:\/\/host\/…).
 * Group 1: the host. Group 2: the path from the first slash, as written (escaped or not).
 */
const UPLOAD_URL =
  /(?:https?:)?\\?\/\\?\/([a-z0-9.-]+\.[a-z]{2,})(?::\d+)?((?:\\?\/)[^"'\s()<>,]*?wp-content(?:\\?\/)uploads(?:\\?\/)[^"'\s()<>,?#]*)/gi

interface HostState {
  /** URL → site path of the saved copy. */
  done: Record<string, string>
  /** URL → why it failed (tried again on the next run). */
  failed: Record<string, string>
}
type State = Record<string, HostState>

const running = new Map<string, { host: string; stop: boolean }>()

const statePath = (root: string): string => join(root, APP_DIR, STATE_FILE)

async function readState(root: string): Promise<State> {
  try {
    return JSON.parse(await readFile(statePath(root), 'utf8')) as State
  } catch {
    return {}
  }
}

async function saveState(root: string, state: State): Promise<void> {
  await mkdir(join(root, APP_DIR), { recursive: true })
  await writeFile(`${statePath(root)}.tmp`, JSON.stringify(state))
  await rename(`${statePath(root)}.tmp`, statePath(root))
}

/** Text files that can name an upload: the site's pages and styles, drafts, collections. */
async function textFiles(root: string): Promise<string[]> {
  const site = (await listFiles(root))
    .map((f) => f.path)
    // Pages, styles and data; scripts are left out (large, and rarely name an upload).
    .filter((p) => /\.(html?|css|json|xml|webmanifest)$/i.test(p))
  const extra: string[] = []
  for (const dir of ['drafts', 'collections']) {
    try {
      for (const name of await readdir(join(root, APP_DIR, dir))) {
        if (/\.(html|json)$/.test(name)) extra.push(`${APP_DIR}/${dir}/${name}`)
      }
    } catch {
      // Not there: nothing to scan.
    }
  }
  return [...site, ...extra]
}

const unescape = (path: string): string => path.replace(/\\\//g, '/')
const canonical = (host: string, path: string): string => `https://${host.toLowerCase()}${unescape(path)}`

/** The site's own hosts are not "remote": links to them are already local. */
async function ownHosts(root: string): Promise<Set<string>> {
  const hosts = new Set(['localhost', '127.0.0.1'])
  try {
    const site = JSON.parse(await readFile(join(root, APP_DIR, 'site.json'), 'utf8')) as { baseUrl?: string }
    if (site.baseUrl) hosts.add(new URL(site.baseUrl).hostname.toLowerCase())
  } catch {
    // No settings yet.
  }
  return hosts
}

interface Scan {
  /** host → unique file URLs. */
  urls: Map<string, Set<string>>
  /** host → references (one file named on many pages counts many times). */
  refs: Map<string, number>
}

async function scan(root: string): Promise<Scan> {
  const own = await ownHosts(root)
  const urls = new Map<string, Set<string>>()
  const refs = new Map<string, number>()
  const paths = await textFiles(root)
  const texts: string[] = []
  // Read 32 at a time: a large site has a thousand files.
  for (let i = 0; i < paths.length; i += 32) {
    texts.push(...(await Promise.all(paths.slice(i, i + 32).map((p) => readFile(join(root, p), 'utf8').catch(() => '')))))
  }
  for (const text of texts) {
    if (!text.includes('wp-content')) continue
    for (const m of text.matchAll(UPLOAD_URL)) {
      const host = m[1].toLowerCase()
      if (own.has(host) || !MEDIA_EXT.test(unescape(m[2]))) continue
      const set = urls.get(host) ?? new Set<string>()
      set.add(canonical(host, m[2]))
      urls.set(host, set)
      refs.set(host, (refs.get(host) ?? 0) + 1)
    }
  }
  return { urls, refs }
}

/** Hosts the site still loads uploads from, with what is downloaded so far. */
export async function remoteMedia(root: string): Promise<RemoteMediaHost[]> {
  const [{ urls, refs }, state] = await Promise.all([scan(root), readState(root)])
  const hosts = new Set([...urls.keys(), ...Object.keys(state).filter((h) => Object.keys(state[h].failed).length)])
  return [...hosts]
    .map((host) => {
      const all = urls.get(host) ?? new Set<string>()
      const done = state[host]?.done ?? {}
      const failed = state[host]?.failed ?? {}
      // Saved and linked by an earlier run: the pages no longer name them.
      const linked = Object.keys(done).filter((u) => !all.has(u)).length
      return {
        host,
        files: all.size + linked,
        references: refs.get(host) ?? 0,
        downloaded: [...all].filter((u) => done[u]).length + linked,
        failed: Object.entries(failed)
          .filter(([u]) => all.has(u))
          .map(([url, error]) => ({ url, error })),
        running: running.get(root)?.host === host
      }
    })
    // A host stays listed while files are left (or failed); a finished one drops out.
    .filter((h) => h.files > h.downloaded || h.failed.length > 0)
    .sort((a, b) => b.files - a.files || b.references - a.references)
}

function progress(root: string, event: RemoteMediaProgress): void {
  broadcast({ type: 'remote-media', root, progress: event })
}

/** Site path for a downloaded URL: its own path, so /wp-content/uploads/… stays the same. */
function localPath(url: string): string | null {
  const path = safeDecodeURI(new URL(url).pathname).replace(/^\/+/, '')
  if (!path || path.split('/').some((part) => part === '..' || part === '')) return null
  return path
}

async function fetchOne(root: string, url: string): Promise<string> {
  const path = localPath(url)
  if (!path) throw new Error('Not a file address')
  const target = join(root, path)
  // Already there (an earlier run, or the file came with the export).
  const existing = await stat(target).catch(() => null)
  if (existing?.isFile() && existing.size > 0) return path
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), redirect: 'follow' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data = Buffer.from(await response.arrayBuffer())
  if (!data.length) throw new Error('Empty file')
  await mkdir(dirname(target), { recursive: true })
  await writeFile(`${target}.part`, data)
  await rename(`${target}.part`, target)
  return path
}

/**
 * Downloads a host's files (the ones not done yet; failed ones are tried again), then points
 * the site at them. Runs in the background; progress comes as `remote-media` events.
 */
export async function downloadRemoteMedia(root: string, host: string): Promise<void> {
  if (running.has(root)) throw new Error('A download is already running for this project.')
  const job = { host, stop: false }
  running.set(root, job)
  try {
    const { urls } = await scan(root)
    const all = [...(urls.get(host) ?? [])]
    const state = await readState(root)
    const mine = (state[host] ??= { done: {}, failed: {} })
    mine.failed = {}
    const queue = all.filter((u) => !mine.done[u])
    // Saved and linked by an earlier run: the pages no longer name them, but they count.
    const inPages = new Set(all)
    const linked = Object.keys(mine.done).filter((u) => !inPages.has(u)).length
    const total = all.length + linked
    let done = total - queue.length
    progress(root, { host, total, done, failed: 0, stage: 'download' })

    for (let i = 0; i < queue.length && !job.stop; i += BATCH) {
      const batch = queue.slice(i, i + BATCH)
      for (let j = 0; j < batch.length && !job.stop; j += PARALLEL) {
        await Promise.all(
          batch.slice(j, j + PARALLEL).map(async (url) => {
            try {
              mine.done[url] = await fetchOne(root, url)
              done++
            } catch (error) {
              mine.failed[url] = (error as Error).message || 'Failed'
            }
          })
        )
      }
      await saveState(root, state)
      progress(root, { host, total, done, failed: Object.keys(mine.failed).length, stage: 'download' })
    }

    progress(root, { host, total, done, failed: Object.keys(mine.failed).length, stage: 'rewrite' })
    const changed = await pointAtCopies(root, host, mine.done)
    await saveState(root, state)
    progress(root, {
      host,
      total,
      done,
      failed: Object.keys(mine.failed).length,
      stage: job.stop ? 'stopped' : 'finished',
      changedFiles: changed.files,
      skippedDrafts: changed.drafts
    })
  } catch (error) {
    progress(root, { host, total: 0, done: 0, failed: 0, stage: 'error', error: (error as Error).message })
  } finally {
    running.delete(root)
  }
}

/** True while files are downloaded into this project (the file watcher waits for the end). */
export function isDownloading(root: string): boolean {
  return running.has(root)
}

export function stopRemoteMedia(root: string): void {
  const job = running.get(root)
  if (job) job.stop = true
}

/**
 * Rewrites every link to a downloaded file into its site path, in one undoable step. Pages
 * with unsaved edits are left for later (the next run rewrites them).
 */
async function pointAtCopies(
  root: string,
  host: string,
  done: Record<string, string>
): Promise<{ files: number; drafts: number }> {
  if (!Object.keys(done).length) return { files: 0, drafts: 0 }
  const writes: FileWrite[] = []
  let drafts = 0
  for (const path of await textFiles(root)) {
    const text = await readFile(join(root, path), 'utf8').catch(() => '')
    if (!text.includes(host)) continue
    const next = text.replace(UPLOAD_URL, (match, found: string, rest: string) =>
      found.toLowerCase() === host && done[canonical(found, rest)] ? rest : match
    )
    if (next === text) continue
    if (/\.html?$/.test(path) && !path.startsWith(APP_DIR) && hasDraft(path)) {
      drafts++
      continue
    }
    writes.push({ path, content: next })
  }
  // Collections are app data, outside the undo history: written in place.
  const data = writes.filter((w) => w.path.startsWith(`${APP_DIR}/collections/`))
  const site = writes.filter((w) => !data.includes(w))
  if (site.length) await writeFiles(root, site, `Images from ${host} saved in the site`)
  for (const w of data) await writeFile(join(root, w.path), w.content as string)
  return { files: writes.length, drafts }
}
