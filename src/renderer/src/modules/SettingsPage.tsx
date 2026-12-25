import { useEffect, useRef, useState } from 'react'
import { Image as ImageIcon, RotateCcw, MonitorPlay, RefreshCw, Settings as SettingsIcon } from 'lucide-react'
import type { AppConfig, RefreshMode, RefreshPageId } from '@shared/ipc'
import { REFRESH_PAGES } from '@shared/ipc'
import type { BackgroundState } from '@shared/types/background'
import { Button, InlineError } from '../components/ui'
import { syncRefreshModesFromConfig, setRefreshModeMirror } from '../lib/refreshMode'
import { setTheme, THEMES } from '../lib/theme'
import styles from './settings.module.css'

export const SPLASH_MODE_KEY = 'onxy.splash.mode'

export function SettingsPage() {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [background, setBackground] = useState<BackgroundState | null>(null)
  const [brightness, setBrightness] = useState(100)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const saveTimer = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    void Promise.all([window.nenux.config.get(), window.nenux.background.get()])
      .then(([nextConfig, nextBackground]) => {
        if (cancelled) return
        setConfig(nextConfig)
        setBackground(nextBackground)
        setBrightness(nextConfig.appearance.backgroundBrightness)
        syncRefreshModesFromConfig(nextConfig.refresh.modes)
        try {
          localStorage.setItem(SPLASH_MODE_KEY, nextConfig.appearance.splashMode)
        } catch {
          // ignore
        }
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause))
      })
    return () => {
      cancelled = true
      if (saveTimer.current) window.clearTimeout(saveTimer.current)
    }
  }, [])

  function updateBackground(nextBackground: BackgroundState, nextBrightness: number): void {
    setBackground(nextBackground)
    setBrightness(nextBrightness)
    window.dispatchEvent(
      new CustomEvent('onxy:background-changed', {
        detail: { background: nextBackground, brightness: nextBrightness }
      })
    )
  }

  async function chooseWallpaper(): Promise<void> {
    setBusy('wallpaper')
    setError(null)
    setNotice(null)
    try {
      const picked = await window.nenux.background.pick()
      if (!picked) return
      await window.nenux.config.patch({ appearance: { backgroundImage: picked } })
      const nextBackground = await window.nenux.background.get()
      updateBackground(nextBackground, brightness)
      setConfig((current) =>
        current ? { ...current, appearance: { ...current.appearance, backgroundImage: picked } } : current
      )
      if (nextBackground.error) setError(nextBackground.error)
      else setNotice('壁纸已更新')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(null)
    }
  }

  async function resetWallpaper(): Promise<void> {
    setBusy('wallpaper')
    setError(null)
    setNotice(null)
    try {
      await window.nenux.config.patch({
        appearance: { backgroundImage: null, backgroundBrightness: 100 }
      })
      updateBackground({ path: null, dataUrl: null, error: null }, 100)
      setConfig((current) =>
        current
          ? {
              ...current,
              appearance: { ...current.appearance, backgroundImage: null, backgroundBrightness: 100 }
            }
          : current
      )
      setNotice('已恢复默认背景')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(null)
    }
  }

  function changeBrightness(value: number): void {
    const clamped = Math.min(200, Math.max(0, Math.round(value)))
    setBrightness(clamped)
    updateBackground(
      background ?? { path: null, dataUrl: null, error: null },
      clamped
    )
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      void window.nenux.config
        .patch({ appearance: { backgroundBrightness: clamped } })
        .then((next) => {
          setConfig(next)
          setNotice('亮度已保存')
        })
        .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)))
    }, 220)
  }

  async function changeTheme(theme: AppConfig['appearance']['theme']): Promise<void> {
    setError(null)
    try {
      await setTheme(theme)
      const next = await window.nenux.config.get()
      setConfig(next)
      setNotice(`主题已切换：${THEMES.find((item) => item.id === theme)?.label ?? theme}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function changeSplashMode(mode: 'once' | 'always'): Promise<void> {
    setError(null)
    setNotice(null)
    try {
      const next = await window.nenux.config.patch({ appearance: { splashMode: mode } })
      setConfig(next)
      try {
        localStorage.setItem(SPLASH_MODE_KEY, mode)
      } catch {
        // ignore
      }
      setNotice(mode === 'always' ? '开屏动画将在每次启动时播放' : '开屏动画仅首次启动播放')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function changeRefreshMode(page: RefreshPageId, mode: RefreshMode): Promise<void> {
    if (!config) return
    setError(null)
    setNotice(null)
    const modes = { ...config.refresh.modes, [page]: mode }
    try {
      const next = await window.nenux.config.patch({ refresh: { modes } })
      setConfig(next)
      setRefreshModeMirror(page, mode)
      setNotice(`${REFRESH_PAGES.find((item) => item.id === page)?.label ?? page}：已切换为${mode === 'auto' ? '自动刷新' : '手动刷新'}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  if (!config) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>设置</h1>
        {error ? <InlineError>{error}</InlineError> : <p className={styles.muted}>读取设置中…</p>}
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ONXY / SETTINGS</p>
          <h1 className={styles.title}>设置</h1>
          <p className={styles.sub}>壁纸、刷新策略与开屏动画</p>
        </div>
        <span className={styles.headerIcon} aria-hidden="true">
          <SettingsIcon size={20} strokeWidth={1.6} />
        </span>
      </header>

      {error ? <InlineError>{error}</InlineError> : null}
      {notice ? <p className={styles.notice}>{notice}</p> : null}

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.sectionIcon} aria-hidden="true">
            <SettingsIcon size={16} strokeWidth={1.7} />
          </span>
          <div>
            <h2 className={styles.sectionTitle}>外观主题</h2>
            <p className={styles.sectionDesc}>切换全局界面强调色。</p>
          </div>
        </div>
        <div className={styles.card}>
          <div className={styles.row}>
            <span className={styles.rowTitle}>主题</span>
            <div className={styles.segmented} role="group" aria-label="界面主题">
              {THEMES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={[
                    styles.segment,
                    config.appearance.theme === item.id ? styles.segmentActive : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-pressed={config.appearance.theme === item.id}
                  onClick={() => void changeTheme(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.sectionIcon} aria-hidden="true">
            <ImageIcon size={16} strokeWidth={1.7} />
          </span>
          <div>
            <h2 className={styles.sectionTitle}>壁纸与亮度</h2>
            <p className={styles.sectionDesc}>壁纸仅作用于非 AI 页面。</p>
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.row}>
            <div>
              <span className={styles.rowTitle}>当前壁纸</span>
              <span className={styles.rowValue} title={background?.path ?? undefined}>
                {background?.path ? background.path : '默认背景'}
              </span>
            </div>
            <div className={styles.rowActions}>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy !== null}
                onClick={() => void chooseWallpaper()}
              >
                {busy === 'wallpaper' ? '选择中…' : '选择壁纸…'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null || !background?.dataUrl}
                onClick={() => void resetWallpaper()}
                icon={<RotateCcw size={13} strokeWidth={1.8} aria-hidden="true" />}
              >
                恢复默认
              </Button>
            </div>
          </div>

          <div className={styles.sliderRow}>
            <div className={styles.sliderHead}>
              <span className={styles.rowTitle}>亮度</span>
              <span className={styles.sliderValue}>{brightness}%</span>
            </div>
            <input
              className={styles.slider}
              type="range"
              min={0}
              max={200}
              step={1}
              value={brightness}
              aria-label="壁纸亮度"
              onChange={(event) => changeBrightness(Number(event.target.value))}
            />
            <div className={styles.sliderMarks}>
              <span>0%</span>
              <span>100%</span>
              <span>200%</span>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.sectionIcon} aria-hidden="true">
            <RefreshCw size={16} strokeWidth={1.7} />
          </span>
          <div>
            <h2 className={styles.sectionTitle}>页面刷新方式</h2>
            <p className={styles.sectionDesc}>手动仅在点击刷新时读取；自动进入页面读取并每 60 秒刷新一次。</p>
          </div>
        </div>

        <div className={styles.card}>
          {REFRESH_PAGES.map((page) => {
            const mode = config.refresh.modes[page.id] ?? 'manual'
            return (
              <div key={page.id} className={styles.row}>
                <span className={styles.rowTitle}>{page.label}</span>
                <div className={styles.segmented} role="group" aria-label={`${page.label}刷新方式`}>
                  <button
                    type="button"
                    className={[styles.segment, mode === 'manual' ? styles.segmentActive : '']
                      .filter(Boolean)
                      .join(' ')}
                    aria-pressed={mode === 'manual'}
                    onClick={() => void changeRefreshMode(page.id, 'manual')}
                  >
                    手动
                  </button>
                  <button
                    type="button"
                    className={[styles.segment, mode === 'auto' ? styles.segmentActive : '']
                      .filter(Boolean)
                      .join(' ')}
                    aria-pressed={mode === 'auto'}
                    onClick={() => void changeRefreshMode(page.id, 'auto')}
                  >
                    自动
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.sectionIcon} aria-hidden="true">
            <MonitorPlay size={16} strokeWidth={1.7} />
          </span>
          <div>
            <h2 className={styles.sectionTitle}>开屏动画</h2>
            <p className={styles.sectionDesc}>选择启动时是否播放 ONXY 动画。</p>
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.row}>
            <div>
              <span className={styles.rowTitle}>播放方式</span>
              <span className={styles.rowValue}>
                {config.appearance.splashMode === 'always' ? '每次打开都播放' : '只播放一次'}
              </span>
            </div>
            <div className={styles.segmented} role="group" aria-label="开屏动画播放方式">
              <button
                type="button"
                className={[
                  styles.segment,
                  config.appearance.splashMode === 'once' ? styles.segmentActive : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-pressed={config.appearance.splashMode === 'once'}
                onClick={() => void changeSplashMode('once')}
              >
                只播放一次
              </button>
              <button
                type="button"
                className={[
                  styles.segment,
                  config.appearance.splashMode === 'always' ? styles.segmentActive : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-pressed={config.appearance.splashMode === 'always'}
                onClick={() => void changeSplashMode('always')}
              >
                每次启动播放
              </button>
            </div>
          </div>
          <div className={styles.row}>
            <div>
              <span className={styles.rowTitle}>立即预览</span>
              <span className={styles.rowValue}>手动重播当前开屏动画</span>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => window.dispatchEvent(new Event('onxy:replay-splash'))}
            >
              重播动画
            </Button>
          </div>
        </div>
      </section>
    </div>
  )
}
