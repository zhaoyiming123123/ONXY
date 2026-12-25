import type {
  EntryCategory,
  EntryKind,
  EntryScope,
  PlatformId
} from '@shared/types/entries'

/**
 * 开源版默认不携带任何本机工具、游戏或平台路径。
 * 用户可以在软件内手动添加条目，或使用工具页的工作目录扫描。
 */
export const SEED_VERSION = 4

export const GAME_NOTES: Readonly<Record<string, string>> = {}

export interface SeedEntry {
  id: string
  name: string
  scope: EntryScope
  kind: EntryKind
  target: string
  args?: string[]
  cwd?: string | null
  category: EntryCategory
  platform?: PlatformId | null
  requiresAccelerator?: boolean
  note?: string
}

export const SEED_ENTRIES: readonly SeedEntry[] = []
