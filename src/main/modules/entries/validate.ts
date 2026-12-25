import path from 'node:path'
import type {
  EntryCategory,
  EntryKind,
  EntryScope,
  LaunchChainRequest,
  LaunchEntryInput,
  LaunchPreferences
} from '@shared/types/entries'
import { hasExtension, isAbsoluteCleanPath } from '../../core/paths'
import { isAllowedProtocolTarget } from '../../core/protocols'

const SCOPES: readonly EntryScope[] = ['tool', 'game']

const KINDS: readonly EntryKind[] = ['exe', 'shortcut', 'folder', 'ahk', 'protocol']

const CATEGORIES: readonly EntryCategory[] = [
  'compress',
  'system',
  'hardware',
  'network',
  'download',
  'accelerator',
  'dev',
  'capture',
  'media',
  'game',
  'platform',
  'other'
]

const MAX_NAME = 80
const MAX_TARGET = 2048
const MAX_NOTE = 500
const MAX_DESCRIPTION = 300
const MAX_ARGS = 32
const MAX_ARG_LENGTH = 1024
const MAX_DELAY_MS = 15000

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
}

function cleanString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > maxLength) return null
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null
  return trimmed
}

function sanitizeArgs(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error('参数必须是数组')
  if (value.length > MAX_ARGS) throw new Error(`参数最多 ${MAX_ARGS} 项`)
  return value.map((item) => {
    if (typeof item !== 'string' || item.length > MAX_ARG_LENGTH) {
      throw new Error('参数项必须是不超过 1024 字符的字符串')
    }
    return item
  })
}

/** 只接受已知字段；partial=true 时用于编辑补丁。 */
export function sanitizeEntryInput(
  raw: unknown,
  partial: boolean
): Partial<LaunchEntryInput> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('条目数据无效')
  }
  const input = raw as Record<string, unknown>
  const result: Partial<LaunchEntryInput> = {}
  let provided = 0

  if ('name' in input || !partial) {
    const name = cleanString(input.name, MAX_NAME)
    if (!name) throw new Error('名称必须是 1–80 个字符')
    result.name = name
    provided += 1
  }

  if ('scope' in input || !partial) {
    if (!isOneOf(input.scope, SCOPES)) throw new Error('无效的条目范围')
    result.scope = input.scope
    provided += 1
  }

  if ('kind' in input || !partial) {
    if (!isOneOf(input.kind, KINDS)) throw new Error('无效的启动类型')
    result.kind = input.kind
    provided += 1
  }

  if ('target' in input || !partial) {
    const target = cleanString(input.target, MAX_TARGET) ?? ''
    const placeholderPlatform =
      input.category === 'platform' && input.kind === 'folder' && !target
    if (!target && !placeholderPlatform) throw new Error('路径必须是 1–2048 个字符')
    result.target = target
    provided += 1
  }

  if ('args' in input || !partial) {
    result.args = sanitizeArgs(input.args ?? [])
    provided += 1
  }

  if ('cwd' in input || !partial) {
    const cwd = input.cwd ?? null
    if (cwd !== null && !isAbsoluteCleanPath(cwd)) {
      throw new Error('工作目录必须是绝对路径')
    }
    result.cwd = cwd
    provided += 1
  }

  if ('category' in input || !partial) {
    if (!isOneOf(input.category, CATEGORIES)) throw new Error('无效的分类')
    result.category = input.category
    provided += 1
  }

  if ('platform' in input || !partial) {
    const platform = input.platform ?? null
    if (platform !== null) {
      const value = String(platform).trim()
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,59}$/.test(value)) {
        throw new Error('无效的平台')
      }
      result.platform = value
    } else {
      result.platform = null
    }
    provided += 1
  }

  if ('requiresAccelerator' in input || !partial) {
    if (typeof input.requiresAccelerator !== 'boolean') {
      throw new Error('requiresAccelerator 必须是布尔值')
    }
    result.requiresAccelerator = input.requiresAccelerator
    provided += 1
  }

  if ('enabled' in input || !partial) {
    if (typeof input.enabled !== 'boolean') throw new Error('enabled 必须是布尔值')
    result.enabled = input.enabled
    provided += 1
  }

  if ('note' in input || !partial) {
    const note = typeof input.note === 'string' ? input.note.trim() : ''
    if (note.length > MAX_NOTE) throw new Error(`备注最多 ${MAX_NOTE} 个字符`)
    if (/[\u0000-\u001f\u007f]/.test(note)) throw new Error('备注包含非法字符')
    result.note = note
    provided += 1
  }

  if ('description' in input || !partial) {
    const rawDescription = input.description ?? ''
    if (typeof rawDescription !== 'string') throw new Error('描述必须是文本')
    const description = rawDescription.trim()
    if (description.length > MAX_DESCRIPTION) {
      throw new Error(`描述最多 ${MAX_DESCRIPTION} 个字符`)
    }
    if (/[\u0000-\u001f\u007f]/.test(description)) throw new Error('描述包含非法字符')
    result.description = description
    provided += 1
  }

  if (partial && provided === 0) {
    throw new Error('没有可更新的字段')
  }

  return result
}

