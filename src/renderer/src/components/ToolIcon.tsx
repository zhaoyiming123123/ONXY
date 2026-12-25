import { useEffect, useState } from 'react'
import styles from './ToolIcon.module.css'

/**
 * 工具图标：统一走 `entries:icon` IPC（主进程 app.getFileIcon 带缓存）。
 * 模块级缓存保证同一工具在多个页面/组件里只请求一次；失败或缺失时回退为首字母。
 */

const iconCache = new Map<string, string | null>()
const iconRequests = new Map<string, Promise<string | null>>()

function requestToolIcon(id: string): Promise<string | null> {
  const cached = iconCache.get(id)
  if (cached !== undefined) return Promise.resolve(cached)

  const pending = iconRequests.get(id)
  if (pending) return pending

  const request = window.nenux.entries
    .icon(id)
    .catch(() => null)
    .then((value) => {
      iconCache.set(id, value)
      iconRequests.delete(id)
      return value
    })
  iconRequests.set(id, request)
  return request
}

interface ToolIconProps {
  id: string
  name: string
  /** 图标容器边长（px）。 */
  size?: number
  className?: string
}

export function ToolIcon({ id, name, size = 28, className = '' }: ToolIconProps) {
  const [icon, setIcon] = useState<string | null>(() => iconCache.get(id) ?? null)

  useEffect(() => {
    if (iconCache.has(id)) {
      setIcon(iconCache.get(id) ?? null)
      return
    }
    let cancelled = false
    void requestToolIcon(id).then((value) => {
      if (!cancelled) setIcon(value)
    })
    return () => {
      cancelled = true
    }
  }, [id])

  return (
    <span
      className={[styles.icon, className].filter(Boolean).join(' ')}
      style={{ width: size, height: size }}
    >
      {icon ? (
        <img className={styles.image} src={icon} alt="" draggable={false} />
      ) : (
        <span className={styles.monogram} style={{ fontSize: Math.max(10, Math.round(size * 0.42)) }}>
          {(name.trim()[0] ?? '?').toUpperCase()}
        </span>
      )}
    </span>
  )
}
