import { app, BrowserWindow, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { IPC, type AppConfig, type ConfigPatch } from '@shared/ipc'
import type {
  AiChatEvent,
  AiChatRequest,
  AiSnapshot,
  SavedConversation
} from '@shared/types/ai'
import type {
  EntriesPayload,
  ImagePickResult,
  LaunchChainResult,
  LaunchEntryView,
  LaunchPreferences,
  LaunchResult
} from '@shared/types/entries'
import type { ServerSnapshot, ServerStartState } from '@shared/types/server'
import type { GamesSnapshot } from '@shared/types/games'
import type { GameFolderEntry, GameFolderOpenResult } from '@shared/types/gameFolders'
import type { NetworkControlResult, NetworkControlState } from '@shared/types/networkControl'
import type { WorkScanResult } from '@shared/types/workScan'
import type { HardwareSnapshot } from '@shared/types/hardware'
import type { NetworkOpenTarget, NetworkSnapshot } from '@shared/types/network'
import type { SecurityOpenTarget, SecuritySnapshot } from '@shared/types/security'
import type { StorageOpenTarget, StorageSnapshot } from '@shared/types/storage'
import type { SystemOpenTarget, SystemSnapshot } from '@shared/types/system'
import { pickBackground, readBackground } from '../modules/background/service'
import { searchWeb } from '../modules/ai/webSearch'
import type {
  FileLibraryKind,
  FileOpenResult,
  FilePreviewResult,
  FilesState
} from '@shared/types/files'
import { isAbsoluteCleanPath } from '../core/paths'

export interface ConfigService {
  get: () => AppConfig
  patch: (patch: ConfigPatch) => AppConfig
}

export interface SystemService {
  get: (force?: boolean) => Promise<SystemSnapshot>
}

export interface HardwareService {
  get: (force?: boolean) => Promise<HardwareSnapshot>
}

export interface StorageService {
  get: (force?: boolean) => Promise<StorageSnapshot>
  open: (target: StorageOpenTarget) => Promise<void>
}

export interface SecurityService {
  get: (force?: boolean) => Promise<SecuritySnapshot>
  open: (target: SecurityOpenTarget) => Promise<void>
}

export interface NetworkService {
  get: (force?: boolean) => Promise<NetworkSnapshot>
  open: (target: NetworkOpenTarget) => Promise<void>
}

export interface GamesService {
  get: (force?: boolean) => Promise<GamesSnapshot>
}

export interface GameFoldersService {
  list: () => GameFolderEntry[]
  create: (raw: unknown) => GameFolderEntry
  update: (id: unknown, raw: unknown) => GameFolderEntry
  remove: (id: unknown) => void
  open: (id: unknown) => Promise<GameFolderOpenResult>
  pick: (parent: BrowserWindow | null) => Promise<string | null>
}

export interface NetworkControlService {
  get: () => Promise<NetworkControlState>
  select: (name: unknown) => Promise<NetworkControlState>
  set: (name: unknown, action: unknown) => Promise<NetworkControlResult>
}

export interface EntriesService {
  get: () => EntriesPayload
  create: (raw: unknown) => LaunchEntryView
  update: (id: unknown, raw: unknown) => LaunchEntryView
  remove: (id: unknown) => void
  patchPreferences: (raw: unknown) => LaunchPreferences
  launch: (id: unknown) => Promise<LaunchResult>
  launchChain: (raw: unknown) => Promise<LaunchChainResult>
  cancel: (id: unknown) => boolean
  pickImage: () => Promise<ImagePickResult | null>
  setBackground: (raw: unknown) => LaunchEntryView
  clearBackground: (id: unknown) => LaunchEntryView
  scanWork: (mode?: unknown, target?: unknown) => WorkScanResult
  scanHistory: () => import('@shared/types/workScan').WorkScanHistoryEntry[]
  clearScanHistory: (target?: unknown) => import('@shared/types/workScan').WorkScanHistoryEntry[]
}

export interface ServerService {
  get: (force?: boolean) => Promise<ServerSnapshot>
  start: () => ServerStartState
  startState: () => ServerStartState
  cancel: () => boolean
}

export interface FilesService {
  get: () => Promise<FilesState>
  pickDirectory: (parent: BrowserWindow | null) => Promise<string | null>
  addDirectory: (raw: unknown) => Promise<FilesState>
  removeDirectory: (raw: unknown) => Promise<FilesState>
  scan: () => Promise<FilesState>
  pickLibraryPaths: (parent: BrowserWindow | null) => Promise<string[]>
  addLibraryEntries: (kind: FileLibraryKind, paths: unknown) => Promise<FilesState>
  removeLibraryEntry: (kind: FileLibraryKind, path: unknown) => Promise<FilesState>
  openFile: (raw: unknown) => Promise<FileOpenResult>
  revealFile: (raw: unknown) => Promise<FileOpenResult>
  previewFile: (raw: unknown) => Promise<FilePreviewResult>
}

export interface AiService {
  get: (force?: boolean) => Promise<AiSnapshot>
  start: (force?: boolean) => Promise<AiSnapshot>
  stopModel: () => Promise<AiSnapshot>
  chat: (request: AiChatRequest, send: (event: AiChatEvent) => void) => Promise<void>
  cancel: (requestId: string) => boolean
  conversations: () => SavedConversation[]
  saveConversation: (raw: unknown) => SavedConversation
  deleteConversation: (id: unknown) => void
}

export interface IpcServices {
  config: ConfigService
  system: SystemService
  hardware: HardwareService
  storage: StorageService
  security: SecurityService
  network: NetworkService
  games: GamesService
  gameFolders: GameFoldersService
  networkControl: NetworkControlService
  entries: EntriesService
  files: FilesService
  server: ServerService
  ai: AiService
}

const SYSTEM_SETTINGS: Record<SystemOpenTarget, string> = {
  about: 'ms-settings:about',
  display: 'ms-settings:display',
  sound: 'ms-settings:sound',
  windowsupdate: 'ms-settings:windowsupdate',
  power: 'ms-settings:power'
}

function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url ?? ''
  if (url.startsWith('app://bundle/')) return true

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    try {
      return new URL(url).origin === new URL(devUrl).origin
    } catch {
      return false
    }
  }
  return false
}

