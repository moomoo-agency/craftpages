import * as cloudflare from './deploy/cloudflare'
import * as server from './deploy/server'
import * as workers from './deploy/workers'
import { isSyncOn, syncNow } from './sync/engine'
import { createSnapshot } from './sync/snapshots'
import { listFiles } from './workspace'
import { refreshSearch } from './search-site'
import { refreshConsent } from './consent-site'
import { refreshVideos } from './video-site'
import { refreshTracking } from './tracking-site'
import { writeSitemap } from './seo-site'
import { connectionById, getSiteSettings, trustHostKey } from './settings'
import { log } from './log'
import { broadcast, getWorkspace } from './state'
import type {
  AppEvent,
  Deployment,
  DeployResult,
  DeployTarget,
  ForeignDeploy,
  PublishCheck,
  PublishRun,
  SyncResult
} from '../shared/types'
import { isHostConnection } from '../shared/types'

let deploying: string | null = null
/** The running publish, kept here so a Publish screen opened mid-way can show it. */
let run: (PublishRun & { root: string }) | null = null

export const isDeploying = (): boolean => deploying !== null

/** The publish running for this project, or null. */
export const publishRun = (root: string): PublishRun | null =>
  run && run.root === root ? { target: run.target, progress: run.progress } : null

/** A project's deploy connection (each project can deploy to a different account). */
export async function credentialsFor(root: string): Promise<cloudflare.Credentials> {
  const { deploy } = await getSiteSettings(root)
  const { accountId, token } = await connectionById(deploy.connection)
  return { accountId, token }
}

/** The project's server connection, checked to be FTP / SFTP. */
async function serverConnection(root: string): Promise<server.ServerConnection> {
  const { deploy } = await getSiteSettings(root)
  const connection = await connectionById(deploy.connection)
  if (!isHostConnection(connection.type))
    throw new Error(
      'This project publishes to a web host: choose an FTP, SFTP, Neocities or statichost.eu connection in Project settings → Deploy.'
    )
  return connection
}

/** SFTP: the first key a server shows is remembered, and must match from then on. */
const trust =
  (connection: server.ServerConnection) =>
  (key: string): void => {
    trustHostKey(connection.id, key).catch(() => null)
  }

/**
 * The version live in production now, when this folder didn't put it there: someone
 * published from another computer, with wrangler, or from the Cloudflare dashboard.
 * Publishing over it would replace their changes, since Cloudflare can't give files back.
 */
export async function checkLive(root: string): Promise<ForeignDeploy | null> {
  return (await checkBeforePublish(root, false)).foreign
}

/** Files changed both here and on another computer stop a publish, with what to do next. */
function conflictError(sync: SyncResult): Error {
  const files = `${sync.conflicts.slice(0, 3).join(', ')}${sync.conflicts.length > 3 ? '…' : ''}`
  return new Error(
    `Not published: ${sync.conflicts.length === 1 ? 'a page was' : `${sync.conflicts.length} files were`} changed both here and on ` +
      `${sync.from ?? 'another computer'} (${files}), in the same place. ` +
      'Choose which version to keep in Project settings → Sync, then publish again.'
  )
}

/**
 * Before a publish: with sync on, the other computers' work comes in first (merged, never
 * overwritten), so their publishes count as known and only a publish from outside
 * CraftPages, or from a computer that isn't syncing, is reported as foreign.
 */
export async function checkBeforePublish(root: string, sync = true): Promise<PublishCheck> {
  let brought: PublishCheck['brought'] = null
  if (sync && deploying !== root && (await isSyncOn(root))) {
    const result = await syncNow(root)
    if (result.conflicts.length) throw conflictError(result)
    const files = result.files ?? result.pulled
    if (files) brought = { from: result.from ?? '', files, merged: result.merged ?? [] }
  }
  return { foreign: await liveElsewhere(root), brought }
}

