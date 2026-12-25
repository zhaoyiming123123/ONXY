import { useCallback, useState } from 'react'
import type { Snapshot } from '@shared/types/common'
import type { RefreshPageId } from '@shared/ipc'
import { useAutoRefresh } from './refreshMode'

/**
 * 「本地缓存 + 手动刷新」页面的公共状态。
 * 页面进入时只读取上一次保存的快照，不发起任何 IPC 或探测；
 * 只有用户点击刷新时才调用一次 load()。
 */

const PREFIX = 'nenux.profile.v1.'

interface Cached<T> {
  snapshot: T
  savedAt: string
}

function readCache<T>(key: string): Cached<T> | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Cached<T>>
    if (!parsed || typeof parsed !== 'object' || !parsed.snapshot) return null
    return parsed as Cached<T>
  } catch {
    return null
  }
}

function writeCache<T>(key: string, snapshot: T): void {
  try {
    localStorage.setItem(key, JSON.stringify({ snapshot, savedAt: new Date().toISOString() }))
  } catch {
    // 缓存写入失败不影响页面。
  }
}

export interface ProfileState<T> {
  snapshot: T | null
  busy: boolean
  error: string | null
  refresh: () => Promise<void>
}

export function useProfileSnapshot<T extends Snapshot<unknown>>(
  key: string,
  load: () => Promise<T>
): ProfileState<T> {
  const [initial] = useState(() => readCache<T>(PREFIX + key))
  const [snapshot, setSnapshot] = useState<T | null>(initial?.snapshot ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const next = await load()
      setSnapshot(next)
      writeCache(PREFIX + key, next)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }, [key, load])

  useAutoRefresh(key as RefreshPageId, refresh)

  return { snapshot, busy, error, refresh }
}
