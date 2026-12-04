import { createHash, randomBytes } from 'crypto'
import { readFile } from 'fs/promises'
import { computerName } from '../computer-name'
import { join, posix } from 'path'
import { PassThrough, Readable } from 'stream'
import { Client as FtpClient } from 'basic-ftp'
import SftpClient from 'ssh2-sftp-client'
import { openNeocities } from './neocities'
import { openStatichost } from './statichost'
import { collect, saveState, type SiteFile } from './cloudflare'
import { optimizeSignature } from './optimize'
import { syncHtaccess } from '../blog-generate'
import { syncServerRules } from '../redirects-site'
import { hostPreset } from '../../shared/hosts'
import { isApiHost } from '../../shared/types'
import type {
  DeployConnection,
  Deployment,
  DeployProgress,
  DeployResult,
  ForeignDeploy,
  ServerCheck,
  SiteSettings
} from '../../shared/types'

/**
 * Publishing to an ordinary web host over FTP, FTPS or SFTP.
 *
 * The server can't say what is on it, so CraftPages keeps a manifest next to the
 * site (`.craftpages/manifest.json`: path → hash, and an id per publish). A publish
 * uploads only files whose hash changed, assets before pages so a page never points
 * at a file that isn't there yet, then deletes what the previous publish uploaded and
 * the site no longer has. Files CraftPages didn't upload are never deleted.
 */

const MANIFEST_DIR = '.craftpages'
const MANIFEST = `${MANIFEST_DIR}/manifest.json`
const TIMEOUT = 20_000

export interface Manifest {
  version: 1
  /** Changes with every publish; this folder remembers the ids it published. */
  id: string
  at: string
  device: string
  files: Record<string, string>
}

export type ServerConnection = DeployConnection & { token: string }

/** The operations a publish needs, over FTP or SFTP alike. Paths are absolute. */
export interface Remote {
  home: string
  /** How messages name where the site goes (an API host's site); the host when not set. */
  label?: string
  /** Files this host takes (a free Neocities site: web file types only); all when not set. */
  accepts?: (path: string) => boolean
  /** Where the publish record lives, relative to the site's folder. */
  manifest?: string
  /** Files the host reads under another name: site path → name on the host (404 page). */
  copies?: Record<string, string>
  /**
   * A host that takes the whole site at once (statichost.eu): every file, the publish record
   * included, in one upload that replaces what was there.
   */
  publishAll?: (files: { path: string; data: Buffer }[]) => Promise<void>
  list: (dir: string) => Promise<{ name: string; dir: boolean }[]>
  /** The file's bytes, or null when there is no such file. */
  readBytes: (path: string) => Promise<Buffer | null>
  writeBytes: (path: string, data: Buffer) => Promise<void>
  readText: (path: string) => Promise<string | null>
  writeText: (path: string, text: string) => Promise<void>
  upload: (local: string, remote: string) => Promise<void>
  ensureDir: (dir: string) => Promise<void>
  remove: (path: string) => Promise<void>
  rename: (from: string, to: string) => Promise<void>
  /** Writes aside and renames, so a cut connection never leaves half a file. */
  replace: (path: string, data: Buffer) => Promise<void>
  close: () => Promise<void>
}

const done = (): void => undefined

/** OpenSSH-style fingerprint of a server key: SHA256:base64. */
const fingerprint = (key: Buffer): string =>
  `SHA256:${createHash('sha256').update(key).digest('base64').replace(/=+$/, '')}`

/**
 * `replace` over a connection's own writes. Some hosts can't rename (Bunny Storage
 * refuses it by design); there the file is written in place, and after the first
 * refusal this connection stops trying.
 */
function replacer(remote: Pick<Remote, 'writeBytes' | 'rename' | 'remove'>): Remote['replace'] {
  let canRename = true
  return async (path, data) => {
    if (canRename) {
      const temp = `${path}.tmp`
      await remote.writeBytes(temp, data)
      try {
        await remote.rename(temp, path)
        return
      } catch {
        canRename = false
        await remote.remove(temp).catch(() => null)
      }
    }
    await remote.writeBytes(path, data)
  }
}

