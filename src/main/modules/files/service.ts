import fs from 'node:fs'
import path from 'node:path'
import type { Stats } from 'node:fs'
import {
  app,
  dialog,
  nativeImage,
  shell,
  type BrowserWindow,
  type OpenDialogOptions
} from 'electron'
import { readJson, writeJsonAtomic } from '../../core/store'
import { isAbsoluteCleanPath, isPathInside } from '../../core/paths'
import { shouldUseSystemIcon } from '@shared/filePreview'
import type { SnapshotIssue } from '@shared/types/common'
import type {
  FileDirectoryInfo,
  FileEntryInfo,
  FileKind,
  FileLibraryEntry,
  FileLibraryFile,
  FileLibraryKind,
  FileOpenResult,
  FilePreviewResult,
  FileScanResult,
  FilesState
} from '@shared/types/files'
import { getTypeIcon, initTypeIconCache } from './typeIcons'

const MAX_DIRECTORIES = 20
const MAX_LIBRARY = 50
const MAX_FILES = 4000
const MAX_DEPTH = 6
/** 扫描缓存最多保留 50 个候选；实际显示数量由用户配置决定。 */
const SCAN_CAPACITY = 50
const DEFAULT_RECENT_LIMIT = 8
const STAT_CONCURRENCY = 8
const MAX_ISSUES = 20
const PREVIEW_CACHE_MAX = 100
const PREVIEW_CACHE_VERSION = 2
/** 图片缩略图请求尺寸；按原始比例返回，最大边不超过该值。 */
const THUMBNAIL_SIZE = 512
/** 音乐 / 书架递归发现的限制。 */
const LIBRARY_MAX_DEPTH = 8
const LIBRARY_MAX_FILES = 500
const LIBRARY_STAT_CONCURRENCY = 8

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'appdata',
  '$recycle.bin',
  'system volume information',
  'windows',
  'program files',
  'program files (x86)',
  'programdata',
  'windowsapps'
])

const MUSIC_EXTENSIONS = new Set(['.mp3', '.flac', '.wav', '.aac', '.m4a', '.ogg', '.wma'])
const BOOK_EXTENSIONS = new Set(['.epub', '.pdf', '.mobi', '.azw', '.azw3', '.txt'])

const KIND_EXTENSIONS: Record<Exclude<FileKind, 'other'>, Set<string>> = {
  image: new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg', '.ico']),
  document: new Set([
    '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
    '.txt', '.md', '.csv', '.rtf'
  ]),
  ebook: new Set(['.epub', '.mobi', '.azw', '.azw3']),
  audio: MUSIC_EXTENSIONS,
  video: new Set(['.mp4', '.mkv', '.avi', '.mov', '.wmv', '.webm']),
  archive: new Set(['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2'])
}

let sourcesPath = ''
let cachePath = ''
let directories: string[] = []
let musicPaths: string[] = []
let bookshelfPaths: string[] = []
let lastScan: FileScanResult | null = null
let scanInFlight: Promise<FilesState> | null = null
let getRecentLimit: () => number = () => DEFAULT_RECENT_LIMIT
const libraryInFlight = new Map<FileLibraryKind, Promise<LibraryDiscovery>>()

const previewCache = new Map<string, FilePreviewResult>()

function kindOf(fileName: string): FileKind {
  const ext = path.extname(fileName).toLowerCase()
  for (const [kind, extensions] of Object.entries(KIND_EXTENSIONS)) {
    if (extensions.has(ext)) return kind as FileKind
  }
  return 'other'
}

function normalizeDirectory(value: unknown): string | null {
  if (!isAbsoluteCleanPath(value)) return null
  return path.resolve(value)
}

function samePath(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase()
}

function readPathList(raw: unknown, limit: number): string[] {
  const list = Array.isArray(raw) ? raw : []
  const result: string[] = []
  for (const item of list) {
    const resolved = normalizeDirectory(item)
    if (!resolved) continue
    if (result.some((existing) => samePath(existing, resolved))) continue
    result.push(resolved)
    if (result.length >= limit) break
  }
  return result
}

