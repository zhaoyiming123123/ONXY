import { useEffect, useRef } from 'react'

/**
 * 定时刷新；页面隐藏时暂停，重新可见时立即刷新一次。
 * 回调通过 ref 保存，避免每次渲染重建定时器。
 */
export function usePolling(
  callback: () => void | Promise<void>,
  intervalMs: number,
  enabled = true
): void {
  const savedCallback = useRef(callback)

  useEffect(() => {
    savedCallback.current = callback
  })

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return

    let cancelled = false
    let timer: number | undefined

    const schedule = (): void => {
      if (cancelled) return
      timer = window.setTimeout(tick, intervalMs)
    }

    const tick = async (): Promise<void> => {
      if (cancelled) return
      if (document.visibilityState === 'visible') {
        await savedCallback.current()
      }
      schedule()
    }

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') {
        void savedCallback.current()
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    schedule()

    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [enabled, intervalMs])
}