async function openFtp(connection: ServerConnection): Promise<Remote> {
  const client = new FtpClient(TIMEOUT)
  try {
    await client.access({
      host: connection.host,
      port: connection.port || 21,
      user: connection.username,
      password: connection.token,
      secure: Boolean(connection.secure)
    })
  } catch (error) {
    client.close()
    throw friendly(error, connection)
  }
  const home = await client.pwd()
  // basic-ftp runs one command at a time; a queue keeps parallel callers in order.
  let queue: Promise<unknown> = Promise.resolve()
  const run = <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task)
    queue = next.catch(() => null)
    return next
  }
  const readBytes = (path: string): Promise<Buffer | null> =>
    run(async () => {
      const chunks: Buffer[] = []
      const sink = new PassThrough()
      sink.on('data', (chunk: Buffer) => chunks.push(chunk))
      try {
        await client.downloadTo(sink, path)
        return Buffer.concat(chunks)
      } catch (error) {
        if (/\b550\b|not found|no such/i.test((error as Error).message)) return null
        throw error
      }
    })
  const writeBytes = (path: string, data: Buffer): Promise<void> =>
    run(() => client.uploadFrom(Readable.from([data]), path)).then(done)
  const remove = (path: string): Promise<void> => run(() => client.remove(path, true)).then(done)
  const rename = (from: string, to: string): Promise<void> =>
    run(() => client.rename(from, to)).then(done)
  // Folders this connection made or found, so each one costs a single MKD.
  const made = new Set<string>()
  return {
    home,
    list: (dir) =>
      run(async () =>
        (await client.list(dir)).map((entry) => ({ name: entry.name, dir: entry.isDirectory }))
      ),
    readBytes,
    writeBytes,
    readText: async (path) => (await readBytes(path))?.toString('utf8') ?? null,
    writeText: (path, text) => writeBytes(path, Buffer.from(text)),
    upload: (local, remote) => run(() => client.uploadFrom(local, remote)).then(done),
    ensureDir: (dir) =>
      run(async () => {
        // MKD each level by its absolute path, never CWD: hosts with virtual folders
        // (Bunny Storage) keep no empty folder and make it on upload, so entering a
        // new one fails there. An MKD that fails because the folder exists is fine, and
        // any real problem surfaces on the upload.
        let path = ''
        for (const name of dir.split('/').filter(Boolean)) {
          path += `/${name}`
          if (made.has(path)) continue
          await client.sendIgnoringError(`MKD ${await client.protectWhitespace(path)}`)
          made.add(path)
        }
      }),
    remove,
    rename,
    replace: replacer({ writeBytes, rename, remove }),
    close: async () => client.close()
  }
}