interface SourcesConfig {
  directories: string[]
  music: string[]
  bookshelf: string[]
}

/** 兼容旧版纯数组格式，以及只有 directories 的 v1 对象。 */
function readSources(raw: unknown): SourcesConfig {
  if (Array.isArray(raw)) {
    return { directories: readPathList(raw, MAX_DIRECTORIES), music: [], bookshelf: [] }
  }
  const record =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    directories: readPathList(record.directories, MAX_DIRECTORIES),
    music: readPathList(record.music, MAX_LIBRARY),
    bookshelf: readPathList(record.bookshelf, MAX_LIBRARY)
  }
}

function normalizeCache(raw: unknown): FileScanResult | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  if (typeof value.scannedAt !== 'string') return null

  const files = Array.isArray(value.files)
    ? value.files
        .filter((item): item is FileEntryInfo => {
          if (!item || typeof item !== 'object') return false
          const file = item as Record<string, unknown>
          return (
            typeof file.name === 'string' &&
            typeof file.path === 'string' &&
            typeof file.sourceDir === 'string' &&
            typeof file.sizeBytes === 'number' &&
            typeof file.modifiedAt === 'string' &&
            typeof file.kind === 'string'
          )
        })
        .slice(0, SCAN_CAPACITY)
    : []

  const issues: SnapshotIssue[] = Array.isArray(value.issues)
    ? value.issues
        .filter((item): item is SnapshotIssue => {
          if (!item || typeof item !== 'object') return false
          const issue = item as Record<string, unknown>
          return (
            typeof issue.source === 'string' &&
            typeof issue.code === 'string' &&
            typeof issue.message === 'string'
          )
        })
        .slice(0, MAX_ISSUES)
    : []

  return {
    scannedAt: value.scannedAt,
    durationMs: typeof value.durationMs === 'number' ? value.durationMs : 0,
    files,
    truncated: value.truncated === true,
    issues
  }
}

export function initFilesService(paths: {
  sourcesPath: string
  cachePath: string
  iconCacheDir?: string
  getRecentLimit?: () => number
}): void {
  sourcesPath = paths.sourcesPath
  cachePath = paths.cachePath
  getRecentLimit = paths.getRecentLimit ?? (() => DEFAULT_RECENT_LIMIT)
  const sources = readSources(readJson<unknown>(sourcesPath, null))
  directories = sources.directories
  musicPaths = sources.music
  bookshelfPaths = sources.bookshelf
  lastScan = normalizeCache(readJson<unknown>(cachePath, null))
  libraryInFlight.clear()
  previewCache.clear()
  initTypeIconCache(paths.iconCacheDir ?? '')
}

function persistSources(): void {
  writeJsonAtomic(sourcesPath, {
    schemaVersion: 2,
    directories,
    music: musicPaths,
    bookshelf: bookshelfPaths
  })
}

function describeDirectory(dir: string): FileDirectoryInfo {
  const name = path.basename(dir) || dir
  try {
    const stat = fs.statSync(dir)
    if (!stat.isDirectory()) {
      return { path: dir, name, exists: false, readable: false, error: '不是目录' }
    }
    try {
      fs.accessSync(dir, fs.constants.R_OK)
    } catch {
      return { path: dir, name, exists: true, readable: false, error: '没有读取权限' }
    }
    return { path: dir, name, exists: true, readable: true, error: null }
  } catch {
    return { path: dir, name, exists: false, readable: false, error: '目录不存在' }
  }
}

function libraryAllowed(kind: FileLibraryKind): Set<string> {
  return kind === 'music' ? MUSIC_EXTENSIONS : BOOK_EXTENSIONS
}

