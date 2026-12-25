import type { SnapshotIssue } from './common'

export type FileKind =
  | 'image'
  | 'document'
  | 'ebook'
  | 'audio'
  | 'video'
  | 'archive'
  | 'other'

export interface FileEntryInfo {
  name: string
  path: string
  /** 该文件所属的已配置目录。 */
  sourceDir: string
  sizeBytes: number
  modifiedAt: string
  kind: FileKind
}

export interface FileDirectoryInfo {
  path: string
  name: string
  exists: boolean
  readable: boolean
  error: string | null
}

export interface FileScanResult {
  scannedAt: string
  durationMs: number
  files: FileEntryInfo[]
  /** 达到深度或数量上限时为 true。 */
  truncated: boolean
  issues: SnapshotIssue[]
}

/** 书架 / 音乐：用户手动添加的文件或文件夹（登记来源），持久化，不参与全局扫描。 */
export interface FileLibraryEntry {
  path: string
  name: string
  isDirectory: boolean
  exists: boolean
  readable: boolean
  /** 文件最后修改时间；文件夹或失效项为 null。 */
  modifiedAt: string | null
  kind: FileKind | null
  /** 路径失效、无权限或格式不属于该列表时的可读原因。 */
  error: string | null
}

/** 书架 / 音乐中实际发现的文件（来自登记的单个文件或文件夹内部）。 */
export interface FileLibraryFile {
  name: string
  path: string
  /** 该文件来自哪个已登记的文件或文件夹。 */
  sourcePath: string
  sizeBytes: number
  modifiedAt: string
  kind: FileKind
}

export type FileLibraryKind = 'music' | 'bookshelf'

export interface FilesState {
  directories: FileDirectoryInfo[]
  lastScan: FileScanResult | null
  /** 已登记的来源路径（用于管理与移除）。 */
  music: FileLibraryEntry[]
  bookshelf: FileLibraryEntry[]
  /** 音乐 / 书架中实际发现的文件（已按格式过滤、递归发现、去重）。 */
  musicFiles: FileLibraryFile[]
  bookshelfFiles: FileLibraryFile[]
  /** 音乐 / 书架发现过程中的不可访问提示。 */
  libraryIssues: SnapshotIssue[]
}

export interface FilePreviewResult {
  dataUrl: string | null
  /** image = 图片缩略图；icon = 文件类型图标。 */
  kind: 'image' | 'icon' | null
  /** 返回资源的实际像素尺寸；未知时为 0。 */
  width: number
  height: number
  /** 系统图标分辨率不足时置 true，渲染层应改用矢量图标而不是放大。 */
  lowRes: boolean
}

export interface FileOpenResult {
  ok: boolean
  message: string | null
}
