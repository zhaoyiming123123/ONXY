import { useEffect, useState } from 'react'
import {
  Archive,
  BookOpen,
  File,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  Music
} from 'lucide-react'
import type { FileKind, FilePreviewResult } from '@shared/types/files'
import { iconCssSize } from '@shared/filePreview'
import styles from './FilePreview.module.css'

/**
 * 文件缩略图 / 类型图标。
 * - 图片：主进程返回 512px 缩略图，磁贴按原始比例填充（cover，不拉伸）。
 * - 类型图标：优先使用 256px 系统 jumbo 图标，按设备像素比控制 CSS 尺寸；
 *   低分辨率（如 32×32）系统图标不返回 data URL，由矢量图标替代。
 */

const EMPTY_PREVIEW: FilePreviewResult = {
  dataUrl: null,
  kind: null,
  width: 0,
  height: 0,
  lowRes: false
}

const MAX_PREVIEW_CACHE = 120
const previewCache = new Map<string, FilePreviewResult>()
const previewRequests = new Map<string, Promise<FilePreviewResult>>()

function cacheKey(path: string, version: string): string {
  return `${path}|${version}`
}

function remember(key: string, value: FilePreviewResult): void {
  if (previewCache.size >= MAX_PREVIEW_CACHE) {
    const first = previewCache.keys().next().value
    if (first) previewCache.delete(first)
  }
  previewCache.set(key, value)
}

function requestPreview(path: string, version: string): Promise<FilePreviewResult> {
  const key = cacheKey(path, version)
  const cached = previewCache.get(key)
  if (cached) return Promise.resolve(cached)

  const pending = previewRequests.get(key)
  if (pending) return pending

  const request = window.nenux.files
    .preview(path)
    .then((result) => {
      remember(key, result)
      return result
    })
    .catch(() => {
      remember(key, EMPTY_PREVIEW)
      return EMPTY_PREVIEW
    })
    .finally(() => {
      previewRequests.delete(key)
    })
  previewRequests.set(key, request)
  return request
}

function fallbackIcon(kind: FileKind | undefined, folder: boolean) {
  if (folder) return Folder
  switch (kind) {
    case 'audio':
      return Music
    case 'document':
      return FileText
    case 'ebook':
      return BookOpen
    case 'image':
      return ImageIcon
    case 'video':
      return Film
    case 'archive':
      return Archive
    default:
      return File
  }
}

interface FilePreviewProps {
  path: string
  version?: string
  fallback?: 'file' | 'folder'
  fallbackKind?: FileKind
  alt?: string
}

export function FilePreview({
  path,
  version = '',
  fallback = 'file',
  fallbackKind,
  alt = ''
}: FilePreviewProps) {
  const [preview, setPreview] = useState<FilePreviewResult>(
    () => previewCache.get(cacheKey(path, version)) ?? EMPTY_PREVIEW
  )

  useEffect(() => {
    const key = cacheKey(path, version)
    const cached = previewCache.get(key)
    if (cached) {
      setPreview(cached)
      return
    }

    let cancelled = false
    setPreview(EMPTY_PREVIEW)
    void requestPreview(path, version).then((value) => {
      if (!cancelled) setPreview(value)
    })
    return () => {
      cancelled = true
    }
  }, [path, version])

  if (preview.kind === 'image' && preview.dataUrl) {
    return (
      <img
        className={styles.image}
        src={preview.dataUrl}
        alt={alt}
        draggable={false}
        decoding="async"
      />
    )
  }

  if (preview.kind === 'icon' && preview.dataUrl && !preview.lowRes) {
    const devicePixelRatio = window.devicePixelRatio || 1
    const size = iconCssSize(preview.width, preview.height, devicePixelRatio)
    return (
      <span className={styles.iconStage}>
        <img
          className={styles.typeIcon}
          src={preview.dataUrl}
          alt={alt}
          draggable={false}
          style={{ width: size, height: size }}
        />
      </span>
    )
  }

  const Icon = fallbackIcon(fallbackKind, fallback === 'folder')
  return (
    <span className={styles.fallback}>
      <Icon size={44} strokeWidth={1.35} aria-hidden="true" />
    </span>
  )
}