function describeLibraryEntry(entryPath: string, kind: FileLibraryKind): FileLibraryEntry {
  const name = path.basename(entryPath) || entryPath
  try {
    const stat = fs.statSync(entryPath)
    const isDirectory = stat.isDirectory()
    let error: string | null = null

    if (!isDirectory && !libraryAllowed(kind).has(path.extname(name).toLowerCase())) {
      error = kind === 'music' ? '不支持的音频格式' : '不支持的电子书格式'
    }
    if (!error) {
      try {
        fs.accessSync(entryPath, fs.constants.R_OK)
      } catch {
        error = '没有读取权限'
      }
    }

    return {
      path: entryPath,
      name,
      isDirectory,
      exists: true,
      readable: error === null,
      modifiedAt: isDirectory ? null : stat.mtime.toISOString(),
      kind: isDirectory ? null : kindOf(name),
      error
    }
  } catch {
    return {
      path: entryPath,
      name,
      isDirectory: false,
      exists: false,
      readable: false,
      modifiedAt: null,
      kind: null,
      error: '路径不存在'
    }
  }
}

function libraryPaths(kind: FileLibraryKind): string[] {
  return kind === 'music' ? musicPaths : bookshelfPaths
}

function setLibraryPaths(kind: FileLibraryKind, next: string[]): void {
  if (kind === 'music') {
    musicPaths = next
  } else {
    bookshelfPaths = next
  }
  // 路径变化后不复用旧的发现结果。
  libraryInFlight.delete(kind)
}

interface LibraryCandidate {
  name: string
  path: string
  sourcePath: string
}

interface LibraryDiscovery {
  sources: FileLibraryEntry[]
  files: FileLibraryFile[]
  issues: SnapshotIssue[]
  truncated: boolean
}

async function walkLibrarySource(
  root: string,
  allowed: Set<string>,
  candidates: LibraryCandidate[],
  seen: Set<string>,
  pushIssue: (code: string, message: string) => void,
  markTruncated: () => void
): Promise<void> {
  const stack: Array<{ dir: string; depth: number }> = [{ dir: root, depth: 0 }]

  while (stack.length > 0) {
    const current = stack.pop()
    if (!current) break

    let entries
    try {
      entries = await fs.promises.readdir(current.dir, { withFileTypes: true })
    } catch (error) {
      pushIssue(
        'read-failed',
        `${current.dir}：${error instanceof Error ? error.message : String(error)}`
      )
      continue
    }

    for (const entry of entries) {
      // 符号链接与 junction 一律跳过，避免越出用户登记范围。
      if (entry.isSymbolicLink()) continue

      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name.toLowerCase())) continue
        if (current.depth >= LIBRARY_MAX_DEPTH) {
          markTruncated()
          continue
        }
        stack.push({ dir: path.join(current.dir, entry.name), depth: current.depth + 1 })
        continue
      }

      if (!entry.isFile()) continue
      if (!allowed.has(path.extname(entry.name).toLowerCase())) continue

      if (candidates.length >= LIBRARY_MAX_FILES) {
        markTruncated()
        continue
      }

      const fullPath = path.join(current.dir, entry.name)
      const key = fullPath.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      candidates.push({ name: entry.name, path: fullPath, sourcePath: root })
    }
  }
}

async function statLibraryCandidates(
  candidates: LibraryCandidate[]
): Promise<FileLibraryFile[]> {
  const results: FileLibraryFile[] = []
  let cursor = 0

  const workers = Array.from({ length: LIBRARY_STAT_CONCURRENCY }, async () => {
    while (true) {
      const index = cursor
      cursor += 1
      if (index >= candidates.length) return
      const candidate = candidates[index]
      try {
        const stat = await fs.promises.stat(candidate.path)
        if (!stat.isFile()) continue
        results.push({
          name: candidate.name,
          path: candidate.path,
          sourcePath: candidate.sourcePath,
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
          kind: kindOf(candidate.name)
        })
      } catch {
        // 单个文件读取失败时跳过，不影响其他结果。
      }
    }
  })
  await Promise.all(workers)
  results.sort(compareByModified)
  return results
}

