import { Menu, Tray, app, BrowserWindow, nativeImage, session } from 'electron'
import path from 'node:path'
import { createMainWindow } from './app/window'
import { Logger } from './core/logger'
import { registerAppProtocol, registerAppScheme } from './core/protocol'
import { backupFile, readJson, writeJsonAtomic } from './core/store'
import { registerIpc, type ConfigService } from './ipc/register'
import { initConversations } from './modules/ai/conversations'
import { aiService, configureAiService } from './modules/ai/service'
import { entriesService, initEntriesService } from './modules/entries/service'
import { filesService, initFilesService } from './modules/files/service'
import { configureServer, serverService } from './modules/server/service'
import { gamesService } from './modules/games/service'
import { gameFoldersService, initGameFolders } from './modules/games/folders'
import { hardwareService } from './modules/hardware/service'
import { networkService } from './modules/network/service'
import { initNetworkControl, networkControlService } from './modules/network/adapters'
import { securityService } from './modules/security/service'
import { storageService } from './modules/storage/service'
import { systemService } from './modules/system/service'
import {
  DEFAULT_CONFIG,
  type AppConfig,
  type ConfigPatch,
  type WindowState
} from '@shared/ipc'

registerAppScheme()

// 显示名改为 ONXY 后仍固定使用原数据目录，避免旧用户数据丢失。
if (!process.argv.some((arg) => arg.startsWith('--user-data-dir='))) {
  app.setPath('userData', path.join(app.getPath('appData'), 'nenux'))
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
let logger: Logger | null = null
let configPath = ''
let backupsDir = ''
let config: AppConfig = DEFAULT_CONFIG

function normalizeConfig(value: Partial<AppConfig> | null): AppConfig {
  const raw = value ?? {}
  const theme = raw.appearance?.theme
  const validTheme =
    theme === 'ice' || theme === 'emerald' || theme === 'violet' || theme === 'amber'
      ? theme
      : DEFAULT_CONFIG.appearance.theme

  const distro =
    typeof raw.server?.distro === 'string' && raw.server.distro.trim()
      ? raw.server.distro.trim()
      : DEFAULT_CONFIG.server.distro

  const aiModel =
    typeof raw.ai?.model === 'string' && raw.ai.model.trim()
      ? raw.ai.model.trim()
      : DEFAULT_CONFIG.ai.model

  const ollamaPath =
    typeof raw.ai?.ollamaPath === 'string' && raw.ai.ollamaPath.trim()
      ? raw.ai.ollamaPath.trim()
      : DEFAULT_CONFIG.ai.ollamaPath

  const backgroundImage =
    typeof raw.appearance?.backgroundImage === 'string' &&
    raw.appearance.backgroundImage.trim()
      ? raw.appearance.backgroundImage.trim()
      : null

  const backgroundBrightness =
    typeof raw.appearance?.backgroundBrightness === 'number' &&
    Number.isFinite(raw.appearance.backgroundBrightness)
      ? Math.min(Math.max(Math.round(raw.appearance.backgroundBrightness), 0), 200)
      : DEFAULT_CONFIG.appearance.backgroundBrightness

  const splashMode =
    raw.appearance?.splashMode === 'always' ? 'always' : 'once'

  const refreshModes = { ...DEFAULT_CONFIG.refresh.modes }
  if (raw.refresh?.modes && typeof raw.refresh.modes === 'object') {
    for (const key of Object.keys(refreshModes) as Array<keyof typeof refreshModes>) {
      const value = (raw.refresh.modes as Record<string, unknown>)[key]
      if (value === 'auto' || value === 'manual') refreshModes[key] = value
    }
  }

  const recentLimit =
    typeof raw.files?.recentLimit === 'number' && Number.isFinite(raw.files.recentLimit)
      ? Math.min(50, Math.max(1, Math.round(raw.files.recentLimit)))
      : DEFAULT_CONFIG.files.recentLimit

  const selectedAdapter =
    typeof raw.network?.selectedAdapter === 'string' && raw.network.selectedAdapter.trim()
      ? raw.network.selectedAdapter.trim().slice(0, 120)
      : null
  const disabledAdapter =
    typeof raw.network?.disabledAdapter === 'string' && raw.network.disabledAdapter.trim()
      ? raw.network.disabledAdapter.trim().slice(0, 120)
      : null
  const disabledAt =
    typeof raw.network?.disabledAt === 'string' && raw.network.disabledAt.trim()
      ? raw.network.disabledAt.trim()
      : null

  return {
    schemaVersion: 1,
    window: { ...DEFAULT_CONFIG.window, ...(raw.window ?? {}) },
    appearance: {
      ...DEFAULT_CONFIG.appearance,
      ...(raw.appearance ?? {}),
      theme: validTheme,
      backgroundImage,
      backgroundBrightness,
      splashMode
    },
    refresh: { ...DEFAULT_CONFIG.refresh, ...(raw.refresh ?? {}), modes: refreshModes },
    server: { distro },
    ai: {
      model: aiModel,
      ollamaPath
    },
    files: { recentLimit },
    network: { selectedAdapter, disabledAdapter, disabledAt }
  }
}

function loadConfig(): AppConfig {
  const loaded = readJson<Partial<AppConfig>>(configPath, DEFAULT_CONFIG, (error, quarantine) => {
    logger?.warn('config', 'corrupt', {
      message: String(error),
      quarantine
    })
  })
  return normalizeConfig(loaded)
}

function persistConfig(next: AppConfig): void {
  config = next
  writeJsonAtomic(configPath, next)
}

const configService: ConfigService = {
  get: () => config,
  patch: (patch: ConfigPatch) => {
    const next: AppConfig = {
      schemaVersion: 1,
      window: { ...config.window, ...(patch.window ?? {}) },
      appearance: { ...config.appearance, ...(patch.appearance ?? {}) },
      refresh: { ...config.refresh, ...(patch.refresh ?? {}) },
      server: { ...config.server, ...(patch.server ?? {}) },
      ai: { ...config.ai, ...(patch.ai ?? {}) },
      files: { ...config.files, ...(patch.files ?? {}) },
      network: { ...config.network, ...(patch.network ?? {}) }
    }
    const normalized = normalizeConfig(next)
    persistConfig(normalized)
    return normalized
  }
}

function applySecurityPolicy(): void {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false)
  })

  const csp =
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; " +
    "frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  const splashCsp =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; " +
    "img-src data:; frame-ancestors 'self'"

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    if (details.url.startsWith('app://')) {
      const isSplash = new URL(details.url).pathname.endsWith('/splash.html')
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [isSplash ? splashCsp : csp]
        }
      })
      return
    }
    callback({})
  })
}

function trayIconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(app.getAppPath(), 'build', 'icon.png')
}

function autoLaunchOptions(enabled: boolean): Electron.Settings {
  const args = app.isPackaged ? [] : [app.getAppPath()]
  return { openAtLogin: enabled, path: process.execPath, args }
}

function isAutoLaunchEnabled(): boolean {
  try {
    return app.getLoginItemSettings(autoLaunchOptions(false)).openAtLogin
  } catch {
    return false
  }
}

function setAutoLaunch(enabled: boolean): void {
  try {
    app.setLoginItemSettings(autoLaunchOptions(enabled))
  } catch (error) {
    logger?.warn('app', 'auto-launch-failed', { message: String(error) })
  }
}

function showMainWindow(): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function buildTrayMenu(): Menu {
  return Menu.buildFromTemplate([
    { label: '显示 ONXY', click: showMainWindow },
    {
      label: '开机自启动',
      type: 'checkbox',
      checked: isAutoLaunchEnabled(),
      click: (item) => {
        setAutoLaunch(item.checked)
        if (tray) tray.setContextMenu(buildTrayMenu())
      }
    },
    { type: 'separator' },
    {
      label: '退出 ONXY',
      click: () => {
        quitting = true
        app.quit()
      }
    }
  ])
}

function createTray(): void {
  if (tray) return
  const iconPath = trayIconPath()
  const image = nativeImage.createFromPath(iconPath)
  tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image.resize({ width: 32, height: 32 }))
  tray.setToolTip('ONXY')
  tray.setContextMenu(buildTrayMenu())
  tray.on('click', showMainWindow)
  tray.on('double-click', showMainWindow)
}

function bootstrap(): void {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })

  app.on('before-quit', () => {
    quitting = true
    logger?.info('app', 'before-quit')
  })

  void app.whenReady().then(() => {
    const userData = app.getPath('userData')
    configPath = path.join(userData, 'settings.json')
    backupsDir = path.join(userData, 'backups')

    logger = new Logger(path.join(userData, 'logs'))
    config = loadConfig()
    backupFile(configPath, backupsDir)

    initEntriesService({
      entriesPath: path.join(userData, 'entries.json'),
      backupsDir,
      scanHistoryPath: path.join(userData, 'work-scan-history.json')
    })

    configureServer(() => config.server.distro)
    configureAiService(() => config.ai)
    initConversations(path.join(userData, 'ai-conversations.json'))
    initGameFolders({ filePath: path.join(userData, 'game-folders.json') })
    initNetworkControl({
      tempDir: path.join(userData, 'network-control'),
      getConfig: () => config,
      patchConfig: (patch) => configService.patch(patch)
    })
    initFilesService({
      sourcesPath: path.join(userData, 'file-sources.json'),
      cachePath: path.join(userData, 'file-cache.json'),
      iconCacheDir: path.join(userData, 'file-icons'),
      getRecentLimit: () => config.files.recentLimit
    })

    registerAppProtocol(path.join(__dirname, '../renderer'))
    applySecurityPolicy()
    registerIpc({
      config: configService,
      system: systemService,
      hardware: hardwareService,
      storage: storageService,
      security: securityService,
      network: networkService,
      games: gamesService,
      gameFolders: gameFoldersService,
      networkControl: networkControlService,
      entries: entriesService,
      files: filesService,
      server: serverService,
      ai: aiService
    })

    mainWindow = createMainWindow(config, (state: WindowState) => {
      configService.patch({ window: state })
    })
    mainWindow.on('close', (event) => {
      if (quitting || !tray) return
      event.preventDefault()
      mainWindow?.hide()
    })
    mainWindow.on('closed', () => {
      mainWindow = null
    })
    createTray()

    mainWindow.webContents.on('did-finish-load', () => {
      void mainWindow?.webContents
        .executeJavaScript(
          `({
            requireType: typeof window.require,
            processType: typeof window.process,
            apiType: typeof window.nenux
          })`
        )
        .then((result: Record<string, unknown>) => {
          logger?.info('security', 'renderer-probe', result)
        })
        .catch((error: unknown) => {
          logger?.warn('security', 'renderer-probe-failed', {
            message: String(error)
          })
        })
    })

    logger.info('app', 'ready', {
      version: app.getVersion(),
      packaged: app.isPackaged,
      userData
    })

  })
}

process.on('uncaughtException', (error) => {
  logger?.error('process', 'uncaught-exception', {
    message: error.message,
    stack: error.stack
  })
})

process.on('unhandledRejection', (reason) => {
  logger?.error('process', 'unhandled-rejection', {
    message: String(reason)
  })
})

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  bootstrap()
}
