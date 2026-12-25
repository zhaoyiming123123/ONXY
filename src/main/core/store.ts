import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/**
 * 读取 JSON。文件不存在时返回 fallback；解析失败时把损坏文件隔离，
 * 由调用方决定是否从备份恢复。
 */
export function readJson<T>(
  filePath: string,
  fallback: T,
  onCorrupt?: (error: unknown, quarantinePath: string) => void
): T {
  try {
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^﻿/, '')
    return JSON.parse(raw) as T
  } catch (error) {
    if (fs.existsSync(filePath)) {
      const quarantinePath = `${filePath}.corrupt-${Date.now()}`
      try {
        fs.renameSync(filePath, quarantinePath)
        onCorrupt?.(error, quarantinePath)
      } catch {
        // If quarantine fails, still return the fallback.
      }
    }
    return fallback
  }
}

/** 原子写入：同目录临时文件 + rename；Windows 下 rename 覆盖失败时重试一次。 */
export function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath)
  fs.mkdirSync(dir, { recursive: true })
  const tempPath = path.join(dir, `.${path.basename(filePath)}.${randomUUID()}.tmp`)
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8')

  try {
    fs.renameSync(tempPath, filePath)
  } catch {
    try {
      fs.rmSync(filePath, { force: true })
    } catch {
      // Ignore and let the second rename surface the real error.
    }
    fs.renameSync(tempPath, filePath)
  }
}

/** 启动备份：保留最近 keep 份。 */
export function backupFile(filePath: string, backupDir: string, keep = 5): void {
  if (!fs.existsSync(filePath)) return

  fs.mkdirSync(backupDir, { recursive: true })
  const base = path.basename(filePath, path.extname(filePath))
  const ext = path.extname(filePath)
  const target = path.join(backupDir, `${base}-${new Date().toISOString().replace(/[:.]/g, '-')}${ext}`)

  try {
    fs.copyFileSync(filePath, target)
  } catch {
    return
  }

  const prefix = `${base}-`
  const backups = fs
    .readdirSync(backupDir)
    .filter((name) => name.startsWith(prefix) && name.endsWith(ext))
    .sort()

  for (const old of backups.slice(0, Math.max(0, backups.length - keep))) {
    try {
      fs.rmSync(path.join(backupDir, old), { force: true })
    } catch {
      // Ignore cleanup failures.
    }
  }
}
