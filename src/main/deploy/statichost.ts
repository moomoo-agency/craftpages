import { API_HOSTS } from '../../shared/hosts'
import { zipFiles } from './zip'
import type { Remote, ServerConnection } from './server'

/**
 * statichost.eu (EU static hosting), through its "drop" upload: the whole site as one zip,
 * `POST https://builder.statichost.eu/<site>/drop` with the account's API token
 * (builder.statichost.eu/account). That's the call its own `shcli` makes, and the only
 * one documented.
 *
 * Nothing can be read back, so every publish sends the whole site and the host replaces
 * it; "published from somewhere else" can't be told here. statichost.eu reads
 * `_redirects`, `_headers` and `404.html` from the site itself.
 */

// CRAFTPAGES_STATICHOST_BUILDER points tests at a stand-in server (shcli's STATICHOST_BUILDER).
const BUILDER = process.env.CRAFTPAGES_STATICHOST_BUILDER ?? `https://${API_HOSTS.statichost.host}`
const TIMEOUT = 10 * 60_000

/** statichost.eu site names: lowercase letters, digits and dashes. */
export const isStatichostSite = (name: string): boolean => /^[a-z0-9][a-z0-9-]{0,62}$/.test(name)

async function drop(site: string, token: string, archive: Buffer): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${BUILDER}/${encodeURIComponent(site)}/drop`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/zip',
        Accept: 'text/plain'
      },
      body: new Uint8Array(archive),
      signal: AbortSignal.timeout(TIMEOUT)
    })
  } catch (error) {
    const message = (error as Error).message
    throw new Error(
      /timeout|aborted/i.test(message)
        ? 'statichost.eu didn’t answer in time.'
        : `Can’t reach statichost.eu (${message}). Check the internet connection.`
    )
  }
  if (response.ok) return
  const text = (await response.text().catch(() => '')).trim().slice(0, 300)
  if (response.status === 401 || response.status === 403)
    throw new Error(
      'statichost.eu didn’t accept the API token, or it can’t publish this site. Check the token at builder.statichost.eu/account and the site name.'
    )
  if (response.status === 404)
    throw new Error(
      `statichost.eu has no site named “${site}” for this token. Check the site name in the connection.`
    )
  if (response.status === 413)
    throw new Error('statichost.eu says the site is too large for one upload.')
  throw new Error(`statichost.eu answered ${response.status}${text ? `: ${text}` : ''}`)
}

export async function openStatichost(connection: ServerConnection): Promise<Remote> {
  const site = (connection.username ?? '').trim()
  if (!isStatichostSite(site))
    throw new Error('Enter the site’s name on statichost.eu in the connection (e.g. my-site).')
  const unsupported = async (): Promise<never> => {
    throw new Error('statichost.eu takes the whole site at once; single files can’t be changed.')
  }
  return {
    home: '/',
    label: `${site} on statichost.eu`,
    manifest: '_craftpages/manifest.json',
    publishAll: (files) => drop(site, connection.token, zipFiles(files)),
    // Nothing can be read back: no folders, no previous publish record.
    list: async () => [],
    readBytes: async () => null,
    readText: async () => null,
    writeBytes: unsupported,
    writeText: unsupported,
    upload: unsupported,
    ensureDir: async () => undefined,
    remove: unsupported,
    rename: unsupported,
    replace: unsupported,
    close: async () => undefined
  }
}
