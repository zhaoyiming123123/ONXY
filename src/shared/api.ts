import type { AppConfig, AppInfo, ConfigPatch } from './ipc'
import type {
  BackgroundCropRequest,
  EntriesPayload,
  ImagePickResult,
  LaunchChainRequest,
  LaunchChainResult,
  LaunchEntryInput,
  LaunchEntryView,
  LaunchPreferences,
  LaunchResult
} from './types/entries'
import type {
  AiChatEvent,
  AiChatRequest,
  AiSnapshot,
  SavedConversation
} from './types/ai'
import type { BackgroundState } from './types/background'
import type {
  FileLibraryKind,
  FileOpenResult,
  FilePreviewResult,
  FilesState
} from './types/files'
import type { ServerSnapshot, ServerStartState } from './types/server'
import type { GamesSnapshot } from './types/games'
import type { WorkScanResult } from './types/workScan'
import type { WebSearchResult } from './types/ai'
import type {
  GameFolderEntry,
  GameFolderInput,
  GameFolderOpenResult
} from './types/gameFolders'
import type {
  NetworkAdapterAction,
  NetworkControlResult,
  NetworkControlState
} from './types/networkControl'
import type { HardwareSnapshot } from './types/hardware'
import type { NetworkOpenTarget, NetworkSnapshot } from './types/network'
import type { SecurityOpenTarget, SecuritySnapshot } from './types/security'
import type { StorageOpenTarget, StorageSnapshot } from './types/storage'
import type { SystemOpenTarget, SystemSnapshot } from './types/system'

export interface NenuxApi {
  app: {
    getInfo: () => Promise<AppInfo>
    windowMinimize: () => Promise<void>
    windowMaximize: () => Promise<void>
    windowClose: () => Promise<void>
  }
  config: {
    get: () => Promise<AppConfig>
    patch: (patch: ConfigPatch) => Promise<AppConfig>
  }
  background: {
    get: () => Promise<BackgroundState>
    pick: () => Promise<string | null>
  }
  files: {
    get: () => Promise<FilesState>
    pickDirectory: () => Promise<string | null>
    addDirectory: (path: string) => Promise<FilesState>
    removeDirectory: (path: string) => Promise<FilesState>
    scan: () => Promise<FilesState>
    preview: (path: string) => Promise<FilePreviewResult>
    open: (path: string) => Promise<FileOpenResult>
    reveal: (path: string) => Promise<FileOpenResult>
    pickLibraryPaths: () => Promise<string[]>
    addLibraryEntries: (kind: FileLibraryKind, paths: string[]) => Promise<FilesState>
    removeLibraryEntry: (kind: FileLibraryKind, path: string) => Promise<FilesState>
  }
  system: {
    get: () => Promise<SystemSnapshot>
    refresh: () => Promise<SystemSnapshot>
    open: (target: SystemOpenTarget) => Promise<void>
  }
  hardware: {
    get: () => Promise<HardwareSnapshot>
    refresh: () => Promise<HardwareSnapshot>
  }
  storage: {
    get: () => Promise<StorageSnapshot>
    refresh: () => Promise<StorageSnapshot>
    open: (target: StorageOpenTarget) => Promise<void>
  }
  security: {
    get: () => Promise<SecuritySnapshot>
    refresh: () => Promise<SecuritySnapshot>
    open: (target: SecurityOpenTarget) => Promise<void>
  }
  network: {
    get: () => Promise<NetworkSnapshot>
    refresh: () => Promise<NetworkSnapshot>
    open: (target: NetworkOpenTarget) => Promise<void>
  }
  games: {
    get: () => Promise<GamesSnapshot>
    refresh: () => Promise<GamesSnapshot>
  }
  gameFolders: {
    list: () => Promise<GameFolderEntry[]>
    create: (input: GameFolderInput) => Promise<GameFolderEntry>
    update: (id: string, input: GameFolderInput) => Promise<GameFolderEntry>
    remove: (id: string) => Promise<void>
    open: (id: string) => Promise<GameFolderOpenResult>
    pick: () => Promise<string | null>
  }
  networkControl: {
    get: () => Promise<NetworkControlState>
    select: (name: string) => Promise<NetworkControlState>
    set: (name: string, action: NetworkAdapterAction) => Promise<NetworkControlResult>
  }
  entries: {
    get: () => Promise<EntriesPayload>
    create: (input: LaunchEntryInput) => Promise<LaunchEntryView>
    update: (id: string, patch: Partial<LaunchEntryInput>) => Promise<LaunchEntryView>
    remove: (id: string) => Promise<void>
    patchPreferences: (patch: Partial<LaunchPreferences>) => Promise<LaunchPreferences>
    launch: (id: string) => Promise<LaunchResult>
    chain: (request: LaunchChainRequest) => Promise<LaunchChainResult>
    cancel: (id: string) => Promise<boolean>
    pickImage: () => Promise<ImagePickResult | null>
    setBackground: (request: BackgroundCropRequest) => Promise<LaunchEntryView>
    clearBackground: (id: string) => Promise<LaunchEntryView>
    /** 读取工具自身的系统图标（data URL）；不可用时返回 null。 */
    icon: (id: string) => Promise<string | null>
    scanWork: (mode?: 'new' | 'all' | 'dir', target?: string) => Promise<WorkScanResult>
    scanHistory: () => Promise<import('./types/workScan').WorkScanHistoryEntry[]>
    clearScanHistory: (target?: string) => Promise<import('./types/workScan').WorkScanHistoryEntry[]>
  }
  server: {
    get: (force?: boolean) => Promise<ServerSnapshot>
    refresh: () => Promise<ServerSnapshot>
    start: () => Promise<ServerStartState>
    startState: () => Promise<ServerStartState>
    cancel: () => Promise<boolean>
  }
  ai: {
    get: (force?: boolean) => Promise<AiSnapshot>
    refresh: () => Promise<AiSnapshot>
    start: (force?: boolean) => Promise<AiSnapshot>
    stopModel: () => Promise<AiSnapshot>
    chat: (request: AiChatRequest) => Promise<void>
    stopChat: (requestId: string) => Promise<boolean>
    onChatEvent: (listener: (event: AiChatEvent) => void) => () => void
    conversations: () => Promise<SavedConversation[]>
    saveConversation: (conversation: SavedConversation) => Promise<SavedConversation>
    deleteConversation: (id: string) => Promise<void>
    webSearch: (query: string) => Promise<WebSearchResult>
    openUrl: (url: string) => Promise<void>
  }
}