async function discoverLibraryInternal(kind: FileLibraryKind): Promise<LibraryDiscovery> {
  const allowed = libraryAllowed(kind)
  const sources = libraryPaths(kind).map((entry) => describeLibraryEntry(entry, kind))
  const issues: SnapshotIssue[] = []
  const candidates: LibraryCandidate[] = []
  const seen = new Set<string>()
  let truncated = false

  const pushIssue = (code: string, message: string): void => {
    if (issues.length < MAX_ISSUES) {
      issues.push({ source: 'files', code, message })
    }
  }
  const markTruncated = (): void => {
    truncated = true
  }

  for (const source of sources) {
    if (!source.exists) {
      pushIssue('missing-path', `${source.path}：${source.error ?? '路径不存在'}`)
      continue
    }
    if (source.error) {
      pushIssue(
        source.isDirectory ? 'permission-denied' : 'unsupported-format',
        `${source.path}：${source.error}`
      )
      continue
    }

    if (!source.isDirectory) {
      const key = source.path.toLowerCase()
      if (candidates.length >= LIBRARY_MAX_FILES) {
        truncated = true
        continue
      }
      if (seen.has(key)) continue
      seen.add(key)
      candidates.push({ name: source.name, path: source.path, sourcePath: source.path })
      continue
    }

    await walkLibrarySource(source.path, allowed, candidates, seen, pushIssue, markTruncated)
  }

  if (truncated) {
    pushIssue(
      'truncated',
      `${kind === 'music' ? '音乐' : '书架'}：已达到发现上限（最多 ${LIBRARY_MAX_FILES} 个文件 / 深度 ${LIBRARY_MAX_DEPTH}）`
    )
  }

  const files = await statLibraryCandidates(candidates)
  return {
    sources,
    files: files.slice(0, LIBRARY_MAX_FILES),
    issues: issues.slice(0, MAX_ISSUES),
    truncated
  }
}

/** 同一列表的并发读取共享一次遍历，避免重复扫描。 */
function discoverLibrary(kind: FileLibraryKind): Promise<LibraryDiscovery> {
  const existing = libraryInFlight.get(kind)
  if (existing) return existing

  const request = discoverLibraryInternal(kind).finally(() => {
    libraryInFlight.delete(kind)
  })
  libraryInFlight.set(kind, request)
  return request
}

export async function getFilesState(): Promise<FilesState> {
  const [music, bookshelf] = await Promise.all([
    discoverLibrary('music'),
    discoverLibrary('bookshelf')
  ])

  const limit = Math.min(SCAN_CAPACITY, Math.max(1, Math.round(getRecentLimit())))
  return {
    directories: directories.map(describeDirectory),
    lastScan: lastScan
      ? { ...lastScan, files: lastScan.files.slice(0, limit) }
      : null,
    music: music.sources,
    bookshelf: bookshelf.sources,
    musicFiles: music.files,
    bookshelfFiles: bookshelf.files,
    libraryIssues: [...music.issues, ...bookshelf.issues].slice(0, MAX_ISSUES)
  }
}

export async function pickDirectory(parent: BrowserWindow | null): Promise<string | null> {
  const options = {
    title: '选择要扫描的目录',
    properties: ['openDirectory' as const]
  }
  const result = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
}

export async function addDirectory(raw: unknown): Promise<FilesState> {
  const dir = normalizeDirectory(raw)
  if (!dir) throw new Error('目录路径无效')

  if (directories.some((existing) => samePath(existing, dir))) {
    throw new Error('该目录已配置')
  }
  if (
    directories.some(
      (existing) => isPathInside(dir, existing) || isPathInside(existing, dir)
    )
  ) {
    throw new Error('该目录与已配置目录重叠')
  }
  if (directories.length >= MAX_DIRECTORIES) {
    throw new Error(`最多配置 ${MAX_DIRECTORIES} 个目录`)
  }

  const info = describeDirectory(dir)
  if (!info.exists) throw new Error(info.error ?? '目录不存在')
  if (!info.readable) throw new Error(info.error ?? '没有读取权限')

  directories.push(dir)
  persistSources()
  return getFilesState()
}

export async function removeDirectory(raw: unknown): Promise<FilesState> {
  const dir = normalizeDirectory(raw)
  if (!dir) throw new Error('目录路径无效')
  const next = directories.filter((existing) => !samePath(existing, dir))
  if (next.length === directories.length) throw new Error('该目录未配置')
  directories = next
  persistSources()
  return getFilesState()
}

