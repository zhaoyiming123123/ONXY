import fs from 'node:fs'
import path from 'node:path'
import { run } from '../../core/exec'
import { getScriptPath } from '../../core/scripts'
import { MIN_ICON_EDGE } from '@shared/filePreview'

/**
 * Windows 文件类型图标缓存。
 *
 * Electron 的 `app.getFileIcon(..., { size: 'large' })` 在 Windows 上只返回
 * 32×32（实测），直接铺满磁贴会严重模糊。这里用一次 PowerShell 批处理调用
 * `SHGetImageList(SHIL_JUMBO)` 提取 256×256 图标，按扩展名缓存为 PNG；
 * 之后每次预览只读本地 PNG，不再启动子进程。
 */

const CACHE_VERSION = 1
const EXTENSIONS = [
  '.mp3', '.flac', '.wav', '.aac', '.m4a', '.ogg', '.wma',
  '.pdf', '.epub', '.mobi', '.azw', '.azw3', '.txt',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.md', '.rtf', '.csv', '.json', '.log', '.ini',
  '.mp4', '.mkv', '.avi', '.mov', '.wmv', '.webm',
  '.zip', '.rar', '.7z', '.tar', '.gz', '.bz2',
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg'
] as const

interface IconManifestEntry {
  width: number
  height: number
  file: string
}

interface IconManifest {
  version: number
  requested?: string[]
  icons?: Record<string, IconManifestEntry>
  errors?: Array<{ extension: string; error: string }>
}

export interface TypeIconAsset {
  dataUrl: string
  width: number
  height: number
}

let cacheDir = ''
let manifest: IconManifest | null = null
let generation: Promise<void> | null = null
let generationFailed = false
const assetCache = new Map<string, TypeIconAsset | null>()

export function initTypeIconCache(directory: string): void {
  cacheDir = directory
  manifest = null
  generation = null
  generationFailed = false
  assetCache.clear()
}

function isComplete(value: IconManifest | null): boolean {
  if (!value || value.version !== CACHE_VERSION) return false
  if (!value.icons || typeof value.icons !== 'object') return false
  if (!Array.isArray(value.requested)) return false
  return EXTENSIONS.every((extension) => value.requested?.includes(extension))
}

async function readManifest(): Promise<IconManifest | null> {
  if (!cacheDir) return null
  try {
    const raw = await fs.promises.readFile(path.join(cacheDir, 'manifest.json'), 'utf8')
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, '')) as IconManifest
    return isComplete(parsed) ? parsed : null
  } catch {
    return null
  }
}

async function runGenerator(): Promise<void> {
  const script = getScriptPath('file-icons.ps1')
  const result = await run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      script,
      '-OutputDir',
      cacheDir,
      '-Extensions',
      EXTENSIONS.join(',')
    ],
    { timeoutMs: 20000, maxBuffer: 8 * 1024 * 1024 }
  )
  if (result.code !== 0) {
    throw new Error(result.stderr.trim() || 'icon-generation-failed')
  }
}

async function ensureManifest(): Promise<void> {
  if (!cacheDir || manifest || generationFailed) return
  const existing = await readManifest()
  if (existing) {
    manifest = existing
    return
  }
  if (generation) {
    await generation
    return
  }

  generation = (async () => {
    try {
      await runGenerator()
      manifest = (await readManifest()) ?? { version: CACHE_VERSION, icons: {} }
    } catch {
      generationFailed = true
      manifest = { version: CACHE_VERSION, icons: {} }
    }
  })()

  try {
    await generation
  } finally {
    generation = null
  }
}

/** 返回指定扩展名的高分辨率类型图标；分辨率不足或生成失败时返回 null。 */
export async function getTypeIcon(extension: string): Promise<TypeIconAsset | null> {
  if (!cacheDir) return null
  const key = extension.toLowerCase()
  if (assetCache.has(key)) return assetCache.get(key) ?? null

  await ensureManifest()

  const entry = manifest?.icons?.[key]
  if (
    !entry ||
    typeof entry.width !== 'number' ||
    typeof entry.height !== 'number' ||
    Math.min(entry.width, entry.height) < MIN_ICON_EDGE ||
    typeof entry.file !== 'string' ||
    path.basename(entry.file) !== entry.file ||
    !entry.file.toLowerCase().endsWith('.png')
  ) {
    assetCache.set(key, null)
    return null
  }

  try {
    const bytes = await fs.promises.readFile(path.join(cacheDir, entry.file))
    const asset: TypeIconAsset = {
      dataUrl: `data:image/png;base64,${bytes.toString('base64')}`,
      width: entry.width,
      height: entry.height
    }
    assetCache.set(key, asset)
    return asset
  } catch {
    assetCache.set(key, null)
    return null
  }
}