function assertTrusted(event: IpcMainInvokeEvent): void {
  if (!isTrustedSender(event)) {
    throw new Error('Untrusted IPC sender')
  }
}

function clampNumber(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.min(Math.max(Math.round(value), min), max)
}

/** 只接受已知字段与合法范围，避免 renderer 写入任意配置。 */
function sanitizePatch(input: unknown): ConfigPatch {
  if (!input || typeof input !== 'object') return {}
  const raw = input as Record<string, unknown>
  const patch: ConfigPatch = {}

  if (raw.window && typeof raw.window === 'object') {
    const w = raw.window as Record<string, unknown>
    patch.window = {}
    const width = clampNumber(w.width, 900, 10000)
    const height = clampNumber(w.height, 600, 10000)
    const x = clampNumber(w.x, -100000, 100000)
    const y = clampNumber(w.y, -100000, 100000)
    if (width !== undefined) patch.window.width = width
    if (height !== undefined) patch.window.height = height
    if (x !== undefined) patch.window.x = x
    if (y !== undefined) patch.window.y = y
    if (typeof w.maximized === 'boolean') patch.window.maximized = w.maximized
  }

  if (raw.appearance && typeof raw.appearance === 'object') {
    const a = raw.appearance as Record<string, unknown>
    patch.appearance = {}
    if (typeof a.reduceMotion === 'boolean') patch.appearance.reduceMotion = a.reduceMotion
    if (
      a.theme === 'ice' ||
      a.theme === 'emerald' ||
      a.theme === 'violet' ||
      a.theme === 'amber'
    ) {
      patch.appearance.theme = a.theme
    }
    if ('backgroundImage' in a) {
      if (a.backgroundImage === null) {
        patch.appearance.backgroundImage = null
      } else if (typeof a.backgroundImage === 'string') {
        const imagePath = a.backgroundImage.trim()
        if (imagePath.length > 0 && imagePath.length <= 1024 && isAbsoluteCleanPath(imagePath)) {
          patch.appearance.backgroundImage = imagePath
        }
      }
    }
    const brightness = clampNumber(a.backgroundBrightness, 0, 200)
    if (brightness !== undefined) {
      patch.appearance.backgroundBrightness = brightness
    }
    if (a.splashMode === 'once' || a.splashMode === 'always') {
      patch.appearance.splashMode = a.splashMode
    }
  }

  if (raw.refresh && typeof raw.refresh === 'object') {
    const r = raw.refresh as Record<string, unknown>
    patch.refresh = {}
    for (const key of ['hardwareMs', 'networkMs', 'storageMs', 'securityMs', 'systemMs'] as const) {
      const value = clampNumber(r[key], 1000, 600000)
      if (value !== undefined) patch.refresh[key] = value
    }
    if (r.modes && typeof r.modes === 'object') {
      const modes: Record<string, 'manual' | 'auto'> = {}
      for (const page of [
        'hardware', 'network', 'storage', 'security', 'system',
        'games', 'tools', 'files', 'ai', 'server'
      ]) {
        const value = (r.modes as Record<string, unknown>)[page]
        if (value === 'manual' || value === 'auto') modes[page] = value
      }
      patch.refresh.modes = modes as ConfigPatch['refresh'] extends { modes?: infer M } ? M : never
    }
  }

  if (raw.server && typeof raw.server === 'object') {
    const s = raw.server as Record<string, unknown>
    patch.server = {}
    if (typeof s.distro === 'string') {
      const distro = s.distro.trim()
      if (distro.length > 0 && distro.length <= 80 && !/[\u0000-\u001f\u007f]/.test(distro)) {
        patch.server.distro = distro
      }
    }
  }

  if (raw.ai && typeof raw.ai === 'object') {
    const a = raw.ai as Record<string, unknown>
    patch.ai = {}
    if (typeof a.model === 'string') {
      const model = a.model.trim()
      if (model.length > 0 && model.length <= 120 && !/[\u0000-\u001f\u007f]/.test(model)) {
        patch.ai.model = model
      }
    }
    if (typeof a.ollamaPath === 'string') {
      const ollamaPath = a.ollamaPath.trim()
      if (
        ollamaPath.length > 0 &&
        ollamaPath.length <= 512 &&
        !/[\u0000-\u001f\u007f]/.test(ollamaPath)
      ) {
        patch.ai.ollamaPath = ollamaPath
      }
    }
  }

  if (raw.files && typeof raw.files === 'object') {
    const f = raw.files as Record<string, unknown>
    patch.files = {}
    const limit = clampNumber(f.recentLimit, 1, 50)
    if (limit !== undefined) patch.files.recentLimit = limit
  }

  if (raw.network && typeof raw.network === 'object') {
    const n = raw.network as Record<string, unknown>
    patch.network = {}
    for (const key of ['selectedAdapter', 'disabledAdapter'] as const) {
      if (n[key] === null) {
        patch.network[key] = null
      } else if (typeof n[key] === 'string') {
        const value = n[key].trim()
        if (value.length > 0 && value.length <= 120 && !/[\u0000-\u001f\u007f]/.test(value)) {
          patch.network[key] = value
        }
      }
    }
    if (n.disabledAt === null) patch.network.disabledAt = null
    else if (typeof n.disabledAt === 'string' && n.disabledAt.length <= 64) {
      patch.network.disabledAt = n.disabledAt
    }
  }

  return patch
}