async function openSftp(
  connection: ServerConnection,
  onHostKey?: (key: string) => void
): Promise<Remote> {
  const client = new SftpClient('craftpages')
  let seen = ''
  // A known host (Pagehaus) must show one of its published keys, even the first time.
  const pinned = hostPreset({ type: 'sftp', host: connection.host })?.hostKeys
  try {
    await client.connect({
      host: connection.host,
      port: connection.port || 22,
      username: connection.username,
      readyTimeout: TIMEOUT,
      ...(connection.keyPath
        ? {
            privateKey: await readFile(connection.keyPath),
            passphrase: connection.token || undefined
          }
        : { password: connection.token }),
      // Trust on first use: afterwards the key must match what was trusted.
      hostVerifier: (key: Buffer) => {
        seen = fingerprint(key)
        if (pinned) return pinned.includes(seen)
        return !connection.hostKey || connection.hostKey === seen
      }
    })
  } catch (error) {
    await client.end().catch(() => null)
    if (pinned && seen && !pinned.includes(seen))
      throw new Error(
        `The server ${connection.host} identifies itself with a key (${seen}) that isn’t ` +
          'one its host publishes. Don’t publish until this is cleared up: someone may be in between.'
      )
    if (!pinned && connection.hostKey && seen && seen !== connection.hostKey)
      throw new Error(
        `The server ${connection.host} identifies itself with a different key than before ` +
          `(${seen}, was ${connection.hostKey}). If the host changed its server, edit the ` +
          'connection in Settings to trust the new key; otherwise someone may be in between.'
      )
    throw friendly(error, connection)
  }
  if (seen && seen !== connection.hostKey) onHostKey?.(seen)
  const home = await client.cwd()
  const writeBytes = async (path: string, data: Buffer): Promise<void> => {
    await client.put(data, path)
  }
  const remove = async (path: string): Promise<void> => {
    await client.delete(path, true)
  }
  const rename = async (from: string, to: string): Promise<void> => {
    // posix-rename replaces the target; plain SFTP rename refuses to.
    await client.posixRename(from, to).catch(async () => {
      await client.delete(to, true)
      await client.rename(from, to)
    })
  }
  return {
    home,
    list: async (dir) =>
      (await client.list(dir)).map((entry) => ({ name: entry.name, dir: entry.type === 'd' })),
    readBytes: async (path) => {
      if (!(await client.exists(path))) return null
      return (await client.get(path)) as Buffer
    },
    writeBytes,
    readText: async (path) => {
      if (!(await client.exists(path))) return null
      return ((await client.get(path)) as Buffer).toString('utf8')
    },
    writeText: async (path, text) => {
      await client.put(Buffer.from(text), path)
    },
    upload: async (local, remote) => {
      await client.fastPut(local, remote)
    },
    ensureDir: async (dir) => {
      if (!(await client.exists(dir))) await client.mkdir(dir, true)
    },
    remove,
    rename,
    replace: replacer({ writeBytes, rename, remove }),
    close: async () => {
      await client.end()
    }
  }
}

/** Login and network errors in plain words. */
function friendly(error: unknown, connection: ServerConnection): Error {
  const message = (error as Error).message ?? String(error)
  const where = `${connection.host}:${connection.port || (connection.type === 'sftp' ? 22 : 21)}`
  if (/ENOTFOUND|EAI_AGAIN/.test(message))
    return new Error(`Can’t find the server ${connection.host}.`)
  if (/ECONNREFUSED/.test(message))
    return new Error(
      `${where} refused the connection. Check the address and port` +
        (connection.type === 'ftp' ? ', or try SFTP.' : '.')
    )
  if (/ETIMEDOUT|Timeout|timed out/i.test(message))
    return new Error(`${where} didn’t answer in time.`)
  if (
    /\b530\b|authentication|auth fail|All configured authentication methods failed/i.test(message)
  )
    return new Error(
      `The server didn’t accept the user name or password for ${connection.username}.`
    )
  if (/AUTH TLS|\b534\b|TLS/i.test(message) && connection.type === 'ftp')
    return new Error(`${where}: ${message}. If the server has no TLS, turn off “Encrypt (FTPS)”.`)
  return new Error(`${where}: ${message}`)
}

export async function openRemote(
  connection: ServerConnection,
  onHostKey?: (key: string) => void
): Promise<Remote> {
  if (connection.type === 'neocities') return openNeocities(connection)
  if (connection.type === 'statichost') return openStatichost(connection)
  return connection.type === 'sftp' ? openSftp(connection, onHostKey) : openFtp(connection)
}

/** The site's folder as an absolute path ('' or relative = from where the login starts). */
export const baseOf = (remote: Remote, remoteDir: string): string =>
  posix.normalize(remoteDir.startsWith('/') ? remoteDir : posix.join(remote.home, remoteDir || '.'))

/** Logs in and lists the folders in `dir`: the connection test and the folder picker. */
export async function checkServer(
  connection: ServerConnection,
  dir?: string,
  onHostKey?: (key: string) => void
): Promise<ServerCheck> {
  let hostKey: string | undefined
  const remote = await openRemote(connection, (key) => {
    hostKey = key
    onHostKey?.(key)
  })
  try {
    const at = dir ? baseOf(remote, dir) : remote.home
    const dirs = (await remote.list(at))
      .filter((entry) => entry.dir && entry.name !== '.' && entry.name !== '..')
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b))
    return { home: at, dirs, hostKey: hostKey ?? connection.hostKey }
  } finally {
    await remote.close().catch(() => null)
  }
}

const manifestOf = (remote: Remote): string => remote.manifest ?? MANIFEST