/* ---------- 书架 / 音乐（手动路径 + 递归发现） ---------- */

function parseLibraryKind(raw: unknown): FileLibraryKind {
  if (raw === 'music' || raw === 'bookshelf') return raw
  throw new Error('无效的列表类型')
}

export async function pickLibraryPaths(parent: BrowserWindow | null): Promise<string[]> {
  const options: OpenDialogOptions = {
    title: '添加文件或文件夹',
    properties: ['openFile', 'openDirectory', 'multiSelections']
  }
  const result = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options)
  return result.canceled ? [] : result.filePaths
}

export async function addLibraryEntries(
  kindRaw: unknown,
  raws: unknown
): Promise<FilesState> {
  const kind = parseLibraryKind(kindRaw)
  if (!Array.isArray(raws) || raws.length === 0) throw new Error('没有选择文件或文件夹')

  const current = libraryPaths(kind)
  const next = [...current]

  for (const raw of raws) {
    const target = normalizeDirectory(raw)
    if (!target) throw new Error('路径无效')

    const info = describeLibraryEntry(target, kind)
    if (!info.exists) throw new Error(`路径不存在：${target}`)
    if (info.error) throw new Error(`${info.error}：${target}`)

    if (next.some((existing) => samePath(existing, target))) continue
    next.push(target)
    if (next.length > MAX_LIBRARY) throw new Error(`最多添加 ${MAX_LIBRARY} 项`)
  }

  setLibraryPaths(kind, next)
  persistSources()
  return getFilesState()
}

export async function removeLibraryEntry(
  kindRaw: unknown,
  raw: unknown
): Promise<FilesState> {
  const kind = parseLibraryKind(kindRaw)
  const target = normalizeDirectory(raw)
  if (!target) throw new Error('路径无效')
  const current = libraryPaths(kind)
  const next = current.filter((existing) => !samePath(existing, target))
  if (next.length === current.length) throw new Error('该路径不在列表中')
  setLibraryPaths(kind, next)
  persistSources()
  return getFilesState()
}

/* ---------- 打开 / 预览（路径校验） ---------- */

/** 只允许访问已配置扫描目录内的路径，或书架/音乐中登记的文件与文件夹。 */
function isAllowedPath(target: string): boolean {
  if (directories.some((dir) => isPathInside(target, dir))) return true

  for (const entry of [...musicPaths, ...bookshelfPaths]) {
    if (samePath(entry, target)) return true
    try {
      if (fs.statSync(entry).isDirectory() && isPathInside(target, entry)) return true
    } catch {
      // 失效的登记项不构成授权范围。
    }
  }
  return false
}

function resolveAllowedPath(raw: unknown): string {
  const target = normalizeDirectory(raw)
  if (!target) throw new Error('路径无效')
  if (!isAllowedPath(target)) throw new Error('路径不在允许范围内')
  return target
}

export async function openFile(raw: unknown): Promise<FileOpenResult> {
  try {
    const target = resolveAllowedPath(raw)
    try {
      await fs.promises.access(target)
    } catch {
      return { ok: false, message: '文件不存在或无法访问' }
    }
    const error = await shell.openPath(target)
    return error ? { ok: false, message: error } : { ok: true, message: null }
  } catch (cause) {
    return { ok: false, message: cause instanceof Error ? cause.message : String(cause) }
  }
}

export async function revealFile(raw: unknown): Promise<FileOpenResult> {
  try {
    const target = resolveAllowedPath(raw)
    if (!fs.existsSync(target)) return { ok: false, message: '文件不存在' }
    shell.showItemInFolder(target)
    return { ok: true, message: null }
  } catch (cause) {
    return { ok: false, message: cause instanceof Error ? cause.message : String(cause) }
  }
}

