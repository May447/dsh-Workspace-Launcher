import { createReadStream, statSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, extname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { app, BrowserWindow, clipboard, desktopCapturer, dialog, ipcMain, nativeImage, protocol, screen, session, shell } from 'electron'
import { CHANNELS, type LaunchStatus, type LauncherSettings, type LauncherWindow, type StartOptions, type WorkspaceEntry } from '@shared/contract'
import { normalizeSettings } from '@shared/defaults'
import { resolveLanguage, setLocale, t } from '@shared/i18n'
import { sizeFor } from '@shared/window-shape'
import { LaunchEngine } from './engine'
import { SettingsStore } from './settings-store'

/*
 * Dev/CI affordance: keep Electron's own caches (cookies, GPU cache, crashpad)
 * inside a caller-provided directory instead of the user profile. Used by the
 * sandboxed dev loop and harmless in normal runs.
 */
const userDataOverride = process.env['DSH_STARTER_USER_DATA']
if (userDataOverride !== undefined && userDataOverride !== '') {
  /* Electron insists on an absolute path; a relative dev value is resolved
     against the working directory instead of crashing the whole main process. */
  app.setPath('userData', resolve(userDataOverride))
}

/*
 * The startup clip is the only thing served from here.
 *
 * A privileged scheme gives `<video>` a normal URL with Range support, so a
 * large clip streams off disk instead of being base64'd through IPC (which
 * would pin the whole file in the renderer heap). `standard`/`secure` make the
 * origin usable for media; nothing else is ever exposed on this scheme.
 */
const MEDIA_SCHEME = 'dsh-media'
protocol.registerSchemesAsPrivileged([
  { scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
])

/*
 * A muted video autoplays fine, but with sound enabled the clip still has to
 * start without a click: the app just opened, so no user gesture exists yet.
 */
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

/** Flags that drive an unattended smoke run; all are ignored in normal launches. */
interface DevFlags {
  /** `--capture <file>`: render one frame to PNG, then exit. */
  capture?: string | undefined
  /** `--dump-dom <file>`: write the renderer's `body.innerText`, then exit. */
  dumpDom?: string | undefined
  /** `--autostart`: start a launch before capturing, instead of waiting for a click. */
  autostart: boolean
  /** `--capture-delay <ms>`: extra settle time before capture/dump. */
  delay: number
  /**
   * `--quit-while-running`: skip the explicit `engine.stop()` at the end of the
   * smoke run, so the app-quit shutdown path (`before-quit`) is exercised.
   */
  quitWhileRunning: boolean
  /**
   * `--ui <action>`: click the `[data-action]` control before capturing, so a
   * headless run can screenshot the drawer or the log sheet instead of the idle
   * stage. Only used for visual smoke runs.
   */
  ui?: string | undefined
  /**
   * `--capture-window <file>`: grab the *composited* window (native title-bar
   * buttons included) via desktopCapturer. `capturePage` cannot see the OS
   * window-controls overlay, so this is the only way to check that strip.
   */
  captureWindow?: string | undefined
  /**
   * `--send-key <key>`: send one keystroke to the page before capturing, so a
   * keyboard path can be exercised headlessly (the startup clip's Enter skip is
   * the first user). Electron accelerator names: `Enter`, `Escape`, `F5`…
   */
  sendKey?: string | undefined
}

function parseDevFlags(argv: readonly string[]): DevFlags {
  const valueOf = (name: string): string | undefined => {
    const index = argv.indexOf(name)
    if (index === -1) return undefined
    return argv[index + 1]
  }
  const rawDelay = Number(valueOf('--capture-delay') ?? '600')
  const ui = valueOf('--ui')
  return {
    capture: valueOf('--capture'),
    dumpDom: valueOf('--dump-dom'),
    autostart: argv.includes('--autostart'),
    delay: Number.isFinite(rawDelay) && rawDelay >= 0 ? rawDelay : 600,
    quitWhileRunning: argv.includes('--quit-while-running'),
    // Whitelisted shape: the value is interpolated into a selector.
    ui: ui !== undefined && /^[a-z]+(,[a-z]+)*$/.test(ui) ? ui : undefined,
    captureWindow: valueOf('--capture-window'),
    // Whitelisted shape: the value is handed to `sendInputEvent`.
    sendKey: (() => {
      const key = valueOf('--send-key')
      return key !== undefined && /^[A-Za-z0-9]+$/.test(key) ? key : undefined
    })(),
  }
}

const devFlags = parseDevFlags(process.argv)
const smokeMode = devFlags.autostart || devFlags.capture !== undefined || devFlags.dumpDom !== undefined || devFlags.ui !== undefined || devFlags.captureWindow !== undefined || devFlags.sendKey !== undefined
const settings = new SettingsStore()
const engine = new LaunchEngine()

/**
 * Last settings snapshot, kept for the synchronous preload read and for the
 * media protocol. `SettingsStore.get()` is the source of truth; this is only
 * the copy hoisted so `settings:sync` can answer without an async hop.
 */
let settingsSnapshot: LauncherSettings | undefined

let launcherWindow: BrowserWindow | undefined

function createLauncherWindow(shape: LauncherWindow): BrowserWindow {
  /* Shape comes from settings (ratio + share of the work area), never a fixed box. */
  const { width, height } = sizeFor(shape, screen.getPrimaryDisplay().workAreaSize)

  const window = new BrowserWindow({
    width,
    height,
    minWidth: 960,
    minHeight: 540,
    center: true,
    show: false,
    /* Window/taskbar icon; packaged builds ship it via extraResources. */
    icon: app.isPackaged ? join(process.resourcesPath, 'app-icon.png') : join(app.getAppPath(), 'resources', 'icon.png'),
    backgroundColor: '#08090d',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform === 'win32'
      ? {
          /*
           * A transparent overlay keeps the native min/max/close buttons but lets
           * the wallpaper run underneath them. Without this the OS paints an
           * opaque rectangle in the top-right corner of an otherwise glass window.
           * `#RRGGBBAA` is an accepted format and supports transparency.
           */
          titleBarOverlay: { color: '#00000000', symbolColor: '#e6eaf5', height: 44 },
        }
      : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      /* Sandboxed: the preload only needs ipcRenderer/contextBridge/webUtils, and
         all three work in a sandboxed preload — verified with a real file drop. */
      sandbox: true,
      /*
       * A launcher window that an OS-occluded browser window covers still has to
       * paint: Chromium otherwise throttles it, and both the visuals and the
       * `--capture` smoke frames go stale (they wait for a composited frame that
       * never comes).
       */
      backgroundThrottling: false,
    },
  })

  window.once('ready-to-show', () => { window.show() })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl !== undefined) void window.loadURL(rendererUrl)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))

  window.on('closed', () => { launcherWindow = undefined })
  return window
}

