import { app, shell, BrowserWindow, nativeTheme, session } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { allowExternalScripts, applyMcpSettings, openWorkspace, registerIpc } from './ipc'
import { applyBackgroundSettings, setupBackground, startedHidden } from './background'
import { setShowApp, startScheduler } from './scheduler'
import { stopMcp } from './mcp/server'
import { flushDraftsSync } from './drafts'
import { blockRemoteScripts } from './preview/capture'
import { isFormsHost } from './craftforms'
import { getAppSettings } from './settings'
import { setupUpdates } from './updates'
import { log, startLog } from './log'
import { previewUrl } from './editing'
import { initialBounds, MIN_HEIGHT, MIN_WIDTH, trackWindowState } from './window-state'

// Development keeps its own settings folder ("CraftPages Dev"), so `npm run dev` and an
// installed CraftPages can run side by side without sharing settings, tokens or recent
// projects. Test runs can point it elsewhere with --cp-user-data=<folder>.
const testProfile = process.argv.find((arg) => arg.startsWith('--cp-user-data='))
if (is.dev)
  app.setPath(
    'userData',
    testProfile
      ? testProfile.slice('--cp-user-data='.length)
      : join(app.getPath('appData'), `${app.getName()} Dev`)
  )
// A test profile keeps its log too, so a test can read what it needs (the connect URL
// with CRAFTPAGES_NO_BROWSER) without touching the real logs folder.
if (is.dev && testProfile)
  app.setAppLogsPath(join(testProfile.slice('--cp-user-data='.length), 'logs'))

function createWindow(): BrowserWindow {
  const { maximized, ...bounds } = initialBounds()
  const mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#16171a' : '#ffffff',
    // macOS takes the dock icon from the app (below); Windows and Linux from the window.
    ...(process.platform !== 'darwin' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  trackWindowState(mainWindow)
  mainWindow.on('ready-to-show', () => {
    if (maximized) mainWindow.maximize()
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (/^https?:\/\//.test(details.url)) shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // The app UI never navigates away; links inside preview iframes don't count (they're subframes).
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow.webContents.getURL()) event.preventDefault()
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return mainWindow
}

/** Brings the app to the front, opening the window again if it was closed (tray mode). */
function showApp(): void {
  const [window] = BrowserWindow.getAllWindows()
  if (!window) {
    createWindow()
    return
  }
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

/**
 * The post editor shows the site's images by their site path ("/assets/blog/x.jpg"), and the
 * app's own page is file:// (or the dev server), so that path pointed at the disk's root (or at
 * the dev server) and every image in a post showed broken. Such an image request goes to the
 * preview server instead, which serves the open site. The post keeps its site path.
 */
const rendererBase =
  is.dev && process.env['ELECTRON_RENDERER_URL']
    ? new URL(process.env['ELECTRON_RENDERER_URL']).origin + '/'
    : pathToFileURL(join(__dirname, '../renderer')).href + '/'
/** Paths the dev server answers itself (Vite's modules), never a site's. */
const DEV_OWN = /^\/(src|@|node_modules)\//

function siteImage(url: string, resourceType: string): Promise<string | null> | null {
  if (resourceType !== 'image') return null
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  const fromApp = rendererBase.startsWith('file:')
    ? parsed.protocol === 'file:' && !parsed.href.startsWith(rendererBase)
    : parsed.origin + '/' === rendererBase && !DEV_OWN.test(parsed.pathname)
  if (!fromApp) return null
  // No folder open: previewUrl() throws, and the request goes on as it was.
  return previewUrl(decodeURIComponent(parsed.pathname)).then((to) => to + parsed.search)
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('app.craftpages')
  // A packaged build has it from icon.icns; in development the dock would show Electron's.
  if (process.platform === 'darwin') app.dock?.setIcon(icon)

  // F12 opens DevTools in development; Cmd/Ctrl+R is ignored in production.
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Preview iframes run the site's CSS and images, but never remote scripts or beacons.
  blockRemoteScripts(
    session.defaultSession,
    (host) => allowExternalScripts() || isFormsHost(host),
    siteImage
  )

  startLog()
  registerIpc(icon)
  setupUpdates()
  setupBackground(icon, showApp)
  setShowApp(showApp)
  // Started at login: stay in the menu bar until the user opens the app.
  if (!startedHidden()) createWindow()

  getAppSettings()
    .then(async (settings) => {
      if (settings.lastWorkspace)
        await openWorkspace(settings.lastWorkspace).catch((error) =>
          log.warn('app', 'Could not reopen the last project', error)
        )
      await applyMcpSettings()
      startScheduler()
      await applyBackgroundSettings(icon)
    })
    .catch((error) => {
      console.error('Startup failed', error)
      log.error('app', 'Startup failed', error)
    })

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) showApp()
  })
})

// After the quit was confirmed (see background.ts: it asks while something is scheduled).
app.on('will-quit', () => {
  flushDraftsSync()
  stopMcp().catch(() => {})
})