async function liveElsewhere(root: string): Promise<ForeignDeploy | null> {
  // Mid-publish, the version going live is this folder's own, not remembered yet.
  if (deploying === root) return null
  const site = await getSiteSettings(root)
  if (site.deploy.target === 'server') {
    const connection = await serverConnection(root)
    const state = await cloudflare.readState(root)
    return server.foreignOnServer(
      await server.liveServerState(connection, site, trust(connection)),
      (id) => cloudflare.publishedHere(state, id)
    )
  }
  const creds = await credentialsFor(root)
  const live =
    site.deploy.target === 'workers'
      ? site.deploy.workerName
        ? await workers.liveWorkerDeployment(creds, site.deploy.workerName)
        : null
      : site.deploy.projectName
        ? await cloudflare.liveDeployment(creds, site.deploy.projectName)
        : null
  if (!live) return null
  return cloudflare.publishedHere(await cloudflare.readState(root), live.id) ? null : live
}

/**
 * Deploys a project: refreshes the sitemap (when automatic) and the search
 * index first. One deploy at a time, from the Publish screen or the scheduler.
 * Progress is shown only for the open project.
 *
 * A production deploy stops when the live version wasn't published from this folder,
 * unless `force` is set (the user saw the warning and chose to publish anyway). The
 * scheduler never forces.
 */
export async function deployProject(
  root: string,
  target: DeployTarget,
  force = false
): Promise<DeployResult> {
  if (deploying)
    throw new Error(
      deploying === root
        ? 'This site is being published already. Wait for it to finish.'
        : 'Another project is being published. Wait for it to finish.'
    )
  deploying = root
  run = { root, target, progress: null }
  const report = (event: Extract<AppEvent, { type: 'deploy' }>): void => {
    if (run?.root === root) run.progress = event.progress
    if (getWorkspace()?.root === root) broadcast(event)
  }
  let failure: string | null = null
  try {
    // With sync on, publish on top of what the other computers have, never over it.
    const synced = target === 'production' && (await isSyncOn(root))
    if (synced) {
      report({
        type: 'deploy',
        progress: { phase: 'scan', message: 'Syncing with your other computers…' }
      })
      const sync = await syncNow(root)
      if (sync.conflicts.length) throw conflictError(sync)
    }
    if ((await getSiteSettings(root)).seo.sitemapAuto) await writeSitemap(root)
    await refreshSearch(root)
    await refreshTracking(root)
    await refreshVideos(root)
    await refreshConsent(root)
    const site = await getSiteSettings(root)
    const onProgress = (progress: Parameters<typeof report>[0]['progress']): void =>
      report({ type: 'deploy', progress })
    if (site.deploy.target !== 'pages' && target === 'preview')
      throw new Error(
        'Preview deploys are for Pages projects for now. Publish to production instead.'
      )
    if (target === 'production' && !force) {
      const foreign = await checkLive(root)
      if (foreign && !foreign.createdOn)
        throw new Error(
          `Not published: the server folder already has files that CraftPages didn’t put there. ` +
            'Publishing could overwrite them. Publish from the Publish screen and choose “Publish anyway”, ' +
            'or pick an empty folder in Project settings → Deploy.'
        )
      if (foreign)
        throw new Error(
          `Not published: the live site was published from somewhere else on ${new Date(foreign.createdOn).toLocaleString()}` +
            `${foreign.source ? ` (${foreign.source})` : ''}. Publishing would replace it with this folder, ` +
            'and changes made there would be lost. Get the latest files into this folder first, ' +
            'or publish from the Publish screen and choose “Publish anyway”.'
        )
    }
    let result: DeployResult
    const started = Date.now()
    log.info('publish', `Publishing (${target})`, {
      target: site.deploy.target,
      ...(site.deploy.target === 'server' ? { remoteDir: site.deploy.remoteDir || '/' } : {}),
      force
    })
    if (site.deploy.target === 'server') {
      const connection = await serverConnection(root)
      result = await server.deployServer(root, site, connection, onProgress, trust(connection))
    } else
      result =
        site.deploy.target === 'workers'
          ? await workers.deployWorker(root, site, await credentialsFor(root), onProgress)
          : await cloudflare.deployPages(root, site, await credentialsFor(root), target, onProgress)
    log.info('publish', 'Published', {
      uploaded: result.uploaded,
      total: result.total,
      seconds: Math.round((Date.now() - started) / 1000)
    })
    if (target === 'production') {
      await cloudflare.rememberPublished(root, result.id)
      await recordVersion(root, site, result)
      // The other computers learn about this publish right away.
      if (synced)
        await syncNow(root).catch((error) =>
          log.warn('publish', 'Sync after publishing failed', error)
        )
    }
    return result
  } catch (error) {
    log.error('publish', 'Publish failed', error)
    failure = (error as Error).message
    report({ type: 'deploy', progress: { phase: 'error', message: failure } })
    throw error
  } finally {
    deploying = null
    run = null
    // After the deploy state and the published list are written: "ready to publish" and a
    // Publish screen that didn't start this publish can ask again now, and get the truth.
    broadcast({ type: 'deploy-end', root, target, error: failure })
  }
}