/** Re-apply the shape while running (the settings panel changes it live). */
function applyWindowShape(shape: LauncherWindow): void {
  if (launcherWindow === undefined || launcherWindow.isDestroyed()) return
  const { width, height } = sizeFor(shape, screen.getPrimaryDisplay().workAreaSize)
  const [currentWidth, currentHeight] = launcherWindow.getSize()
  if (currentWidth === width && currentHeight === height) return
  launcherWindow.setSize(width, height)
  launcherWindow.center()
}

/** MIME types Chromium in this Electron build can decode. */
const VIDEO_TYPES: Readonly<Record<string, string>> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
}

/** Parse one `bytes=start-end` header into an inclusive slice of the file. */
function parseRange(header: string | null, size: number): { start: number; end: number } | undefined {
  if (header === null) return undefined
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (match === null) return undefined
  const startText = match[1] ?? ''
  const endText = match[2] ?? ''
  if (startText === '' && endText === '') return undefined

  let start: number
  let end: number
  if (startText === '') {
    /* Suffix range: the last N bytes (`bytes=-1024`). */
    const suffix = Number(endText)
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return undefined
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(startText)
    end = endText === '' ? size - 1 : Math.min(Number(endText), size - 1)
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return undefined
  if (start < 0 || start > end || start >= size) return undefined
  return { start, end }
}

/** One byte range from disk as a web stream (`Response` accepts these directly). */
function streamRange(path: string, start: number, end: number): ReadableStream<Uint8Array> {
  return Readable.toWeb(createReadStream(path, { start, end })) as unknown as ReadableStream<Uint8Array>
}

/**
 * Serve the startup clip to `<video>`.
 *
 * Only `dsh-media://animation/video` exists, and it resolves through the stored
 * path every request — there is no path in the URL, so a compromised renderer
 * cannot turn this channel into an arbitrary file reader (same rule as the
 * backdrop image, see `background:load`).
 */
function registerMediaProtocol(): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    const url = new URL(request.url)
    if (url.hostname !== 'animation' || url.pathname !== '/video') return new Response(null, { status: 404 })

    const current = await settings.get()
    const path = current.animation.videoPath
    if (path === null) return new Response(null, { status: 404 })

    let size: number
    try {
      size = statSync(path).size
    } catch {
      /* Deleted or moved since it was picked: the renderer fails open. */
      return new Response(null, { status: 404 })
    }
    if (size === 0) return new Response(null, { status: 404 })

    const type = VIDEO_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream'
    const headers: Record<string, string> = {
      'content-type': type,
      'accept-ranges': 'bytes',
      'cache-control': 'no-store',
    }
    if (request.method === 'HEAD') {
      return new Response(null, { status: 200, headers: { ...headers, 'content-length': String(size) } })
    }

    const range = parseRange(request.headers.get('range'), size)
    if (range === undefined) {
      return new Response(streamRange(path, 0, size - 1), {
        status: 200,
        headers: { ...headers, 'content-length': String(size) },
      })
    }
    return new Response(streamRange(path, range.start, range.end), {
      status: 206,
      headers: {
        ...headers,
        'content-length': String(range.end - range.start + 1),
        'content-range': `bytes ${String(range.start)}-${String(range.end)}/${String(size)}`,
      },
    })
  })
}