async function readManifest(remote: Remote, base: string): Promise<Manifest | null> {
  const text = await remote.readText(posix.join(base, manifestOf(remote)))
  if (!text) return null
  try {
    const manifest = JSON.parse(text) as Manifest
    return manifest && typeof manifest.files === 'object' ? manifest : null
  } catch {
    return null
  }
}

/**
 * What is on the server now, for the "published from somewhere else" check: the
 * manifest, or, when there is none, whether the folder already holds files.
 */
export async function liveServerState(
  connection: ServerConnection,
  site: SiteSettings,
  onHostKey?: (key: string) => void
): Promise<{ manifest: Manifest | null; occupied: boolean }> {
  const remote = await openRemote(connection, onHostKey)
  try {
    const base = baseOf(remote, site.deploy.remoteDir)
    const manifest = await readManifest(remote, base)
    if (manifest) return { manifest, occupied: true }
    const entries = await remote.list(base).catch(() => [])
    return {
      manifest: null,
      occupied: entries.some(
        (entry) => !['.', '..', posix.dirname(manifestOf(remote))].includes(entry.name)
      )
    }
  } finally {
    await remote.close().catch(() => null)
  }
}

/** The foreign-publish notice for a server, or null when this folder may publish over it. */
export function foreignOnServer(
  state: { manifest: Manifest | null; occupied: boolean },
  published: (id: string) => boolean
): ForeignDeploy | null {
  if (state.manifest)
    return published(state.manifest.id)
      ? null
      : {
          id: state.manifest.id,
          createdOn: state.manifest.at,
          source: `CraftPages on ${state.manifest.device}`,
          author: ''
        }
  return state.occupied
    ? {
        id: '',
        createdOn: '',
        source: 'files already in the server folder (not published with CraftPages)',
        author: ''
      }
    : null
}

/** Pages last, so a new page never links to an asset that isn't uploaded yet. */
const isPage = (path: string): boolean => /\.html?$/i.test(path)

