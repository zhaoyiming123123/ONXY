import fs from 'node:fs'
import path from 'node:path'
import { dialog, type BrowserWindow } from 'electron'
import type { BackgroundState } from '@shared/types/background'

const MAX_BYTES = 25 * 1024 * 1024

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp'
}

interface CacheEntry {
  path: string
  mtimeMs: number
  size: number
  dataUrl: string
}

let cache: CacheEntry | null = null

function failure(filePath: string, error: string): BackgroundState {
  return { path: filePath, dataUrl: null, error }
}

/**
 * 读取背景图片为 data URL；按「路径 + mtime + 大小」缓存，
 * 同一张图只在首次进入或文件变化时读取。
 */
export async function readBackground(filePath: string | null): Promise<BackgroundState> {
  if (!filePath) {
    cache = null
    return { path: null, dataUrl: null, error: null }
  }

  const mime = MIME_BY_EXT[path.extname(filePath).toLowerCase()]
  if (!mime) return failure(filePath, '不支持的图片格式')

  try {
    const stat = await fs.promises.stat(filePath)
    if (!stat.isFile()) return failure(filePath, '背景图片不存在')
    if (stat.size > MAX_BYTES) return failure(filePath, '图片超过 25 MB')

    if (
      cache &&
      cache.path === filePath &&
      cache.mtimeMs === stat.mtimeMs &&
      cache.size === stat.size
    ) {
      return { path: filePath, dataUrl: cache.dataUrl, error: null }
    }

    const buffer = await fs.promises.readFile(filePath)
    const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`
    cache = { path: filePath, mtimeMs: stat.mtimeMs, size: stat.size, dataUrl }
    return { path: filePath, dataUrl, error: null }
  } catch {
    return failure(filePath, '读取背景图片失败')
  }
}

export async function pickBackground(parent: BrowserWindow | null): Promise<string | null> {
  const options = {
    title: '选择背景图片',
    properties: ['openFile' as const],
    filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }]
  }

  const result = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options)

  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
}