/** Only hand http(s) URLs to the OS; never `file:` etc. */
function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/** Compare workspace paths; Windows paths are case-insensitive. */
function samePath(left: string, right: string): boolean {
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right
}

/** Resolve the workspace to launch and start the child, handing the URL onward when configured. */
async function startLaunch(options?: StartOptions): Promise<LaunchStatus> {
  const current = await settings.get()
  const phase = engine.getStatus().phase
  if (phase === 'starting' || phase === 'ready') return engine.getStatus()

  const requested = options?.workspaceId === undefined
    ? current.workspaces[0]
    : current.workspaces.find((workspace) => workspace.id === options.workspaceId || samePath(workspace.path, options.workspaceId ?? ''))
  const home = app.getPath('home')
  const workspace = requested ?? { id: 'home', name: home, path: home }
  const status = await engine.start(current, workspace)
  if (status.phase === 'ready' && status.url !== undefined && current.openOnReady === 'external') {
    await shell.openExternal(status.url)
  }
  return status
}

function registerIpc(): void {
  /* The preload reads this before the first paint (see `readInitialSettings`). */
  ipcMain.on(CHANNELS.settingsSync, (event) => {
    event.returnValue = settingsSnapshot ?? normalizeSettings(undefined)
  })

  ipcMain.handle(CHANNELS.settingsGet, async () => await settings.get())
  ipcMain.handle(CHANNELS.settingsSave, async (_event, next: LauncherSettings) => {
    const saved = await settings.save(next)
    settingsSnapshot = saved
    /* Main-process messages (dialogs, engine errors) speak the same language. */
    setLocale(resolveLanguage(saved.language, app.getLocale()))
    applyWindowShape(saved.window)
    return saved
  })

  ipcMain.handle(CHANNELS.workspacePick, async (): Promise<WorkspaceEntry | null> => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'], title: 'Choose a workspace for DSH' })
    const first = result.filePaths[0]
    if (result.canceled || first === undefined) return null
    const current = await settings.get()
    const known = current.workspaces.find((workspace) => samePath(workspace.path, first))
    const entry: WorkspaceEntry = {
      id: known?.id ?? first,
      name: known?.name ?? (first.split(/[\\/]/).filter(Boolean).pop() ?? first),
      path: first,
    }
    // Picked workspaces go to the front and are never duplicated.
    await settings.save({ ...current, workspaces: [entry, ...current.workspaces.filter((workspace) => !samePath(workspace.path, first))] })
    return entry
  })

  ipcMain.handle(CHANNELS.launchStart, async (_event, options: StartOptions | undefined) => await startLaunch(options))
  ipcMain.handle(CHANNELS.launchStop, async () => await engine.stop())
  ipcMain.handle(CHANNELS.launchStatus, () => engine.getStatus())

  /* Renderer-side clipboard is gated on a secure context; go through the OS. */
  ipcMain.handle(CHANNELS.clipboardWrite, (_event, text: unknown) => {
    if (typeof text === 'string' && text !== '') clipboard.writeText(text)
  })

  ipcMain.handle(CHANNELS.uiOpen, async (_event, url: unknown) => {
    if (typeof url !== 'string' || !isHttpUrl(url)) return
    await shell.openExternal(url)
  })

  ipcMain.handle(CHANNELS.backgroundPick, async (): Promise<string | null> => {
    const result = await dialog.showOpenDialog({
      title: t('选择背景图片'),
      properties: ['openFile'],
      filters: [{ name: t('图片'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }],
    })
    const first = result.filePaths[0]
    return result.canceled || first === undefined ? null : first
  })

  /*
   * The chosen path is stored as-is (the user asked for no copying), but the
   * renderer cannot read `file:` images from an `http:` dev origin, so main
   * hands back a size-capped JPEG data URL instead. 2560 px keeps a 4K photo
   * usable without pushing 30 MB of base64 over IPC.
   */
  ipcMain.handle(CHANNELS.backgroundLoad, async (_event, path: unknown): Promise<string | null> => {
    if (typeof path !== 'string' || path === '') return null
    /* Only the picture the user actually selected is readable. Without this the
       channel is an arbitrary-image-to-base64 gadget for a compromised renderer. */
    const current = await settings.get()
    if (current.background.imagePath === null || !samePath(current.background.imagePath, path)) return null
    const image = nativeImage.createFromPath(path)
    if (image.isEmpty()) return null
    const size = image.getSize()
    const scaled = size.width > 2560 ? image.resize({ width: 2560, quality: 'good' }) : image
    return `data:image/jpeg;base64,${scaled.toJPEG(82).toString('base64')}`
  })

  /* The clip itself is streamed by the `dsh-media` protocol; only the pick lives here. */
  ipcMain.handle(CHANNELS.animationPick, async (): Promise<string | null> => {
    const result = await dialog.showOpenDialog({
      title: t('选择启动动画'),
      properties: ['openFile'],
      filters: [
        { name: t('视频'), extensions: ['mp4', 'webm', 'mov', 'm4v', 'ogv'] },
        { name: t('所有文件'), extensions: ['*'] },
      ],
    })
    const first = result.filePaths[0]
    return result.canceled || first === undefined ? null : first
  })

  ipcMain.handle(CHANNELS.windowFullscreen, (_event, on: unknown) => {
    if (typeof on !== 'boolean') return
    if (launcherWindow === undefined || launcherWindow.isDestroyed()) return
    launcherWindow.setFullScreen(on)
  })
}