export async function deployServer(
  root: string,
  site: SiteSettings,
  connection: ServerConnection,
  onProgress: (progress: DeployProgress) => void,
  onHostKey?: (key: string) => void
): Promise<DeployResult> {
  onProgress({ phase: 'scan', message: 'Hashing site files…' })
  // Apache reads redirects from .htaccess, not _redirects (an API host reads neither).
  if (!isApiHost(connection.type)) {
    await syncHtaccess(root)
    await syncServerRules(root)
  }
  let files = await collect(root, site, { server: true, optimize: true })
  /** The folder's files as they are: what "changes to publish" compares against next time. */
  const folderFiles = files

  onProgress({ phase: 'check', message: `Connecting to ${connection.host}…` })
  const remote = await openRemote(connection, onHostKey)
  try {
    const where = remote.label ?? connection.host
    const base = baseOf(remote, site.deploy.remoteDir)
    const previous = (await readManifest(remote, base))?.files ?? {}
    // Files the host refuses (a free Neocities site's file types) stay out, reported.
    const skipped = remote.accepts ? files.filter((file) => !remote.accepts!(file.path)) : []
    if (skipped.length) {
      const refused = new Set(skipped)
      files = files.filter((file) => !refused.has(file))
    }
    // The host's own name for a page (Neocities' not_found.html), sent alongside.
    for (const [from, to] of Object.entries(remote.copies ?? {})) {
      const file = files.find((f) => f.path === from)
      if (file && !files.some((f) => f.path === to))
        files = [...files, { ...file, path: to, from: file.from ?? file.path }]
    }
    const local = new Map(files.map((file) => [file.path, file.hash]))
    const newManifest = (): Manifest => ({
      version: 1,
      id: `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(3).toString('hex')}`,
      at: new Date().toISOString(),
      device: computerName(),
      files: Object.fromEntries(local)
    })
    const skippedNote = skipped.length
      ? ` Not uploaded, because ${where} doesn’t take these files: ${skipped
          .slice(0, 5)
          .map((file) => file.path)
          .join(', ')}${skipped.length > 5 ? ` and ${skipped.length - 5} more` : ''}.`
      : ''

    if (remote.publishAll) {
      // The whole site in one upload.
      onProgress({ phase: 'upload', message: `Packing ${files.length} files…`, done: 0, total: 1 })
      const manifest = newManifest()
      const entries = await Promise.all(
        files.map(async (file) => ({
          path: file.path,
          data: file.content ?? (await readFile(join(root, file.from ?? file.path)))
        }))
      )
      entries.push({
        path: manifestOf(remote),
        data: Buffer.from(JSON.stringify(manifest, null, 2))
      })
      onProgress({ phase: 'upload', message: `Uploading the site to ${where}…`, done: 0, total: 1 })
      await remote.publishAll(entries)
      const url = site.baseUrl || ''
      await saveState(
        root,
        folderFiles,
        { id: manifest.id, url, branch: 'production' },
        optimizeSignature(site.optimize, true)
      )
      onProgress({
        phase: 'done',
        message: `Published ${files.length} files to ${where}.${skippedNote}`
      })
      return {
        id: manifest.id,
        url,
        uploaded: files.length,
        total: files.length,
        ...(skipped.length ? { skipped: skipped.map((file) => file.path) } : {})
      }
    }

    const changed: SiteFile[] = files
      .filter((file) => previous[file.path] !== file.hash)
      .sort((a, b) => Number(isPage(a.path)) - Number(isPage(b.path)))
    const removed = Object.keys(previous).filter((path) => !local.has(path))

    const total = changed.length + removed.length
    let done = 0
    const step = (message: string): void => onProgress({ phase: 'upload', message, done, total })
    step(`Uploading ${changed.length} changed files…`)

    // Folders holding files of the last publish are there already (removals come
    // last), so only new folders cost a round trip.
    const made = new Set(Object.keys(previous).map((path) => posix.dirname(posix.join(base, path))))
    // Optimized bytes go up from memory; the rest straight from the folder.
    const send = (file: SiteFile, target: string): Promise<void> =>
      file.content
        ? remote.writeBytes(target, file.content)
        : remote.upload(join(root, file.from ?? file.path), target)
    for (const file of changed) {
      const target = posix.join(base, file.path)
      const dir = posix.dirname(target)
      if (!made.has(dir)) {
        await remote.ensureDir(dir)
        made.add(dir)
        await send(file, target)
      } else {
        // Someone may have deleted the folder on the server by hand since.
        await send(file, target).catch(async () => {
          await remote.ensureDir(dir)
          await send(file, target)
        })
      }
      done += 1
      step(`Uploaded ${done} of ${total}: ${file.path}`)
    }
    for (const path of removed) {
      await remote.remove(posix.join(base, path)).catch(() => null)
      done += 1
      step(`Removed ${path}`)
    }

    onProgress({ phase: 'deploy', message: 'Saving the publish record on the server…' })
    const manifest = newManifest()
    await remote.ensureDir(posix.dirname(posix.join(base, manifestOf(remote))))
    await remote.replace(
      posix.join(base, manifestOf(remote)),
      Buffer.from(JSON.stringify(manifest, null, 2))
    )

    const url = site.baseUrl || ''
    await saveState(
      root,
      folderFiles,
      { id: manifest.id, url, branch: 'production' },
      optimizeSignature(site.optimize, true)
    )
    onProgress({
      phase: 'done',
      message:
        `Published to ${where}${base === '/' && remote.label ? '' : base}: ${changed.length} uploaded, ${removed.length} removed.` +
        skippedNote
    })
    return {
      id: manifest.id,
      url,
      uploaded: changed.length,
      total: files.length,
      ...(skipped.length ? { skipped: skipped.map((file) => file.path) } : {})
    }
  } finally {
    await remote.close().catch(() => null)
  }
}

/** The publish on the server now, as the only entry the history can show for now. */
export function serverDeployments(manifest: Manifest | null, site: SiteSettings): Deployment[] {
  if (!manifest) return []
  return [
    {
      id: manifest.id,
      url: site.baseUrl,
      environment: 'production',
      branch: manifest.device,
      createdOn: manifest.at,
      status: 'success',
      aliases: []
    }
  ]
}