/** 图片走 512px 缩略图；非图片优先用 256px jumbo 类型图标，绝不放大 32px 小图标。 */
async function buildPreview(target: string, stat: Stats): Promise<FilePreviewResult> {
  if (stat.isDirectory()) {
    return { dataUrl: null, kind: null, width: 0, height: 0, lowRes: false }
  }

  const extension = path.extname(target).toLowerCase()

  if (kindOf(path.basename(target)) === 'image') {
    try {
      const thumbnail = await nativeImage.createThumbnailFromPath(target, {
        width: THUMBNAIL_SIZE,
        height: THUMBNAIL_SIZE
      })
      if (!thumbnail.isEmpty()) {
        const size = thumbnail.getSize()
        return {
          dataUrl: thumbnail.toDataURL(),
          kind: 'image',
          width: size.width,
          height: size.height,
          lowRes: false
        }
      }
    } catch {
      // 缩略图失败时回退到文件类型图标。
    }
  }

  const typeIcon = await getTypeIcon(extension)
  if (typeIcon) {
    return {
      dataUrl: typeIcon.dataUrl,
      kind: 'icon',
      width: typeIcon.width,
      height: typeIcon.height,
      lowRes: false
    }
  }

  try {
    const icon = await app.getFileIcon(target, { size: 'large' })
    if (!icon.isEmpty()) {
      const size = icon.getSize()
      if (shouldUseSystemIcon(size.width, size.height)) {
        return {
          dataUrl: icon.toDataURL(),
          kind: 'icon',
          width: size.width,
          height: size.height,
          lowRes: false
        }
      }
      return {
        dataUrl: null,
        kind: 'icon',
        width: size.width,
        height: size.height,
        lowRes: true
      }
    }
  } catch {
    // 系统图标不可用时由渲染层使用矢量图标。
  }

  return { dataUrl: null, kind: 'icon', width: 0, height: 0, lowRes: false }
}

export async function previewFile(raw: unknown): Promise<FilePreviewResult> {
  let target: string
  try {
    target = resolveAllowedPath(raw)
  } catch {
    return { dataUrl: null, kind: null, width: 0, height: 0, lowRes: false }
  }

  try {
    const stat = await fs.promises.stat(target)
    const cacheKey = `${PREVIEW_CACHE_VERSION}|${target}|${stat.mtimeMs}|${stat.size}`
    const cached = previewCache.get(cacheKey)
    if (cached) return cached

    const result = await buildPreview(target, stat)
    if (previewCache.size >= PREVIEW_CACHE_MAX) {
      const first = previewCache.keys().next().value
      if (first) previewCache.delete(first)
    }
    previewCache.set(cacheKey, result)
    return result
  } catch {
    return { dataUrl: null, kind: null, width: 0, height: 0, lowRes: false }
  }
}

interface CollectedFile {
  name: string
  path: string
  sourceDir: string
}

async function walkDirectory(root: string): Promise<{
  files: CollectedFile[]
  truncated: boolean
  issues: SnapshotIssue[]
}> {
  const files: CollectedFile[] = []
  const issues: SnapshotIssue[] = []
  let truncated = false
  const stack: Array<{ dir: string; depth: number }> = [{ dir: root, depth: 0 }]

  while (stack.length > 0) {
    const current = stack.pop()
    if (!current) break

    let entries
    try {
      entries = await fs.promises.readdir(current.dir, { withFileTypes: true })
    } catch (error) {
      if (issues.length < MAX_ISSUES) {
        issues.push({
          source: 'files',
          code: 'read-failed',
          message: `${current.dir}：${
            error instanceof Error ? error.message : String(error)
          }`
        })
      }
      continue
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name.toLowerCase())) continue
        if (current.depth >= MAX_DEPTH) {
          truncated = true
          continue
        }
        stack.push({ dir: path.join(current.dir, entry.name), depth: current.depth + 1 })
      } else if (entry.isFile()) {
        if (files.length >= MAX_FILES) {
          truncated = true
          continue
        }
        files.push({
          name: entry.name,
          path: path.join(current.dir, entry.name),
          sourceDir: root
        })
      }
    }
  }

  return { files, truncated, issues }
}

