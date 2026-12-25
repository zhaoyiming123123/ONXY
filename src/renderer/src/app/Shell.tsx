import {
  Suspense,
  lazy,
  useEffect,
  useRef,
  useState,
  type JSX,
  type LazyExoticComponent
} from 'react'
import type { BackgroundState } from '@shared/types/background'
import { ModuleDock } from '../components/ModuleDock'
import { applyTheme } from '../lib/theme'
import { MODULES, type ModuleId } from './moduleRegistry'
import styles from './Shell.module.css'

const PAGE_LOADERS: Record<ModuleId, () => Promise<unknown>> = {
  hardware: () => import('../modules/HardwarePage'),
  network: () => import('../modules/NetworkPage'),
  games: () => import('../modules/GamesPage'),
  tools: () => import('../modules/ToolsPage'),
  files: () => import('../modules/FilesPage'),
  storage: () => import('../modules/StoragePage'),
  ai: () => import('../modules/AiPage'),
  server: () => import('../modules/ServerPage'),
  security: () => import('../modules/SecurityPage'),
  system: () => import('../modules/SystemPage'),
  settings: () => import('../modules/SettingsPage')
}

const PAGES: Record<ModuleId, LazyExoticComponent<() => JSX.Element>> = {
  hardware: lazy(() => import('../modules/HardwarePage').then((m) => ({ default: m.HardwarePage }))),
  network: lazy(() => import('../modules/NetworkPage').then((m) => ({ default: m.NetworkPage }))),
  games: lazy(() => import('../modules/GamesPage').then((m) => ({ default: m.GamesPage }))),
  tools: lazy(() => import('../modules/ToolsPage').then((m) => ({ default: m.ToolsPage }))),
  files: lazy(() => import('../modules/FilesPage').then((m) => ({ default: m.FilesPage }))),
  storage: lazy(() => import('../modules/StoragePage').then((m) => ({ default: m.StoragePage }))),
  ai: lazy(() => import('../modules/AiPage').then((m) => ({ default: m.AiPage }))),
  server: lazy(() => import('../modules/ServerPage').then((m) => ({ default: m.ServerPage }))),
  security: lazy(() => import('../modules/SecurityPage').then((m) => ({ default: m.SecurityPage }))),
  system: lazy(() => import('../modules/SystemPage').then((m) => ({ default: m.SystemPage }))),
  settings: lazy(() => import('../modules/SettingsPage').then((m) => ({ default: m.SettingsPage })))
}

const MODULE_IDS = new Set<string>(MODULES.map((module) => module.id))
const DEFAULT_VIEW: ModuleId = 'hardware'

const PREFETCH: Partial<Record<ModuleId, () => Promise<unknown>>> = {
  games: () => window.nenux.entries.get(),
  tools: () => window.nenux.entries.get(),
  server: () => window.nenux.server.get(),
  ai: () => window.nenux.ai.get()
}

function parseView(hash: string): ModuleId {
  const value = hash.replace(/^#\/?/, '')
  return MODULE_IDS.has(value) ? (value as ModuleId) : DEFAULT_VIEW
}

export function Shell() {
  const [view, setView] = useState<ModuleId>(() => parseView(window.location.hash))
  const prefetched = useRef(new Set<string>())
  const [background, setBackground] = useState<BackgroundState | null>(null)
  const [bgBrightness, setBgBrightness] = useState(100)

  useEffect(() => {
    void window.nenux.background
      .get()
      .then(setBackground)
      .catch(() => undefined)
    void window.nenux.config
      .get()
      .then((config) => {
        applyTheme(config.appearance.theme)
        document.documentElement.dataset.reduceMotion = String(
          config.appearance.reduceMotion
        )
        setBgBrightness(config.appearance.backgroundBrightness)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    const onHashChange = (): void => setView(parseView(window.location.hash))
    const onBackground = (event: Event): void => {
      const detail = (event as CustomEvent<{ background: BackgroundState; brightness: number }>).detail
      if (!detail) return
      setBackground(detail.background)
      setBgBrightness(detail.brightness)
    }
    window.addEventListener('hashchange', onHashChange)
    window.addEventListener('onxy:background-changed', onBackground)
    return () => {
      window.removeEventListener('hashchange', onHashChange)
      window.removeEventListener('onxy:background-changed', onBackground)
    }
  }, [])

  const navigate = (next: ModuleId): void => {
    setView(next)
    const nextHash = `#${next}`
    if (window.location.hash !== nextHash) window.location.hash = nextHash
  }

  const prefetch = (moduleId: ModuleId): void => {
    if (prefetched.current.has(moduleId)) return
    prefetched.current.add(moduleId)
    void PAGE_LOADERS[moduleId]().catch(() => undefined)
    void PREFETCH[moduleId]?.().catch(() => undefined)
  }

  const ActivePage = PAGES[view]

  return (
    <div className={styles.window}>
      {background?.dataUrl && view !== 'ai' ? (
        <>
          <div
            className={styles.backgroundImage}
            style={{
              backgroundImage: `url("${background.dataUrl}")`,
              filter: `brightness(${bgBrightness / 100})`
            }}
            aria-hidden="true"
          />
          <div
            className={styles.backgroundOverlay}
            style={{
              backgroundColor: `rgba(18, 20, 23, ${Math.max(
                0.12,
                0.34 - (bgBrightness - 100) * 0.0012
              )})`
            }}
            aria-hidden="true"
          />
        </>
      ) : null}

      <header className={styles.titlebar} />

      <div className={styles.shell}>
        <main
          className={`${styles.content} ${
            view === 'ai' ? styles.contentAi : view === 'games' ? styles.contentFull : ''
          }`}
        >
          <div className={styles.contentInner}>
            <Suspense fallback={null}>
              <ActivePage />
            </Suspense>
          </div>
        </main>

        <ModuleDock
          modules={MODULES}
          active={view}
          onSelect={(id) => navigate(id as ModuleId)}
          onPrefetch={(id) => prefetch(id as ModuleId)}
        />
      </div>
    </div>
  )
}
