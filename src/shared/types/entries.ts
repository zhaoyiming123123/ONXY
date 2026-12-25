import type { SnapshotIssue } from './common'

export type EntryScope = 'tool' | 'game'

export type EntryKind = 'exe' | 'shortcut' | 'folder' | 'ahk' | 'protocol'

export type EntryCategory =
  | 'compress'
  | 'system'
  | 'hardware'
  | 'network'
  | 'download'
  | 'accelerator'
  | 'dev'
  | 'capture'
  | 'media'
  | 'game'
  | 'platform'
  | 'other'

export type PresetPlatformId =
  | 'steam'
  | 'epic'
  | 'ea'
  | 'wegame'
  | 'mihoyo'
  | 'netease'
  | 'start'
  | 'perfectworld'
  | 'standalone'

/** 预设平台或用户自定义平台 key（如 custom-xxx）。 */
export type PlatformId = PresetPlatformId | (string & {})

export type EntrySource = 'seed' | 'user'

export type EntryAvailability = 'ok' | 'missing' | 'invalid' | 'unsupported'

export interface LaunchEntry {
  id: string
  name: string
  scope: EntryScope
  kind: EntryKind
  /** 绝对路径；protocol 类型为白名单 URL。 */
  target: string
  /** 参数按项保存，绝不拼成 shell 字符串。 */
  args: string[]
  cwd: string | null
  category: EntryCategory
  platform: PlatformId | null
  requiresAccelerator: boolean
  enabled: boolean
  note: string
  /** 一句话功能描述（工具页与快捷磁贴展示）；与备注分开保存。 */
  description: string
  source: EntrySource
  createdAt: string
  updatedAt: string
  lastUsedAt: string | null
  /** 自定义卡片背景图路径；只能由裁切流程写入，位于 userData/entry-backgrounds。 */
  background: string | null
}

/** 新建/编辑时由渲染层提交的字段；id、来源、时间戳与背景由主进程管理。 */
export type LaunchEntryInput = Omit<
  LaunchEntry,
  'id' | 'source' | 'createdAt' | 'updatedAt' | 'lastUsedAt' | 'background'
>

export interface LaunchEntryView extends LaunchEntry {
  availability: EntryAvailability
  availabilityDetail: string | null
  /** 已裁切背景的数据 URL；没有背景时为 null。 */
  backgroundDataUrl: string | null
}

export interface CropRect {
  /** 归一化坐标（0–1），相对原图。 */
  x: number
  y: number
  width: number
  height: number
}

export interface BackgroundCropRequest {
  entryId: string
  sourcePath: string
  rect: CropRect
}

export interface ImagePickResult {
  path: string
  width: number
  height: number
  previewDataUrl: string
}

export interface LaunchPreferences {
  defaultAcceleratorId: string | null
  chainDelayMs: number
}

export interface EntriesPayload {
  entries: LaunchEntryView[]
  preferences: LaunchPreferences
  issues: SnapshotIssue[]
  loadedAt: string
}

export type LaunchErrorCode =
  | 'not-found'
  | 'disabled'
  | 'missing-target'
  | 'invalid-target'
  | 'unsupported-kind'
  | 'protocol-blocked'
  | 'spawn-failed'
  | 'already-running'
  | 'cancelled'
  | 'requires-accelerator'
  | 'accelerator-invalid'
  | 'platform-missing'

export type ChainRole = 'accelerator' | 'platform' | 'game'

export interface LaunchResult {
  ok: boolean
  entryId: string
  code: LaunchErrorCode | null
  message: string
  pid: number | null
}

export interface LaunchChainRequest {
  gameEntryId: string
  acceleratorId?: string | null
  delayMs?: number
}

export interface LaunchStepResult {
  entryId: string
  name: string
  role: ChainRole
  ok: boolean
  skipped: boolean
  code: LaunchErrorCode | null
  message: string | null
}

export interface LaunchChainResult {
  ok: boolean
  cancelled: boolean
  steps: LaunchStepResult[]
  message: string
}