/** 修改时间降序；时间相同时按路径升序，保证结果顺序稳定。 */
function compareByModified(
  left: { modifiedAt: string; path: string },
  right: { modifiedAt: string; path: string }
): number {
  if (left.modifiedAt !== right.modifiedAt) {
    return left.modifiedAt < right.modifiedAt ? 1 : -1
  }
  const leftPath = left.path.toLowerCase()
  const rightPath = right.path.toLowerCase()
  if (leftPath !== rightPath) return leftPath < rightPath ? -1 : 1
  if (left.path === right.path) return 0
  return left.path < right.path ? -1 : 1
}

/** 维护容量为 SCAN_CAPACITY 的有序候选列表（小规模 Top-K，不保存全部文件结果）。 */
function keepTopRecent(top: FileEntryInfo[], entry: FileEntryInfo): void {
  if (top.length < SCAN_CAPACITY) {
    top.push(entry)
    top.sort(compareByModified)
    return
  }
  const last = top[top.length - 1]
  if (compareByModified(entry, last) < 0) {
    top[top.length - 1] = entry
    top.sort(compareByModified)
  }
}

async function runScan(): Promise<FilesState> {
  const started = Date.now()
  const issues: SnapshotIssue[] = []
  const collected: CollectedFile[] = []
  let truncated = false
  let readDirectories = 0

  for (const dir of directories) {
    const info = describeDirectory(dir)
    if (!info.exists || !info.readable) {
      issues.push({
        source: 'files',
        code: info.exists ? 'permission-denied' : 'missing-path',
        message: `${dir}：${info.error ?? '不可用'}`
      })
      continue
    }
    readDirectories += 1
    const walked = await walkDirectory(dir)
    collected.push(...walked.files)
    truncated = truncated || walked.truncated
    issues.push(...walked.issues)
  }

  // 没有任何可读取目录时视为扫描失败：保留上一次结果，不覆盖缓存。
  if (readDirectories === 0) {
    throw new Error(issues[0]?.message ?? '没有可读取的目录')
  }

  const results: FileEntryInfo[] = []
  let cursor = 0
  const workers = Array.from({ length: STAT_CONCURRENCY }, async () => {
    while (true) {
      const index = cursor
      cursor += 1
      if (index >= collected.length) return
      const file = collected[index]
      try {
        const stat = await fs.promises.stat(file.path)
        if (!stat.isFile()) continue
        keepTopRecent(results, {
          name: file.name,
          path: file.path,
          sourceDir: file.sourceDir,
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
          kind: kindOf(file.name)
        })
      } catch {
        // 单个文件读取失败时跳过，不影响整体结果。
      }
    }
  })
  await Promise.all(workers)

  lastScan = {
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    files: results.slice(0, SCAN_CAPACITY),
    truncated,
    issues: issues.slice(0, MAX_ISSUES)
  }

  try {
    writeJsonAtomic(cachePath, lastScan)
  } catch {
    // 缓存写入失败不影响本次结果。
  }

  return getFilesState()
}

export async function scanFiles(): Promise<FilesState> {
  if (directories.length === 0) throw new Error('请先添加要扫描的目录')
  if (scanInFlight) return scanInFlight

  scanInFlight = runScan()
  try {
    return await scanInFlight
  } finally {
    scanInFlight = null
  }
}

export const filesService = {
  get: () => getFilesState(),
  pickDirectory: (parent: BrowserWindow | null) => pickDirectory(parent),
  addDirectory: (raw: unknown) => addDirectory(raw),
  removeDirectory: (raw: unknown) => removeDirectory(raw),
  scan: () => scanFiles(),
  pickLibraryPaths: (parent: BrowserWindow | null) => pickLibraryPaths(parent),
  addLibraryEntries: (kind: unknown, paths: unknown) => addLibraryEntries(kind, paths),
  removeLibraryEntry: (kind: unknown, path: unknown) => removeLibraryEntry(kind, path),
  openFile: (raw: unknown) => openFile(raw),
  revealFile: (raw: unknown) => revealFile(raw),
  previewFile: (raw: unknown) => previewFile(raw)
}
