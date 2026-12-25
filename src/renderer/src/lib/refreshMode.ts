import { useEffect, useRef } from 'react'
import type { RefreshMode, RefreshPageId } from '@shared/ipc'

export const REFRESH_MODE_PREFIX = 'onxy.refresh.mode.'

export function getRefreshMode(page: RefreshPageId): RefreshMode {
  try {
    return localStorage.getItem(REFRESH_MODE_PREFIX + page) === 'auto' ? 'auto' : 'manual'
  } catch {
    return 'manual'
  }
}

export function setRefreshModeMirror(page: RefreshPageId, mode: RefreshMode): void {
  try {
    localStorage.setItem(REFRESH_MODE_PREFIX + page, mode)
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent('onxy:refresh-mode', { detail: { page, mode } }))
}

export function syncRefreshModesFromConfig(modes: Record<RefreshPageId, RefreshMode>): void {
  for (const [page, mode] of Object.entries(modes)) {
    try {
      localStorage.setItem(REFRESH_MODE_PREFIX + page, mode)
    } catch {
      // ignore
    }
  }
}

/**
 * 页面刷新策略：默认手动；仅当设置页选择自动时，进入页面刷新一次并每 60 秒刷新。
 * 使用 ref 保存回调，避免页面内联函数变化导致定时器重建。
 */
export function useAutoRefresh(page: RefreshPageId, callback: () => void | Promise<void>): void {
  const callbackRef = useRef(callback)
  callbackRef.current = callback

  useEffect(() => {
    let running = false
    const run = (): void => {
      if (running || getRefreshMode(page) !== 'auto') return
      running = true
      void Promise.resolve(callbackRef.current()).finally(() => {
        running = false
      })
    }
    run()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') run()
    }, 60000)
    const onMode = (event: Event): void => {
      const detail = (event as CustomEvent<{ page?: RefreshPageId }>).detail
      if (detail?.page === page) run()
    }
    window.addEventListener('onxy:refresh-mode', onMode)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('onxy:refresh-mode', onMode)
    }
  }, [page])
}