/** 合并后的完整条目必须自洽；不检查文件是否存在（交给 probe）。 */
export function assertEntryConsistent(input: LaunchEntryInput): void {
  const { scope, kind, target, args, cwd, category, platform } = input

  if (scope === 'tool') {
    if (category === 'platform') {
      throw new Error('工具条目不能使用平台分类')
    }
    if (platform !== null) {
      throw new Error('工具条目不能设置平台')
    }
    if (kind === 'protocol') {
      throw new Error('工具条目不支持协议启动')
    }
  }

  if (scope === 'game') {
    if (category !== 'game' && category !== 'platform') {
      throw new Error('游戏条目必须使用 game 或 platform 分类')
    }
  }

  switch (kind) {
    case 'exe':
      if (!isAbsoluteCleanPath(target) || !hasExtension(target, '.exe')) {
        throw new Error('exe 条目必须指向绝对路径的 .exe')
      }
      break
    case 'shortcut':
      if (!isAbsoluteCleanPath(target) || !hasExtension(target, '.lnk')) {
        throw new Error('快捷方式条目必须指向绝对路径的 .lnk')
      }
      if (args.length > 0 || cwd !== null) {
        throw new Error('快捷方式不支持自定义参数或工作目录')
      }
      break
    case 'folder':
      if (category === 'platform' && target === '') break
      if (!isAbsoluteCleanPath(target)) {
        throw new Error('目录条目必须使用绝对路径')
      }
      if (args.length > 0 || cwd !== null) {
        throw new Error('目录条目不支持参数或工作目录')
      }
      break
    case 'ahk':
      if (!isAbsoluteCleanPath(target) || !hasExtension(target, '.ahk')) {
        throw new Error('AutoHotkey 条目必须指向绝对路径的 .ahk')
      }
      break
    case 'protocol':
      if (!isAllowedProtocolTarget(target)) {
        throw new Error('协议目标不在白名单内')
      }
      if (args.length > 0 || cwd !== null) {
        throw new Error('协议条目不支持参数或工作目录')
      }
      break
    default:
      throw new Error('未知的启动类型')
  }

  if (cwd !== null && !isAbsoluteCleanPath(cwd)) {
    throw new Error('工作目录必须是绝对路径')
  }

  if (kind !== 'folder' && kind !== 'protocol' && !path.isAbsolute(target)) {
    throw new Error('目标必须是绝对路径')
  }
}

export function sanitizeEntryId(raw: unknown): string {
  if (typeof raw !== 'string' || !/^[A-Za-z0-9:_-]{1,128}$/.test(raw)) {
    throw new Error('无效的条目 ID')
  }
  return raw
}

export function clampChainDelay(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.min(Math.max(Math.round(value), 0), MAX_DELAY_MS)
}

export function sanitizeChainRequest(raw: unknown): LaunchChainRequest {
  if (!raw || typeof raw !== 'object') throw new Error('启动请求无效')
  const input = raw as Record<string, unknown>
  const gameEntryId = sanitizeEntryId(input.gameEntryId)

  let acceleratorId: string | null | undefined
  if (input.acceleratorId === null) {
    acceleratorId = null
  } else if (input.acceleratorId !== undefined) {
    acceleratorId = sanitizeEntryId(input.acceleratorId)
  }

  return {
    gameEntryId,
    acceleratorId,
    delayMs: clampChainDelay(input.delayMs)
  }
}

export function sanitizePreferencesPatch(raw: unknown): Partial<LaunchPreferences> {
  if (!raw || typeof raw !== 'object') throw new Error('偏好设置无效')
  const input = raw as Record<string, unknown>
  const patch: Partial<LaunchPreferences> = {}

  if ('defaultAcceleratorId' in input) {
    if (input.defaultAcceleratorId === null) {
      patch.defaultAcceleratorId = null
    } else {
      patch.defaultAcceleratorId = sanitizeEntryId(input.defaultAcceleratorId)
    }
  }

  if ('chainDelayMs' in input) {
    const delay = clampChainDelay(input.chainDelayMs)
    if (delay === undefined) throw new Error('启动延迟必须是 0–15000 的毫秒数')
    patch.chainDelayMs = delay
  }

  if (Object.keys(patch).length === 0) throw new Error('没有可更新的偏好')
  return patch
}

export const DEFAULT_CHAIN_DELAY_MS = 8000
