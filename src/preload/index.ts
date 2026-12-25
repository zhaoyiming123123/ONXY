import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { NenuxApi } from '../shared/api'
import type { AiChatEvent } from '../shared/types/ai'
import { IPC } from '../shared/ipc'

const api: NenuxApi = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC.appGetInfo),
    windowMinimize: () => ipcRenderer.invoke(IPC.appWindowMinimize),
    windowMaximize: () => ipcRenderer.invoke(IPC.appWindowMaximize),
    windowClose: () => ipcRenderer.invoke(IPC.appWindowClose)
  },
  config: {
    get: () => ipcRenderer.invoke(IPC.configGet),
    patch: (patch) => ipcRenderer.invoke(IPC.configPatch, patch)
  },
  background: {
    get: () => ipcRenderer.invoke(IPC.backgroundGet),
    pick: () => ipcRenderer.invoke(IPC.backgroundPick)
  },
  files: {
    get: () => ipcRenderer.invoke(IPC.filesGet),
    pickDirectory: () => ipcRenderer.invoke(IPC.filesPickDirectory),
    addDirectory: (directoryPath) => ipcRenderer.invoke(IPC.filesAddDirectory, directoryPath),
    removeDirectory: (directoryPath) =>
      ipcRenderer.invoke(IPC.filesRemoveDirectory, directoryPath),
    scan: () => ipcRenderer.invoke(IPC.filesScan),
    preview: (filePath) => ipcRenderer.invoke(IPC.filesPreview, filePath),
    open: (filePath) => ipcRenderer.invoke(IPC.filesOpen, filePath),
    reveal: (filePath) => ipcRenderer.invoke(IPC.filesReveal, filePath),
    pickLibraryPaths: () => ipcRenderer.invoke(IPC.filesPickLibraryPaths),
    addLibraryEntries: (kind, paths) =>
      ipcRenderer.invoke(IPC.filesAddLibraryEntries, kind, paths),
    removeLibraryEntry: (kind, filePath) =>
      ipcRenderer.invoke(IPC.filesRemoveLibraryEntry, kind, filePath)
  },
  system: {
    get: () => ipcRenderer.invoke(IPC.systemGet),
    refresh: () => ipcRenderer.invoke(IPC.systemRefresh),
    open: (target) => ipcRenderer.invoke(IPC.systemOpen, target)
  },
  hardware: {
    get: () => ipcRenderer.invoke(IPC.hardwareGet),
    refresh: () => ipcRenderer.invoke(IPC.hardwareRefresh)
  },
  storage: {
    get: () => ipcRenderer.invoke(IPC.storageGet),
    refresh: () => ipcRenderer.invoke(IPC.storageRefresh),
    open: (target) => ipcRenderer.invoke(IPC.storageOpen, target)
  },
  security: {
    get: () => ipcRenderer.invoke(IPC.securityGet),
    refresh: () => ipcRenderer.invoke(IPC.securityRefresh),
    open: (target) => ipcRenderer.invoke(IPC.securityOpen, target)
  },
  network: {
    get: () => ipcRenderer.invoke(IPC.networkGet),
    refresh: () => ipcRenderer.invoke(IPC.networkRefresh),
    open: (target) => ipcRenderer.invoke(IPC.networkOpen, target)
  },
  games: {
    get: () => ipcRenderer.invoke(IPC.gamesGet),
    refresh: () => ipcRenderer.invoke(IPC.gamesRefresh)
  },
  gameFolders: {
    list: () => ipcRenderer.invoke(IPC.gameFoldersList),
    create: (input) => ipcRenderer.invoke(IPC.gameFoldersCreate, input),
    update: (id, input) => ipcRenderer.invoke(IPC.gameFoldersUpdate, id, input),
    remove: (id) => ipcRenderer.invoke(IPC.gameFoldersRemove, id),
    open: (id) => ipcRenderer.invoke(IPC.gameFoldersOpen, id),
    pick: () => ipcRenderer.invoke(IPC.gameFoldersPick)
  },
  networkControl: {
    get: () => ipcRenderer.invoke(IPC.networkControlGet),
    select: (name) => ipcRenderer.invoke(IPC.networkControlSelect, name),
    set: (name, action) => ipcRenderer.invoke(IPC.networkControlSet, name, action)
  },
  entries: {
    get: () => ipcRenderer.invoke(IPC.entriesGet),
    create: (input) => ipcRenderer.invoke(IPC.entriesCreate, input),
    update: (id, patch) => ipcRenderer.invoke(IPC.entriesUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(IPC.entriesRemove, id),
    patchPreferences: (patch) => ipcRenderer.invoke(IPC.entriesPreferencesPatch, patch),
    launch: (id) => ipcRenderer.invoke(IPC.entriesLaunch, id),
    chain: (request) => ipcRenderer.invoke(IPC.entriesChain, request),
    cancel: (id) => ipcRenderer.invoke(IPC.entriesCancel, id),
    pickImage: () => ipcRenderer.invoke(IPC.entriesPickImage),
    setBackground: (request) => ipcRenderer.invoke(IPC.entriesSetBackground, request),
    clearBackground: (id) => ipcRenderer.invoke(IPC.entriesClearBackground, id),
    icon: (id) => ipcRenderer.invoke(IPC.entriesIcon, id),
    scanWork: (mode, target) => ipcRenderer.invoke(IPC.entriesScanWork, mode, target),
    scanHistory: () => ipcRenderer.invoke(IPC.entriesScanHistory),
    clearScanHistory: (target) => ipcRenderer.invoke(IPC.entriesClearScanHistory, target)
  },
  server: {
    get: (force) => ipcRenderer.invoke(IPC.serverGet, force),
    refresh: () => ipcRenderer.invoke(IPC.serverRefresh),
    start: () => ipcRenderer.invoke(IPC.serverStart),
    startState: () => ipcRenderer.invoke(IPC.serverStartState),
    cancel: () => ipcRenderer.invoke(IPC.serverCancel)
  },
  ai: {
    get: (force) => ipcRenderer.invoke(IPC.aiGet, force),
    refresh: () => ipcRenderer.invoke(IPC.aiRefresh),
    start: (force) => ipcRenderer.invoke(IPC.aiStart, force),
    stopModel: () => ipcRenderer.invoke(IPC.aiStopModel),
    chat: (request) => ipcRenderer.invoke(IPC.aiChatStart, request),
    stopChat: (requestId) => ipcRenderer.invoke(IPC.aiChatStop, requestId),
    onChatEvent: (listener) => {
      const handler = (_event: IpcRendererEvent, payload: AiChatEvent): void => {
        listener(payload)
      }
      ipcRenderer.on(IPC.aiChatEvent, handler)
      return () => {
        ipcRenderer.removeListener(IPC.aiChatEvent, handler)
      }
    },
    conversations: () => ipcRenderer.invoke(IPC.aiConversations),
    saveConversation: (conversation) =>
      ipcRenderer.invoke(IPC.aiSaveConversation, conversation),
    deleteConversation: (id) => ipcRenderer.invoke(IPC.aiDeleteConversation, id),
    webSearch: (query) => ipcRenderer.invoke(IPC.aiWebSearch, query),
    openUrl: (url) => ipcRenderer.invoke(IPC.aiOpenUrl, url)
  }
}

contextBridge.exposeInMainWorld('nenux', api)
