import type { EntryCategory, EntryKind } from '@shared/types/entries'

export const CATEGORY_ORDER: EntryCategory[] = [
  'accelerator',
  'system',
  'hardware',
  'network',
  'capture',
  'download',
  'compress',
  'media',
  'dev',
  'game',
  'platform',
  'other'
]

export const CATEGORY_LABELS: Record<EntryCategory, string> = {
  compress: '压缩',
  system: '系统',
  hardware: '硬件',
  network: '网络',
  download: '下载',
  accelerator: '加速器',
  dev: '开发',
  capture: '截图',
  media: '媒体',
  game: '游戏',
  platform: '平台',
  other: '其他'
}

export const KIND_LABELS: Record<EntryKind, string> = {
  exe: '程序（.exe）',
  shortcut: '快捷方式（.lnk）',
  folder: '目录',
  ahk: 'AutoHotkey 脚本',
  protocol: '协议链接'
}

export const PLATFORM_LABELS: Record<string, string> = {
  steam: 'Steam',
  epic: 'Epic',
  ea: 'EA',
  wegame: 'WeGame',
  mihoyo: '米哈游',
  netease: '网易',
  start: '腾讯 START',
  perfectworld: '完美世界',
  standalone: '独立'
}

export const AVAILABILITY_LABELS = {
  ok: '可用',
  missing: '路径缺失',
  invalid: '配置无效',
  unsupported: '已停用'
} as const
