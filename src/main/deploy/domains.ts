import { call, type Credentials } from './cloudflare'
import type { DomainRecord, DomainStatus } from '../../shared/types'

/**
 * Custom domains on a Worker (Project settings → Publishing → Custom domains). On every
 * publish each hostname is attached to the Worker
 * (https://developers.cloudflare.com/api/resources/workers/subresources/domains/), which also
 * makes its DNS record and certificate. A hostname that still has its own DNS records (an old
 * A record pointing at a former host) can't be attached: those are listed, and replaced only
 * after the owner confirms. Then the address is fetched, so a 525 or a timeout is reported
 * instead of a "Deployed" that isn't true for the domain.
 */

const account = (creds: Credentials): string => `/accounts/${encodeURIComponent(creds.accountId)}`

interface RawZone {
  id: string
  name: string
}

interface RawDomain {
  id: string
  hostname: string
  service: string
  zone_id: string
}

interface RawRecord {
  id: string
  type: string
  name: string
  content: string
  proxied?: boolean
}

/** Records a custom domain can't share its name with. */
const ADDRESS_TYPES = new Set(['A', 'AAAA', 'CNAME'])

/** The Cloudflare zone a hostname belongs to (example.com for www.example.com). */
async function zoneOf(creds: Credentials, hostname: string): Promise<RawZone> {
  const labels = hostname.split('.')
  for (let i = 0; i <= labels.length - 2; i++) {
    const name = labels.slice(i).join('.')
    const zones = await call<RawZone[]>(
      creds.token,
      `/zones?name=${encodeURIComponent(name)}&account.id=${encodeURIComponent(creds.accountId)}`
    )
    if (zones[0]) return zones[0]
  }
  throw new Error(
    `${hostname} isn’t a domain in this Cloudflare account. Add the domain to Cloudflare first (Websites → Add a domain), or check that the API token can read its zone.`
  )
}

async function addressRecords(
  creds: Credentials,
  zoneId: string,
  hostname: string
): Promise<RawRecord[]> {
  const records = await call<RawRecord[]>(
    creds.token,
    `/zones/${encodeURIComponent(zoneId)}/dns_records?name=${encodeURIComponent(hostname)}`
  )
  return records.filter((record) => ADDRESS_TYPES.has(record.type))
}

const view = (record: RawRecord): DomainRecord => ({
  id: record.id,
  type: record.type,
  content: record.content,
  proxied: Boolean(record.proxied)
})

async function attach(
  creds: Credentials,
  worker: string,
  hostname: string,
  zone: RawZone
): Promise<void> {
  await call(creds.token, `${account(creds)}/workers/domains`, {
    method: 'PUT',
    body: JSON.stringify({ hostname, service: worker, zone_id: zone.id, environment: 'production' })
  })
}

/** What the address answers now: an HTTP status, or why it doesn't answer. */
async function probe(hostname: string): Promise<{ status: number | null; problem: string }> {
  try {
    const response = await fetch(`https://${hostname}/`, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000)
    })
    const status = response.status
    await response.body?.cancel().catch(() => null)
    if (status === 525 || status === 526)
      return {
        status,
        problem: `answers ${status}: Cloudflare can’t reach a secure origin. Old DNS records may still point at a former host.`
      }
    if (status === 522 || status === 523 || status === 521 || status === 520)
      return { status, problem: `answers ${status}: Cloudflare can’t reach the origin.` }
    if (status >= 500) return { status, problem: `answers ${status}.` }
    return { status, problem: '' }
  } catch (error) {
    const reason = (error as Error).name === 'TimeoutError' ? 'doesn’t answer' : 'can’t be reached'
    return { status: null, problem: `${reason} yet (${(error as Error).message}).` }
  }
}

/** Attaches one hostname, or says what stands in the way. */
async function attachOne(
  creds: Credentials,
  worker: string,
  hostname: string
): Promise<DomainStatus> {
  try {
    const existing = await call<RawDomain[]>(
      creds.token,
      `${account(creds)}/workers/domains?hostname=${encodeURIComponent(hostname)}`
    )
    const other = existing.find(
      (domain) => domain.hostname === hostname && domain.service !== worker
    )
    if (other)
      return {
        hostname,
        state: 'error',
        message: `${hostname} is attached to another Worker, “${other.service}”. Detach it there first (Workers → ${other.service} → Settings → Domains).`
      }
    const zone = await zoneOf(creds, hostname)
    const fresh = !existing.some((domain) => domain.hostname === hostname)
    if (fresh) {
      try {
        await attach(creds, worker, hostname, zone)
      } catch (error) {
        const records = await addressRecords(creds, zone.id, hostname).catch(() => [])
        if (!records.length) throw error
        return {
          hostname,
          state: 'conflict',
          records: records.map(view),
          message: `${hostname} still has DNS records of its own, so it can’t point at the Worker. Replace them to publish the site there.`
        }
      }
    }
    const { status, problem } = await probe(hostname)
    return {
      hostname,
      state: problem ? 'warning' : 'attached',
      status,
      message: problem
        ? `${hostname} ${problem}${fresh ? ' A new domain can take a few minutes to get its certificate: check again shortly.' : ''}`
        : `${hostname} serves the site.`
    }
  } catch (error) {
    return { hostname, state: 'error', message: (error as Error).message }
  }
}

/** Attaches the project's custom domains to its Worker; never fails a publish. */
export async function attachDomains(
  creds: Credentials,
  worker: string,
  hostnames: string[]
): Promise<DomainStatus[]> {
  const out: DomainStatus[] = []
  for (const hostname of hostnames) out.push(await attachOne(creds, worker, hostname))
  return out
}

/**
 * After the owner confirmed: deletes a hostname's own A, AAAA and CNAME records and attaches
 * it to the Worker, which writes its own record.
 */
export async function replaceDomainRecords(
  creds: Credentials,
  worker: string,
  hostname: string
): Promise<DomainStatus> {
  const zone = await zoneOf(creds, hostname)
  for (const record of await addressRecords(creds, zone.id, hostname))
    await call(
      creds.token,
      `/zones/${encodeURIComponent(zone.id)}/dns_records/${encodeURIComponent(record.id)}`,
      { method: 'DELETE' }
    )
  return attachOne(creds, worker, hostname)
}

/** The address checked again (a new certificate takes a few minutes). */
export async function checkDomain(hostname: string): Promise<DomainStatus> {
  const { status, problem } = await probe(hostname)
  return {
    hostname,
    state: problem ? 'warning' : 'attached',
    status,
    message: problem ? `${hostname} ${problem}` : `${hostname} serves the site.`
  }
}