/* Broadcast every transition/output chunk to the launcher renderer. */
engine.on('log', (chunk) => {
  if (launcherWindow === undefined || launcherWindow.isDestroyed()) return
  launcherWindow.webContents.send(CHANNELS.logEvent, chunk)
})
engine.on('status', (status) => {
  if (launcherWindow === undefined || launcherWindow.isDestroyed()) return
  launcherWindow.webContents.send(CHANNELS.statusEvent, status)
})

/* In smoke mode echo engine activity to stdout so a headless run is inspectable. */
if (smokeMode) {
  engine.on('log', (chunk) => {
    const text = chunk.data.replace(/\s+$/, '')
    if (text === '') return
    console.log(`smoke: ${chunk.stream}: ${text.slice(0, 400)}`)
  })
  engine.on('status', (status) => {
    const parts = [`phase=${status.phase}`]
    if (status.url !== undefined) parts.push(`url=${status.url}`)
    if (status.error !== undefined) parts.push(`error=${status.error}`)
    if (status.exitCode !== undefined) parts.push(`exitCode=${String(status.exitCode)}`)
    if (status.signal !== undefined && status.signal !== null) parts.push(`signal=${status.signal}`)
    console.log(`smoke: status ${parts.join(' ')}`)
  })
}

/** Fail a smoke-harness step instead of hanging the whole run. */
async function withTimeout<T>(promise: Promise<T>, milliseconds: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => { reject(new Error(`${label} timed out after ${String(milliseconds)}ms`)) }, milliseconds)
  })
  try {
    return await Promise.race([promise, deadline])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** Unattended smoke run: preload state, optionally launch, then dump DOM and/or capture a frame. */
async function runSmoke(window: BrowserWindow): Promise<void> {
  if (devFlags.autostart) {
    try {
      const status = await startLaunch()
      console.log(`smoke: launch phase=${status.phase}${status.url === undefined ? '' : ` url=${status.url}`}${status.error === undefined ? '' : ` error=${status.error}`}`)
    } catch (error) {
      console.error('smoke: launch failed', error)
    }
  }

  await new Promise((resolve) => { setTimeout(resolve, devFlags.delay) })

  /*
   * The click runs *after* the settle delay: at `did-finish-load` the renderer
   * has not read settings yet, so controls that depend on them are still
   * disabled and a click would be swallowed. `--ui a,b` clicks in order, which
   * is enough to open the drawer and then expand a section inside it.
   */
  if (devFlags.ui !== undefined) {
    for (const action of devFlags.ui.split(',').filter((part) => part !== '')) {
      const selector = `[data-action="${action}"]`
      await withTimeout(
        window.webContents.executeJavaScript(
          `(() => {
             const el = document.querySelector('${selector}')
             if (el === null) return false
             el.click()
             el.scrollIntoView({ block: 'center' })
             return true
           })()`,
        ) as Promise<unknown>,
        8_000,
        `ui click ${action}`,
      )
        .then((hit) => { console.log(`smoke: clicked ${selector} hit=${String(hit)}`) })
        .catch((error: unknown) => { console.error(`smoke: ui click ${action} failed`, error) })
      // Let the transition (drawer slide, section expand) finish.
      await new Promise((resolve) => { setTimeout(resolve, 420) })
    }
  }

  /*
   * One keystroke through Chromium's own input pipeline. Screenshots cannot
   * prove a shortcut works, and `el.click()` bypasses hit testing — this is the
   * cheapest honest check for keyboard-only paths.
   */
  if (devFlags.sendKey !== undefined) {
    window.webContents.sendInputEvent({ type: 'keyDown', keyCode: devFlags.sendKey })
    window.webContents.sendInputEvent({ type: 'keyUp', keyCode: devFlags.sendKey })
    console.log(`smoke: sent key ${devFlags.sendKey}`)
    // Long enough for the fade + the window resize that follows a skip.
    await new Promise((resolve) => { setTimeout(resolve, 900) })
  }

  if (devFlags.dumpDom !== undefined) {
    const dumpTarget = devFlags.dumpDom
    const text = await withTimeout(
      window.webContents.executeJavaScript('document.body.innerText') as Promise<string>,
      8_000,
      'DOM dump',
    ).catch((error: unknown) => {
      console.error('smoke: DOM dump failed', error)
      return ''
    })
    await mkdir(dirname(dumpTarget), { recursive: true })
    await writeFile(dumpTarget, text.slice(0, 64_000), 'utf8')
    console.log(`dumped DOM text to ${dumpTarget}`)
  }
  if (devFlags.capture !== undefined) {
    const captureFile = devFlags.capture
    const image = await withTimeout(window.webContents.capturePage(), 15_000, 'frame capture').catch((error: unknown) => {
      console.error('smoke: frame capture failed', error)
      return undefined
    })
    if (image !== undefined) {
      await mkdir(dirname(captureFile), { recursive: true })
      await writeFile(captureFile, image.toPNG())
      console.log(`captured ${captureFile}`)
    }
  }

  /*
   * `capturePage` renders the web contents only, so the OS window-controls strip
   * is invisible to it. A desktopCapturer window thumbnail is the composited
   * window and does include that strip — the only way to catch a black overlay.
   */
  if (devFlags.captureWindow !== undefined) {
    const shotFile = devFlags.captureWindow
    let mediaId: string | undefined
    try {
      mediaId = window.getMediaSourceId()
    } catch {
      mediaId = undefined
    }
    const shot = await withTimeout(
      desktopCapturer
        .getSources({ types: ['window'], thumbnailSize: { width: 2600, height: 1800 } })
        .then((sources) => {
          const own = sources.find((source) => source.id === mediaId) ?? sources.find((source) => source.name === window.getTitle())
          return own?.thumbnail ?? null
        }),
      15_000,
      'window capture',
    ).catch((error: unknown) => {
      console.error('smoke: window capture failed', error)
      return null
    })
    if (shot !== null && shot !== undefined && !shot.isEmpty()) {
      await mkdir(dirname(shotFile), { recursive: true })
      await writeFile(shotFile, shot.toPNG())
      console.log(`captured window ${shotFile}`)
    } else {
      console.error('smoke: window capture produced no image')
    }
  }

  if (devFlags.quitWhileRunning) {
    // Deliberately leave the child alive: `before-quit` below must stop it.
    console.log('smoke: quitting while dsh is running (before-quit shutdown path)')
    app.quit()
    return
  }

  const stopped = await engine.stop()
  console.log(`smoke: stopped phase=${stopped.phase} exitCode=${String(stopped.exitCode)} signal=${String(stopped.signal ?? 'null')}`)
  app.quit()
}

/*
 * One launcher per machine: two instances would spawn two `dsh` children and
 * race on the same settings.json.
 */
/* Smoke runs must not be blocked by a launcher the developer already has open. */
const hasSingleInstanceLock = smokeMode ? true : app.requestSingleInstanceLock()

app.on('second-instance', () => {
  if (launcherWindow === undefined || launcherWindow.isDestroyed()) return
  if (launcherWindow.isMinimized()) launcherWindow.restore()
  launcherWindow.focus()
})

/** Deny every renderer capability the launcher does not use. */
function hardenSession(): void {
  const allowed = new Set(smokeMode ? ['media', 'display-capture'] : [])
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(allowed.has(permission))
  })
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => allowed.has(permission))
}

