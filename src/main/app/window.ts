import { app, BrowserWindow, screen } from 'electron'
import path from 'node:path'
import type { AppConfig, WindowState } from '@shared/ipc'

const DEV_URL = process.env['ELECTRON_RENDERER_URL']
const APP_URL = 'app://bundle/index.html'
const START_VIEW_ARG = process.argv.find((arg) => arg.startsWith('--start-view='))
const START_VIEW = START_VIEW_ARG?.slice('--start-view='.length).trim() ?? ''

function withStartView(url: string): string {
  if (!/^[a-z]+$/.test(START_VIEW)) return url
  return `${url}#${START_VIEW}`
}

interface Bounds {
  width: number
  height: number
  x?: number
  y?: number
}

function clampWindowState(state: WindowState): Bounds {
  const area = screen.getPrimaryDisplay().workArea
  const width = Math.min(Math.max(Math.round(state.width), 900), area.width)
  const height = Math.min(Math.max(Math.round(state.height), 600), area.height)

  const x =
    state.x === undefined
      ? undefined
      : Math.min(Math.max(Math.round(state.x), area.x), area.x + area.width - width)
  const y =
    state.y === undefined
      ? undefined
      : Math.min(Math.max(Math.round(state.y), area.y), area.y + area.height - height)

  return { width, height, x, y }
}

function isAllowedNavigation(url: string): boolean {
  if (DEV_URL) {
    try {
      return new URL(url).origin === new URL(DEV_URL).origin
    } catch {
      return false
    }
  }
  return url.startsWith('app://bundle/')
}

export function createMainWindow(
  config: AppConfig,
  onStateChange: (state: WindowState) => void
): BrowserWindow {
  const bounds = clampWindowState(config.window)

  const win = new BrowserWindow({
    ...bounds,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#121417',
    titleBarStyle: process.platform === 'win32' ? 'hidden' : 'default',
    titleBarOverlay:
      process.platform === 'win32'
        ? { color: '#121417', symbolColor: '#e8eaed', height: 40 }
        : undefined,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      webSecurity: true,
      devTools: !app.isPackaged,
      spellcheck: false
    }
  })

  win.once('ready-to-show', () => {
    if (config.window.maximized) {
      win.maximize()
    }
    win.show()
  })

  win.on('close', () => {
    onStateChange({
      ...win.getNormalBounds(),
      maximized: win.isMaximized()
    })
  })

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url)) {
      event.preventDefault()
    }
  })
  win.webContents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })

  void win.loadURL(withStartView(DEV_URL ?? APP_URL))
  return win
}
