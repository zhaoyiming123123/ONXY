import fs from 'node:fs'
import type { EntryAvailability, LaunchEntry } from '@shared/types/entries'
import { hasExtension, isAbsoluteCleanPath, toNativePath } from '../../core/paths'
import { isAllowedProtocolTarget } from '../../core/protocols'

export interface FsProbe {
  exists: (filePath: string) => boolean
  isDirectory: (filePath: string) => boolean
}

export const defaultFsProbe: FsProbe = {
  exists: (filePath) => {
    try {
      fs.accessSync(filePath)
      return true
    } catch {
      return false
    }
  },
  isDirectory: (filePath) => {
    try {
      return fs.statSync(filePath).isDirectory()
    } catch {
      return false
    }
  }
}

export interface ProbeResult {
  availability: EntryAvailability
  detail: string | null
}

export function probeEntry(entry: LaunchEntry, probe: FsProbe = defaultFsProbe): ProbeResult {
  const target = entry.target

  if (!entry.enabled) {
    return { availability: 'unsupported', detail: '条目已停用' }
  }

  switch (entry.kind) {
    case 'exe': {
      if (!isAbsoluteCleanPath(target) || !hasExtension(target, '.exe')) {
        return { availability: 'invalid', detail: '不是有效的 .exe 绝对路径' }
      }
      return probe.exists(toNativePath(target))
        ? { availability: 'ok', detail: null }
        : { availability: 'missing', detail: '文件不存在' }
    }
    case 'shortcut': {
      if (!isAbsoluteCleanPath(target) || !hasExtension(target, '.lnk')) {
        return { availability: 'invalid', detail: '不是有效的 .lnk 绝对路径' }
      }
      return probe.exists(toNativePath(target))
        ? { availability: 'ok', detail: null }
        : { availability: 'missing', detail: '快捷方式不存在' }
    }
    case 'folder': {
      if (!isAbsoluteCleanPath(target)) {
        return { availability: 'invalid', detail: '不是有效的绝对路径' }
      }
      if (!probe.exists(toNativePath(target))) {
        return { availability: 'missing', detail: '目录不存在' }
      }
      return probe.isDirectory(toNativePath(target))
        ? { availability: 'ok', detail: null }
        : { availability: 'invalid', detail: '目标不是目录' }
    }
    case 'ahk': {
      if (!isAbsoluteCleanPath(target) || !hasExtension(target, '.ahk')) {
        return { availability: 'invalid', detail: '不是有效的 .ahk 绝对路径' }
      }
      return probe.exists(toNativePath(target))
        ? { availability: 'ok', detail: null }
        : { availability: 'missing', detail: '脚本不存在' }
    }
    case 'protocol': {
      return isAllowedProtocolTarget(target)
        ? { availability: 'ok', detail: null }
        : { availability: 'invalid', detail: '协议不在白名单内' }
    }
    default:
      return { availability: 'unsupported', detail: '未知的启动类型' }
  }
}