/**
 * The renderer only ever shows local files, so any navigation or new window is
 * either a bug or an attempt to escape: refuse it, and hand http(s) URLs to the
 * user's real browser instead of an Electron window.
 */
function hardenWebContents(contents: Electron.WebContents): void {
  contents.setWindowOpenHandler(({ url }) => {
    if (isHttpUrl(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event, url) => {
    if (url !== contents.getURL()) event.preventDefault()
  })
  contents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })
}

if (hasSingleInstanceLock) void app.whenReady().then(async () => {
  registerIpc()
  registerMediaProtocol()
  hardenSession()
  app.on('web-contents-created', (_event, contents) => { hardenWebContents(contents) })
  const current = await settings.get()
  settingsSnapshot = current
  /* Before any window or dialog exists: pick the language once, early. */
  setLocale(resolveLanguage(current.language, app.getLocale()))
  launcherWindow = createLauncherWindow(current.window)

  if (smokeMode) {
    launcherWindow.webContents.once('did-finish-load', () => {
      runSmoke(launcherWindow as BrowserWindow).catch((error: unknown) => {
        console.error('smoke: failed', error)
        void engine.stop().finally(() => { app.exit(1) })
      })
    })
  }
})

if (!hasSingleInstanceLock) app.quit()

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

/*
 * Never leave the dsh child running after the launcher goes away.
 *
 * `event.preventDefault()` once is essential: the quit must wait for
 * `engine.stop()` (graceful → force tree kill on Windows) before the Electron
 * process exits, otherwise the shutdown race leaves `node bin.js web` orphans
 * behind. The second `app.quit()` re-enters with `shutdownStarted === true` and
 * is allowed through.
 */
let shutdownStarted = false
app.on('before-quit', (event) => {
  if (shutdownStarted) return
  event.preventDefault()
  shutdownStarted = true
  void engine.stop().finally(() => {
    const status = engine.getStatus()
    console.log(`shutdown: dsh phase=${status.phase} exitCode=${String(status.exitCode)} signal=${String(status.signal ?? 'null')}`)
    app.quit()
  })
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    void settings.get().then((current) => { launcherWindow = createLauncherWindow(current.window) })
  }
})