/** 工具图标按「条目 + 更新时间 + 路径」缓存，避免频繁调用系统图标接口。 */
const iconCache = new Map<string, string | null>()

const CHAT_ROLES = new Set(['user', 'assistant', 'system'])

function sanitizeChatRequest(raw: unknown): AiChatRequest {
  if (!raw || typeof raw !== 'object') throw new Error('聊天请求无效')
  const input = raw as Record<string, unknown>

  if (
    typeof input.requestId !== 'string' ||
    !/^[0-9a-f-]{8,64}$/i.test(input.requestId)
  ) {
    throw new Error('无效的请求 ID')
  }

  const model = typeof input.model === 'string' ? input.model.trim() : ''
  if (!model || model.length > 120) throw new Error('无效的模型名称')

  if (!Array.isArray(input.messages) || input.messages.length === 0) {
    throw new Error('消息不能为空')
  }
  if (input.messages.length > 50) throw new Error('消息条数过多')

  let total = 0
  const messages = input.messages.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('消息格式无效')
    const message = item as Record<string, unknown>
    if (typeof message.role !== 'string' || !CHAT_ROLES.has(message.role)) {
      throw new Error('无效的消息角色')
    }
    if (typeof message.content !== 'string' || message.content.length > 32000) {
      throw new Error('单条消息过长')
    }
    total += message.content.length
    return {
      role: message.role as 'user' | 'assistant' | 'system',
      content: message.content
    }
  })

  if (total > 240000) throw new Error('对话内容过长')

  return { requestId: input.requestId, model, messages }
}

