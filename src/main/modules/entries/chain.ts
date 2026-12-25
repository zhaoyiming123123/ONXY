import type {
  ChainRole,
  LaunchChainRequest,
  LaunchEntry,
  LaunchErrorCode,
  LaunchPreferences
} from '@shared/types/entries'

export interface ChainStep {
  entry: LaunchEntry
  role: ChainRole
  delayAfterMs: number
}

export type ChainResolution =
  | { ok: true; steps: ChainStep[] }
  | { ok: false; code: LaunchErrorCode; message: string }

function findEntry(entries: LaunchEntry[], id: string | null): LaunchEntry | null {
  if (!id) return null
  return entries.find((entry) => entry.id === id) ?? null
}

/**
 * 从条目与偏好推导启动顺序：加速器 → 平台 → 目标。
 * 纯函数，不触碰进程或文件系统，便于单测。
 */
export function resolveLaunchChain(
  entries: LaunchEntry[],
  preferences: LaunchPreferences,
  request: LaunchChainRequest
): ChainResolution {
  const target = findEntry(entries, request.gameEntryId)
  if (!target) {
    return { ok: false, code: 'not-found', message: '条目不存在' }
  }
  if (!target.enabled) {
    return { ok: false, code: 'disabled', message: '条目已停用' }
  }

  const needsAccelerator =
    target.requiresAccelerator ||
    target.platform === 'steam' ||
    Boolean(request.acceleratorId)

  let accelerator: LaunchEntry | null = null
  if (needsAccelerator) {
    const acceleratorId = request.acceleratorId ?? preferences.defaultAcceleratorId
    if (!acceleratorId) {
      return {
        ok: false,
        code: 'requires-accelerator',
        message: '该条目需要加速器，但尚未设置默认加速器'
      }
    }
    accelerator = findEntry(entries, acceleratorId)
    if (!accelerator || accelerator.category !== 'accelerator' || !accelerator.enabled) {
      return {
        ok: false,
        code: 'accelerator-invalid',
        message: '默认加速器不存在或已停用'
      }
    }
  }

  let platform: LaunchEntry | null = null
  if (target.category === 'platform') {
    platform = target
  } else if (target.platform && target.platform !== 'standalone') {
    const wanted = target.platform.trim().toLowerCase()
    const matched =
      entries.find((entry) => {
        if (entry.category !== 'platform' || !entry.enabled) return false
        const key = (entry.platform ?? '').trim().toLowerCase()
        return key === wanted || entry.name.trim().toLowerCase() === wanted
      }) ?? null
    if (!matched) {
      return {
        ok: false,
        code: 'platform-missing',
        message: '没有找到对应的平台启动器条目'
      }
    }
    // 自定义平台可能只登记了名称、尚未填写启动路径；此时直接启动游戏。
    platform = matched.target.trim() === '' ? null : matched
  }

  const ordered: Array<{ entry: LaunchEntry; role: ChainRole }> = []
  if (accelerator) ordered.push({ entry: accelerator, role: 'accelerator' })
  if (platform && platform.id !== accelerator?.id) {
    ordered.push({ entry: platform, role: 'platform' })
  }
  if (target.id !== accelerator?.id && target.id !== platform?.id) {
    ordered.push({ entry: target, role: 'game' })
  }

  const seen = new Set<string>()
  const unique = ordered.filter((step) => {
    if (seen.has(step.entry.id)) return false
    seen.add(step.entry.id)
    return true
  })

  const delay = request.delayMs ?? preferences.chainDelayMs
  const steps: ChainStep[] = unique.map((step, index) => ({
    ...step,
    delayAfterMs: index === unique.length - 1 ? 0 : delay
  }))

  return { ok: true, steps }
}