/**
 * Keeps what was just published as a version (Publish → History). A failure here never
 * fails the publish: the site is live either way.
 */
async function recordVersion(
  root: string,
  site: Awaited<ReturnType<typeof getSiteSettings>>,
  result: DeployResult
): Promise<void> {
  try {
    const published = new Set(
      (
        await cloudflare.publishedFiles(root, site, { server: site.deploy.target === 'server' })
      ).map((file) => file.path)
    )
    const unpublished = (await listFiles(root))
      .map((file) => file.path)
      .filter((path) => !published.has(path))
    const where =
      site.deploy.target === 'server'
        ? `${(await connectionById(site.deploy.connection)).host}${site.deploy.remoteDir ? ` · ${site.deploy.remoteDir}` : ''}`
        : site.deploy.target === 'workers'
          ? `Worker ${site.deploy.workerName}`
          : `Pages ${site.deploy.projectName}`
    await createSnapshot(root, {
      kind: 'publish',
      label: `Published to ${where}`,
      unpublished,
      deploy: { target: site.deploy.target, id: result.id, url: result.url, where }
    })
  } catch (error) {
    console.error('Could not record the published version:', error)
    log.warn('publish', 'Could not record the published version', error)
  }
}

/** The project's recent deployments, newest first. */
export async function listDeploymentsFor(root: string): Promise<Deployment[]> {
  const site = await getSiteSettings(root)
  if (site.deploy.target === 'server') {
    const connection = await serverConnection(root)
    const { manifest } = await server.liveServerState(connection, site, trust(connection))
    return server.serverDeployments(manifest, site)
  }
  const creds = await credentialsFor(root)
  if (site.deploy.target === 'workers') {
    if (!site.deploy.workerName) throw new Error('Choose a Worker in Project settings first.')
    return workers.listWorkerDeployments(creds, site.deploy.workerName).catch((error: Error) => {
      // A Worker that hasn't been published yet has no deployments.
      if (/not found|does not exist|10007/i.test(error.message)) return []
      throw error
    })
  }
  if (!site.deploy.projectName)
    throw new Error('Choose a Cloudflare Pages project in Project settings first.')
  return cloudflare.listDeployments(creds, site.deploy.projectName)
}

/** Puts an earlier deployment back in production. */
export async function rollbackFor(root: string, id: string): Promise<void> {
  const site = await getSiteSettings(root)
  if (site.deploy.target === 'server')
    throw new Error('Rolling back on a server isn’t available yet.')
  const creds = await credentialsFor(root)
  if (site.deploy.target === 'workers')
    await workers.rollbackWorker(creds, site.deploy.workerName, id)
  else await cloudflare.rollback(creds, site.deploy.projectName, id)
  // Rolling back here is this folder's choice, so that version counts as published from here.
  await cloudflare.rememberPublished(root, id)
}
