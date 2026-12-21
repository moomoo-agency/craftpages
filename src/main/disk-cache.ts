import { mkdir, readFile, rename, writeFile } from 'fs/promises'
import { join } from 'path'
import { APP_DIR, getSiteSettings } from './settings'
import { listFiles } from './workspace'

/**
 * A cache that outlives the app: work per file (hashes, scans) kept in
 * `.sitecms/cache/<name>.json`, so opening a large site again doesn't redo it all. Entries
 * carry their own check (size, date); a lost or broken file only means the work is redone.
 */
export function diskCache<V>(name: string): {
  /** The live entries of a project: change them, then call `changed`. */
  entries: (root: string) => Promise<Map<string, V>>
  changed: (root: string) => void
} {
  const loaded = new Map<string, Promise<Map<string, V>>>()
  const timers = new Map<string, NodeJS.Timeout>()
  const file = (root: string): string => join(root, APP_DIR, 'cache', `${name}.json`)

  const entries = (root: string): Promise<Map<string, V>> => {
    let found = loaded.get(root)
    if (!found) {
      found = readFile(file(root), 'utf8').then(
        (text) => new Map(Object.entries(JSON.parse(text) as Record<string, V>)),
        () => new Map<string, V>()
      )
      loaded.set(root, found)
    }
    return found
  }

  const changed = (root: string): void => {
    clearTimeout(timers.get(root))
    // Written a moment after the last change: a scan of 1,000 files writes once.
    timers.set(
      root,
      setTimeout(async () => {
        timers.delete(root)
        const map = await entries(root)
        const target = file(root)
        try {
          await mkdir(join(root, APP_DIR, 'cache'), { recursive: true })
          await writeFile(`${target}.tmp`, JSON.stringify(Object.fromEntries(map)))
          await rename(`${target}.tmp`, target)
        } catch {
          // The folder is gone or read-only: the cache stays in memory.
        }
      }, 2000)
    )
  }

  return { entries, changed }
}

/**
 * The last result of a state that reads only the site's files and settings (Tracking,
 * Consent, Favicon), given again while no file and no setting changed: on a large site
 * reading every page takes seconds. Kept in memory, one result per name and project.
 */
const memos = new Map<string, { key: string; value: Promise<unknown> }>()

export async function siteMemo<T>(name: string, root: string, compute: () => Promise<T>): Promise<T> {
  const [files, site] = await Promise.all([listFiles(root), getSiteSettings(root)])
  const key =
    JSON.stringify(site) +
    files.map((file) => `${file.path}\0${file.bytes}\0${file.modified ?? 0}`).join('\n')
  const id = `${name}\0${root}`
  const memo = memos.get(id)
  if (memo?.key === key) return memo.value as Promise<T>
  const value = compute()
  memos.set(id, { key, value })
  // A failed read isn't kept.
  value.catch(() => memos.get(id)?.value === value && memos.delete(id))
  return value
}