export function registerIpc(services: IpcServices): void {
  const {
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
  } = services

  ipcMain.handle(IPC.appGetInfo, (event) => {
    assertTrusted(event)
    return {
      name: app.getName(),
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      isPackaged: app.isPackaged
    }
  })

  ipcMain.handle(IPC.appWindowMinimize, (event) => {
    assertTrusted(event)
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })

  ipcMain.handle(IPC.appWindowMaximize, (event) => {
    assertTrusted(event)
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    if (win.isMaximized()) {
      win.unmaximize()
    } else {
      win.maximize()
    }
  })

  ipcMain.handle(IPC.appWindowClose, (event) => {
    assertTrusted(event)
    BrowserWindow.fromWebContents(event.sender)?.close()
  })

  ipcMain.handle(IPC.configGet, (event) => {
    assertTrusted(event)
    return configService.get()
  })

  ipcMain.handle(IPC.configPatch, (event, patch: unknown) => {
    assertTrusted(event)
    return configService.patch(sanitizePatch(patch))
  })

  ipcMain.handle(IPC.backgroundGet, (event) => {
    assertTrusted(event)
    return readBackground(configService.get().appearance.backgroundImage)
  })

  ipcMain.handle(IPC.backgroundPick, (event) => {
    assertTrusted(event)
    return pickBackground(BrowserWindow.fromWebContents(event.sender))
  })

  ipcMain.handle(IPC.systemGet, (event) => {
    assertTrusted(event)
    return systemService.get(false)
  })

  ipcMain.handle(IPC.systemRefresh, (event) => {
    assertTrusted(event)
    return systemService.get(true)
  })

  ipcMain.handle(IPC.systemOpen, async (event, target: unknown) => {
    assertTrusted(event)
    if (typeof target !== 'string' || !(target in SYSTEM_SETTINGS)) {
      throw new Error('Invalid system settings target')
    }
    await shell.openExternal(SYSTEM_SETTINGS[target as SystemOpenTarget])
  })

  ipcMain.handle(IPC.hardwareGet, (event) => {
    assertTrusted(event)
    return hardwareService.get(false)
  })

  ipcMain.handle(IPC.hardwareRefresh, (event) => {
    assertTrusted(event)
    return hardwareService.get(true)
  })

  ipcMain.handle(IPC.storageGet, (event) => {
    assertTrusted(event)
    return storageService.get(false)
  })

  ipcMain.handle(IPC.storageRefresh, (event) => {
    assertTrusted(event)
    return storageService.get(true)
  })

  ipcMain.handle(IPC.storageOpen, async (event, target: unknown) => {
    assertTrusted(event)
    if (
      target !== 'diskmgmt' &&
      target !== 'cleanmgr' &&
      target !== 'storagesense' &&
      target !== 'tencent'
    ) {
      throw new Error('Invalid storage target')
    }
    await storageService.open(target)
  })

  ipcMain.handle(IPC.securityGet, (event) => {
    assertTrusted(event)
    return securityService.get(false)
  })

  ipcMain.handle(IPC.securityRefresh, (event) => {
    assertTrusted(event)
    return securityService.get(true)
  })

  ipcMain.handle(IPC.securityOpen, async (event, target: unknown) => {
    assertTrusted(event)
    if (target !== 'windowssecurity' && target !== 'firewall' && target !== 'tencent') {
      throw new Error('Invalid security target')
    }
    await securityService.open(target)
  })

  ipcMain.handle(IPC.networkGet, (event) => {
    assertTrusted(event)
    return networkService.get(false)
  })

  ipcMain.handle(IPC.networkRefresh, (event) => {
    assertTrusted(event)
    return networkService.get(true)
  })

  ipcMain.handle(IPC.networkOpen, async (event, target: unknown) => {
    assertTrusted(event)
    if (target !== 'network' && target !== 'adapters' && target !== 'vpn' && target !== 'proxy') {
      throw new Error('Invalid network target')
    }
    await networkService.open(target)
  })

  ipcMain.handle(IPC.gamesGet, (event) => {
    assertTrusted(event)
    return gamesService.get(false)
  })

  ipcMain.handle(IPC.gamesRefresh, (event) => {
    assertTrusted(event)
    return gamesService.get(true)
  })

  ipcMain.handle(IPC.gameFoldersList, (event) => {
    assertTrusted(event)
    return gameFoldersService.list()
  })

  ipcMain.handle(IPC.gameFoldersCreate, (event, raw: unknown) => {
    assertTrusted(event)
    return gameFoldersService.create(raw)
  })

  ipcMain.handle(IPC.gameFoldersUpdate, (event, id: unknown, raw: unknown) => {
    assertTrusted(event)
    return gameFoldersService.update(id, raw)
  })

  ipcMain.handle(IPC.gameFoldersRemove, (event, id: unknown) => {
    assertTrusted(event)
    return gameFoldersService.remove(id)
  })

  ipcMain.handle(IPC.gameFoldersOpen, (event, id: unknown) => {
    assertTrusted(event)
    return gameFoldersService.open(id)
  })

  ipcMain.handle(IPC.gameFoldersPick, (event) => {
    assertTrusted(event)
    return gameFoldersService.pick(BrowserWindow.fromWebContents(event.sender))
  })

  ipcMain.handle(IPC.networkControlGet, (event) => {
    assertTrusted(event)
    return networkControlService.get()
  })

  ipcMain.handle(IPC.networkControlSelect, (event, name: unknown) => {
    assertTrusted(event)
    return networkControlService.select(name)
  })

  ipcMain.handle(IPC.networkControlSet, (event, name: unknown, action: unknown) => {
    assertTrusted(event)
    return networkControlService.set(name, action)
  })

  ipcMain.handle(IPC.entriesGet, (event) => {
    assertTrusted(event)
    return entriesService.get()
  })

  ipcMain.handle(IPC.entriesCreate, (event, raw: unknown) => {
    assertTrusted(event)
    return entriesService.create(raw)
  })

  ipcMain.handle(IPC.entriesUpdate, (event, id: unknown, raw: unknown) => {
    assertTrusted(event)
    return entriesService.update(id, raw)
  })

  ipcMain.handle(IPC.entriesRemove, (event, id: unknown) => {
    assertTrusted(event)
    entriesService.remove(id)
  })

  ipcMain.handle(IPC.entriesPreferencesPatch, (event, raw: unknown) => {
    assertTrusted(event)
    return entriesService.patchPreferences(raw)
  })

  ipcMain.handle(IPC.entriesLaunch, (event, id: unknown) => {
    assertTrusted(event)
    return entriesService.launch(id)
  })

  ipcMain.handle(IPC.entriesChain, (event, raw: unknown) => {
    assertTrusted(event)
    return entriesService.launchChain(raw)
  })

  ipcMain.handle(IPC.entriesCancel, (event, id: unknown) => {
    assertTrusted(event)
    return entriesService.cancel(id)
  })

  ipcMain.handle(IPC.entriesPickImage, (event) => {
    assertTrusted(event)
    return entriesService.pickImage()
  })

  ipcMain.handle(IPC.entriesSetBackground, (event, raw: unknown) => {
    assertTrusted(event)
    return entriesService.setBackground(raw)
  })

  ipcMain.handle(IPC.entriesClearBackground, (event, id: unknown) => {
    assertTrusted(event)
    return entriesService.clearBackground(id)
  })

  ipcMain.handle(IPC.filesGet, (event) => {
    assertTrusted(event)
    return filesService.get()
  })

  ipcMain.handle(IPC.filesPickDirectory, (event) => {
    assertTrusted(event)
    return filesService.pickDirectory(BrowserWindow.fromWebContents(event.sender))
  })

  ipcMain.handle(IPC.filesAddDirectory, (event, raw: unknown) => {
    assertTrusted(event)
    return filesService.addDirectory(raw)
  })

  ipcMain.handle(IPC.filesRemoveDirectory, (event, raw: unknown) => {
    assertTrusted(event)
    return filesService.removeDirectory(raw)
  })

  ipcMain.handle(IPC.filesScan, (event) => {
    assertTrusted(event)
    return filesService.scan()
  })

  ipcMain.handle(IPC.filesPreview, (event, raw: unknown) => {
    assertTrusted(event)
    return filesService.previewFile(raw)
  })

  ipcMain.handle(IPC.filesOpen, (event, raw: unknown) => {
    assertTrusted(event)
    return filesService.openFile(raw)
  })

  ipcMain.handle(IPC.filesReveal, (event, raw: unknown) => {
    assertTrusted(event)
    return filesService.revealFile(raw)
  })

  ipcMain.handle(IPC.filesPickLibraryPaths, (event) => {
    assertTrusted(event)
    return filesService.pickLibraryPaths(BrowserWindow.fromWebContents(event.sender))
  })

  ipcMain.handle(IPC.filesAddLibraryEntries, (event, kind: unknown, paths: unknown) => {
    assertTrusted(event)
    if (kind !== 'music' && kind !== 'bookshelf') throw new Error('无效的列表类型')
    return filesService.addLibraryEntries(kind, paths)
  })

  ipcMain.handle(IPC.filesRemoveLibraryEntry, (event, kind: unknown, path: unknown) => {
    assertTrusted(event)
    if (kind !== 'music' && kind !== 'bookshelf') throw new Error('无效的列表类型')
    return filesService.removeLibraryEntry(kind, path)
  })

  ipcMain.handle(IPC.entriesScanWork, (event, mode: unknown, target: unknown) => {
    assertTrusted(event)
    return entriesService.scanWork(mode, target)
  })
  ipcMain.handle(IPC.entriesScanHistory, (event) => {
    assertTrusted(event)
    return entriesService.scanHistory()
  })
  ipcMain.handle(IPC.entriesClearScanHistory, (event, target: unknown) => {
    assertTrusted(event)
    return entriesService.clearScanHistory(target)
  })

  ipcMain.handle(IPC.entriesIcon, async (event, id: unknown) => {
    assertTrusted(event)
    if (typeof id !== 'string' || id.length === 0 || id.length > 120) return null

    const entry = entriesService.get().entries.find((item) => item.id === id)
    if (!entry || entry.availability !== 'ok') return null

    const cacheKey = `${entry.id}:${entry.updatedAt}:${entry.target}`
    const cached = iconCache.get(cacheKey)
    if (cached !== undefined) return cached

    try {
      const image = await app.getFileIcon(entry.target, { size: 'large' })
      const url = image.isEmpty() ? null : image.toDataURL()
      if (iconCache.size > 128) iconCache.clear()
      iconCache.set(cacheKey, url)
      return url
    } catch {
      iconCache.set(cacheKey, null)
      return null
    }
  })

  ipcMain.handle(IPC.serverGet, (event) => {
    assertTrusted(event)
    return serverService.get(false)
  })

  ipcMain.handle(IPC.serverRefresh, (event) => {
    assertTrusted(event)
    return serverService.get(true)
  })

  ipcMain.handle(IPC.serverStart, (event) => {
    assertTrusted(event)
    return serverService.start()
  })

  ipcMain.handle(IPC.serverStartState, (event) => {
    assertTrusted(event)
    return serverService.startState()
  })

  ipcMain.handle(IPC.serverCancel, (event) => {
    assertTrusted(event)
    return serverService.cancel()
  })

  ipcMain.handle(IPC.aiGet, (event) => {
    assertTrusted(event)
    return aiService.get(false)
  })

  ipcMain.handle(IPC.aiRefresh, (event) => {
    assertTrusted(event)
    return aiService.get(true)
  })

  ipcMain.handle(IPC.aiStart, (event, force: unknown) => {
    assertTrusted(event)
    return aiService.start(force === true)
  })

  ipcMain.handle(IPC.aiStopModel, (event) => {
    assertTrusted(event)
    return aiService.stopModel()
  })

  ipcMain.handle(IPC.aiChatStart, (event, raw: unknown) => {
    assertTrusted(event)
    const request = sanitizeChatRequest(raw)
    const sender = event.sender
    void aiService.chat(request, (payload) => {
      if (!sender.isDestroyed()) {
        sender.send(IPC.aiChatEvent, payload)
      }
    })
  })

  ipcMain.handle(IPC.aiChatStop, (event, requestId: unknown) => {
    assertTrusted(event)
    if (
      typeof requestId !== 'string' ||
      !/^[0-9a-f-]{8,64}$/i.test(requestId)
    ) {
      throw new Error('无效的请求 ID')
    }
    return aiService.cancel(requestId)
  })

  ipcMain.handle(IPC.aiConversations, (event) => {
    assertTrusted(event)
    return aiService.conversations()
  })

  ipcMain.handle(IPC.aiSaveConversation, (event, raw: unknown) => {
    assertTrusted(event)
    return aiService.saveConversation(raw)
  })

  ipcMain.handle(IPC.aiDeleteConversation, (event, id: unknown) => {
    assertTrusted(event)
    aiService.deleteConversation(id)
  })

  ipcMain.handle(IPC.aiWebSearch, (event, query: unknown) => {
    assertTrusted(event)
    return searchWeb(query)
  })

  ipcMain.handle(IPC.aiOpenUrl, async (event, raw: unknown) => {
    assertTrusted(event)
    if (typeof raw !== 'string' || !/^https?:\/\//i.test(raw)) {
      throw new Error('只允许打开 http/https 链接')
    }
    await shell.openExternal(raw)
  })
}
