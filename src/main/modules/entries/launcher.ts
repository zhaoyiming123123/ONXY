import fs from 'node:fs'
import path from 'node:path'
import { shell } from 'electron'
import type { LaunchEntry, LaunchErrorCode, LaunchResult } from '@shared/types/entries'
import { launchProcess, run } from '../../core/exec'
import { toNativePath } from '../../core/paths'
import { assertAllowedProtocolTarget } from '../../core/protocols'
import { probeEntry } from './probe'

const AUTOHOTKEY_CANDIDATES = [
  'C:/Program Files/AutoHotkey/v2/AutoHotkey64.exe',
  'C:/Program Files/AutoHotkey/AutoHotkey64.exe',
  'C:/Program Files/AutoHotkey/AutoHotkey.exe',
  'C:/Program Files/AutoHotkey/AutoHotkeyU64.exe'
]

let cachedInterpreter: string | null | undefined

async function resolveAutoHotkey(): Promise<string | null> {
  if (cachedInterpreter !== undefined) return cachedInterpreter

  for (const candidate of AUTOHOTKEY_CANDIDATES) {
    if (fs.existsSync(toNativePath(candidate))) {
      cachedInterpreter = toNativePath(candidate)
      return cachedInterpreter
    }
  }

  const result = await run('reg.exe', [
    'query',
    'HKCR\\AutoHotkeyScript\\Shell\\Open\\Command',
    '/ve'
  ])
  if (result.code === 0) {
    const match = result.stdout.match(/"([^"]+\.exe)"/i)
    if (match && fs.existsSync(match[1])) {
      cachedInterpreter = match[1]
      return cachedInterpreter
    }
  }

  cachedInterpreter = null
  return null
}

function fail(entryId: string, code: LaunchErrorCode, message: string): LaunchResult {
  return { ok: false, entryId, code, message, pid: null }
}

function describe(error: unknown): string {
  if (error instanceof Error) {
    if (error.message === 'spawn-timeout') return '启动超时，未收到进程创建确认'
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT') return '找不到程序文件'
    if (code === 'EACCES') return '没有权限启动该程序'
    return error.message
  }
  return String(error)
}

export async function launchEntry(entry: LaunchEntry): Promise<LaunchResult> {
  const probe = probeEntry(entry)
  if (probe.availability !== 'ok') {
    return fail(
      entry.id,
      probe.availability === 'missing' ? 'missing-target' : 'invalid-target',
      probe.detail ?? '条目不可用'
    )
  }

  try {
    switch (entry.kind) {
      case 'exe': {
        const file = toNativePath(entry.target)
        const cwd = entry.cwd ? toNativePath(entry.cwd) : path.dirname(file)
        const pid = await launchProcess(file, entry.args, { cwd })
        return { ok: true, entryId: entry.id, code: null, message: '已启动', pid }
      }
      case 'shortcut': {
        const error = await shell.openPath(toNativePath(entry.target))
        if (error) return fail(entry.id, 'spawn-failed', error)
        return { ok: true, entryId: entry.id, code: null, message: '已打开快捷方式', pid: null }
      }
      case 'folder': {
        const error = await shell.openPath(toNativePath(entry.target))
        if (error) return fail(entry.id, 'spawn-failed', error)
        return { ok: true, entryId: entry.id, code: null, message: '已打开目录', pid: null }
      }
      case 'ahk': {
        const interpreter = await resolveAutoHotkey()
        if (!interpreter) {
          return fail(entry.id, 'spawn-failed', '未检测到 AutoHotkey，无法执行脚本')
        }
        const script = toNativePath(entry.target)
        const pid = await launchProcess(interpreter, [script, ...entry.args], {
          cwd: entry.cwd ? toNativePath(entry.cwd) : path.dirname(script)
        })
        return { ok: true, entryId: entry.id, code: null, message: '已通过 AutoHotkey 启动', pid }
      }
      case 'protocol': {
        const target = assertAllowedProtocolTarget(entry.target)
        await shell.openExternal(target)
        return { ok: true, entryId: entry.id, code: null, message: '已打开协议', pid: null }
      }
      default:
        return fail(entry.id, 'unsupported-kind', '不支持的启动类型')
    }
  } catch (error) {
    return fail(entry.id, 'spawn-failed', describe(error))
  }
}
