export const IPC = {
  appGetInfo: 'app:get-info',
  appWindowMinimize: 'app:window-minimize',
  appWindowMaximize: 'app:window-maximize',
  appWindowClose: 'app:window-close',
  configGet: 'config:get',
  configPatch: 'config:patch',
  backgroundGet: 'background:get',
  backgroundPick: 'background:pick',
  systemGet: 'system:get',
  systemRefresh: 'system:refresh',
  systemOpen: 'system:open',
  hardwareGet: 'hardware:get',
  hardwareRefresh: 'hardware:refresh',
  storageGet: 'storage:get',
  storageRefresh: 'storage:refresh',
  storageOpen: 'storage:open',
  securityGet: 'security:get',
  securityRefresh: 'security:refresh',
  securityOpen: 'security:open',
  networkGet: 'network:get',
  networkRefresh: 'network:refresh',
  networkOpen: 'network:open',
  gamesGet: 'games:get',
  gamesRefresh: 'games:refresh',
  gameFoldersList: 'game-folders:list',
  gameFoldersCreate: 'game-folders:create',
  gameFoldersUpdate: 'game-folders:update',
  gameFoldersRemove: 'game-folders:remove',
  gameFoldersOpen: 'game-folders:open',
  gameFoldersPick: 'game-folders:pick',
  networkControlGet: 'network-control:get',
  networkControlSelect: 'network-control:select',
  networkControlSet: 'network-control:set',
  entriesGet: 'entries:get',
  entriesCreate: 'entries:create',
  entriesUpdate: 'entries:update',
  entriesRemove: 'entries:remove',
  entriesPreferencesPatch: 'entries:preferences-patch',
  entriesLaunch: 'entries:launch',
  entriesChain: 'entries:chain',
  entriesCancel: 'entries:cancel',
  entriesPickImage: 'entries:pick-image',
  entriesSetBackground: 'entries:set-background',
  entriesClearBackground: 'entries:clear-background',
  entriesIcon: 'entries:icon',
  entriesScanWork: 'entries:scan-work',
  entriesScanHistory: 'entries:scan-history',
  entriesClearScanHistory: 'entries:clear-scan-history',
  filesGet: 'files:get',
  filesPickDirectory: 'files:pick-directory',
  filesAddDirectory: 'files:add-directory',
  filesRemoveDirectory: 'files:remove-directory',
  filesScan: 'files:scan',
  filesPreview: 'files:preview',
  filesOpen: 'files:open',
  filesReveal: 'files:reveal',
  filesPickLibraryPaths: 'files:pick-library-paths',
  filesAddLibraryEntries: 'files:add-library-entries',
  filesRemoveLibraryEntry: 'files:remove-library-entry',
  serverGet: 'server:get',
  serverRefresh: 'server:refresh',
  serverStart: 'server:start',
  serverStartState: 'server:start-state',
  serverCancel: 'server:cancel',
  aiGet: 'ai:get',
  aiRefresh: 'ai:refresh',
  aiStart: 'ai:start',
  aiStopModel: 'ai:stop-model',
  aiChatStart: 'ai:chat-start',
  aiChatStop: 'ai:chat-stop',
  aiChatEvent: 'ai:chat-event',
  aiConversations: 'ai:conversations',
  aiSaveConversation: 'ai:save-conversation',
  aiDeleteConversation: 'ai:delete-conversation',
  aiWebSearch: 'ai:web-search',
  aiOpenUrl: 'ai:open-url'
} as const

export type IpcChannel = (typeof IPC)[keyof typeof IPC]

export interface AppInfo {
  name: string
  version: string
  electron: string
  chrome: string
  node: string
  platform: string
  arch: string
  isPackaged: boolean
}

export interface WindowState {
  width: number
  height: number
  x?: number
  y?: number
  maximized: boolean
}

export type RefreshMode = 'manual' | 'auto'
export type RefreshPageId =
  | 'hardware'
  | 'network'
  | 'storage'
  | 'security'
  | 'system'
  | 'games'
  | 'tools'
  | 'files'
  | 'ai'
  | 'server'

export interface RefreshConfig {
  hardwareMs: number
  networkMs: number
  storageMs: number
  securityMs: number
  systemMs: number
  modes: Record<RefreshPageId, RefreshMode>
}

export const REFRESH_PAGES: Array<{ id: RefreshPageId; label: string }> = [
  { id: 'hardware', label: '硬件' },
  { id: 'network', label: '网络' },
  { id: 'storage', label: '存储' },
  { id: 'security', label: '安全' },
  { id: 'system', label: '系统' },
  { id: 'games', label: '游戏' },
  { id: 'tools', label: '工具' },
  { id: 'files', label: '文件' },
  { id: 'ai', label: 'AI' },
  { id: 'server', label: '服务器' }
]

export type ThemeId = 'ice' | 'emerald' | 'violet' | 'amber'

export interface AppearanceConfig {
  reduceMotion: boolean
  theme: ThemeId
  /** 全局背景图片的绝对路径；null 表示使用默认背景。 */
  backgroundImage: string | null
  /** 壁纸亮度 0–200（100 = 原图，200 = 两倍），仅作用于图片层；默认 100。 */
  backgroundBrightness: number
  /** 开屏动画播放方式：once 仅首次，always 每次启动。 */
  splashMode: 'once' | 'always'
}

export interface ServerConfig {
  distro: string
}

export interface AiConfig {
  model: string
  ollamaPath: string
}

export interface FilesConfig {
  /** 最近文件显示数量，1–50；默认 8。 */
  recentLimit: number
}

export interface NetworkConfig {
  /** 游戏页网络控制当前选择的适配器。 */
  selectedAdapter: string | null
  /** 由 NENUX 禁用、尚未恢复的适配器；用于重启后的恢复提示。 */
  disabledAdapter: string | null
  disabledAt: string | null
}

export interface AppConfig {
  schemaVersion: 1
  window: WindowState
  appearance: AppearanceConfig
  refresh: RefreshConfig
  server: ServerConfig
  ai: AiConfig
  files: FilesConfig
  network: NetworkConfig
}

export type ConfigPatch = {
  window?: Partial<WindowState>
  appearance?: Partial<AppearanceConfig>
  refresh?: Partial<RefreshConfig>
  server?: Partial<ServerConfig>
  ai?: Partial<AiConfig>
  files?: Partial<FilesConfig>
  network?: Partial<NetworkConfig>
}

export const DEFAULT_CONFIG: AppConfig = {
  schemaVersion: 1,
  window: {
    width: 1200,
    height: 800,
    maximized: false
  },
  appearance: {
    reduceMotion: false,
    theme: 'ice',
    backgroundImage: null,
    backgroundBrightness: 100,
    splashMode: 'once'
  },
  refresh: {
    hardwareMs: 5000,
    networkMs: 10000,
    storageMs: 60000,
    securityMs: 60000,
    systemMs: 60000,
    modes: {
      hardware: 'manual',
      network: 'manual',
      storage: 'manual',
      security: 'manual',
      system: 'manual',
      games: 'manual',
      tools: 'manual',
      files: 'manual',
      ai: 'manual',
      server: 'manual'
    }
  },
  server: {
    distro: 'Ubuntu'
  },
  ai: {
    model: 'qwen2.5:0.5b',
    ollamaPath: ''
  },
  files: {
    recentLimit: 8
  },
  network: {
    selectedAdapter: null,
    disabledAdapter: null,
    disabledAt: null
  }
}
