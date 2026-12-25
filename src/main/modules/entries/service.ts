import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { dialog, nativeImage } from 'electron'
import type {
  EntriesPayload,
  ImagePickResult,
  LaunchChainResult,
  LaunchEntry,
  LaunchEntryInput,
  LaunchEntryView,
  LaunchPreferences,
  LaunchResult,
  LaunchStepResult
} from '@shared/types/entries'
import type { SnapshotIssue } from '@shared/types/common'
import { isPathInside } from '../../core/paths'
import { backupFile } from '../../core/store'
import { resolveLaunchChain } from './chain'
import { launchEntry } from './launcher'
import { probeEntry } from './probe'
import { loadEntriesFile, saveEntriesFile, type EntriesFile } from './store'
import {
  clearWorkScanHistory,
  getWorkScanHistory,
  initWorkScanHistory,
  scanWorkTools,
  WORK_ROOT
} from './workScan'
import type { WorkScanMode } from '@shared/types/workScan'
import type { WorkScanResult } from '@shared/types/workScan'
import {
  assertEntryConsistent,
  sanitizeChainRequest,
  sanitizeEntryId,
  sanitizeEntryInput,
  sanitizePreferencesPatch
} from './validate'

const RECENT_WINDOW_MS = 10_000

let entriesPath = ''
let backupsDir = ''
let file: EntriesFile | null = null
let loadedAt = ''
let loadIssues: SnapshotIssue[] = []

const activeChains = new Map<string, AbortController>()
const inFlight = new Map<string, Promise<LaunchResult>>()
const recentLaunchAt = new Map<string, number>()

function now(): string {
  return new Date().toISOString()
}

function persist(): void {
  if (!file) return
  file.updatedAt = now()
  saveEntriesFile(entriesPath, file)
  loadedAt = file.updatedAt
}

function persistQuiet(): void {
  try {
    persist()
  } catch {
    // 启动成功不应因为落盘失败而报错；下次编辑会重试。
  }
}

const BACKGROUND_WIDTH = 360
const BACKGROUND_HEIGHT = 480
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp'])
const backgroundCache = new Map<string, { mtimeMs: number; dataUrl: string }>()

function backgroundDir(): string {
  return path.join(path.dirname(entriesPath), 'entry-backgrounds')
}

function readBackgroundDataUrl(entry: LaunchEntry): string | null {
  if (!entry.background) return null

  if (!isPathInside(entry.background, backgroundDir())) {
    return null
  }

  try {
    const stat = fs.statSync(entry.background)
    const cached = backgroundCache.get(entry.background)
    if (cached && cached.mtimeMs === stat.mtimeMs) return cached.dataUrl

    const image = nativeImage.createFromPath(entry.background)
    if (image.isEmpty()) return null
    const dataUrl = image.toDataURL()
    backgroundCache.set(entry.background, { mtimeMs: stat.mtimeMs, dataUrl })
    return dataUrl
  } catch {
    return null
  }
}

function toView(entry: LaunchEntry): LaunchEntryView {
  const probe = probeEntry(entry)
  return {
    ...entry,
    availability: probe.availability,
    availabilityDetail: probe.detail,
    backgroundDataUrl: readBackgroundDataUrl(entry)
  }
}

function findEntry(id: string): LaunchEntry | null {
  return file?.entries.find((entry) => entry.id === id) ?? null
}

export function initEntriesService(paths: {
  entriesPath: string
  backupsDir: string
  scanHistoryPath?: string
}): void {
  entriesPath = paths.entriesPath
  backupsDir = paths.backupsDir
  if (paths.scanHistoryPath) initWorkScanHistory(paths.scanHistoryPath)

  const result = loadEntriesFile(entriesPath, now())
  file = result.file
  loadedAt = now()
  loadIssues = result.issues

  if (result.changed) {
    if (!result.created && fs.existsSync(entriesPath)) {
      backupFile(entriesPath, backupsDir, 5)
    }
    saveEntriesFile(entriesPath, file)
  }
}

export function getEntries(): EntriesPayload {
  if (!file) {
    return {
      entries: [],
      preferences: { defaultAcceleratorId: null, chainDelayMs: 0 },
      issues: [{ source: 'entries', code: 'not-ready', message: '条目服务尚未初始化' }],
      loadedAt: ''
    }
  }

  return {
    entries: file.entries.map(toView),
    preferences: { ...file.preferences },
    issues: loadIssues,
    loadedAt
  }
}

export function scanWork(rawMode?: unknown, rawTarget?: unknown): WorkScanResult {
  if (!file) throw new Error('条目服务尚未初始化')
  const mode: WorkScanMode =
    rawMode === 'all' || rawMode === 'dir' || rawMode === 'new' ? rawMode : 'new'
  const target =
    typeof rawTarget === 'string' && rawTarget.trim() ? rawTarget.trim() : undefined
  if (mode === 'dir' && !target) throw new Error('缺少需要重扫的目录')
  return scanWorkTools(file.entries.map(toView), WORK_ROOT, { mode, target })
}

export function scanHistory(): ReturnType<typeof getWorkScanHistory> {
  return getWorkScanHistory()
}

export function clearScanHistory(rawTarget?: unknown): ReturnType<typeof getWorkScanHistory> {
  return clearWorkScanHistory(
    typeof rawTarget === 'string' && rawTarget.trim() ? rawTarget.trim() : undefined
  )
}

export function createEntry(raw: unknown): LaunchEntryView {
  if (!file) throw new Error('条目服务尚未初始化')

  const input = sanitizeEntryInput(raw, false) as LaunchEntryInput
  assertEntryConsistent(input)

  const timestamp = now()
  const entry: LaunchEntry = {
    ...input,
    id: `user-${randomUUID()}`,
    source: 'user',
    createdAt: timestamp,
    updatedAt: timestamp,
    lastUsedAt: null,
    background: null
  }
  if (entry.scope === 'game' && entry.platform === 'steam') {
    entry.requiresAccelerator = true
  }

  file.entries.push(entry)
  persist()
  return toView(entry)
}

export function updateEntry(id: unknown, raw: unknown): LaunchEntryView {
  if (!file) throw new Error('条目服务尚未初始化')

  const entryId = sanitizeEntryId(id)
  const entry = findEntry(entryId)
  if (!entry) throw new Error('条目不存在')

  const patch = sanitizeEntryInput(raw, true)
  const merged: LaunchEntry = { ...entry, ...patch, updatedAt: now() }
  assertEntryConsistent(merged)
  if (merged.scope === 'game' && merged.platform === 'steam') {
    merged.requiresAccelerator = true
  }

  Object.assign(entry, merged)
  persist()
  return toView(entry)
}

export function removeEntry(id: unknown): void {
  if (!file) throw new Error('条目服务尚未初始化')

  const entryId = sanitizeEntryId(id)
  const entry = findEntry(entryId)
  if (!entry) return

  if (entry.source === 'seed' && !file.removedSeedIds.includes(entryId)) {
    file.removedSeedIds.push(entryId)
  }

  file.entries = file.entries.filter((item) => item.id !== entryId)

  if (file.preferences.defaultAcceleratorId === entryId) {
    file.preferences.defaultAcceleratorId = null
  }

  persist()
}

export function patchPreferences(raw: unknown): LaunchPreferences {
  if (!file) throw new Error('条目服务尚未初始化')

  const patch = sanitizePreferencesPatch(raw)

  if (patch.defaultAcceleratorId !== undefined && patch.defaultAcceleratorId !== null) {
    const accelerator = findEntry(patch.defaultAcceleratorId)
    if (!accelerator || accelerator.category !== 'accelerator' || !accelerator.enabled) {
      throw new Error('默认加速器必须是已启用的加速器条目')
    }
  }

  file.preferences = { ...file.preferences, ...patch }
  persist()
  return { ...file.preferences }
}

export function launchById(id: unknown): Promise<LaunchResult> {
  const entryId = sanitizeEntryId(id)
  const entry = findEntry(entryId)
  if (!entry) {
    return Promise.resolve({
      ok: false,
      entryId,
      code: 'not-found',
      message: '条目不存在',
      pid: null
    })
  }

  const pending = inFlight.get(entryId)
  if (pending) {
    return Promise.resolve({
      ok: false,
      entryId,
      code: 'already-running',
      message: '该条目正在启动中',
      pid: null
    })
  }

  const promise = launchEntry(entry)
    .then((result) => {
      if (result.ok) {
        entry.lastUsedAt = now()
        recentLaunchAt.set(entryId, Date.now())
        persistQuiet()
      }
      return result
    })
    .finally(() => {
      inFlight.delete(entryId)
    })

  inFlight.set(entryId, promise)
  return promise
}

function wait(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false)
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve(true)
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      resolve(false)
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export async function launchChain(raw: unknown): Promise<LaunchChainResult> {
  if (!file) {
    return { ok: false, cancelled: false, steps: [], message: '条目服务尚未初始化' }
  }

  const request = sanitizeChainRequest(raw)

  if (activeChains.has(request.gameEntryId)) {
    return { ok: false, cancelled: false, steps: [], message: '启动链正在执行中' }
  }

  const resolution = resolveLaunchChain(file.entries, file.preferences, request)
  if (!resolution.ok) {
    return { ok: false, cancelled: false, steps: [], message: resolution.message }
  }

  const controller = new AbortController()
  activeChains.set(request.gameEntryId, controller)

  const steps: LaunchStepResult[] = []
  let cancelled = false
  let failure: string | null = null

  try {
    for (const step of resolution.steps) {
      if (controller.signal.aborted) {
        cancelled = true
        break
      }

      const lastAt = recentLaunchAt.get(step.entry.id) ?? 0
      const skip =
        step.role !== 'game' && Date.now() - lastAt < RECENT_WINDOW_MS

      if (skip) {
        steps.push({
          entryId: step.entry.id,
          name: step.entry.name,
          role: step.role,
          ok: true,
          skipped: true,
          code: null,
          message: '刚刚已启动，跳过'
        })
      } else {
        const result = await launchEntry(step.entry)
        steps.push({
          entryId: step.entry.id,
          name: step.entry.name,
          role: step.role,
          ok: result.ok,
          skipped: false,
          code: result.code,
          message: result.ok ? null : result.message
        })

        if (!result.ok) {
          failure = `${step.entry.name}：${result.message}`
          break
        }

        recentLaunchAt.set(step.entry.id, Date.now())
        const record = findEntry(step.entry.id)
        if (record) {
          record.lastUsedAt = now()
        }
        persistQuiet()
      }

      if (step.delayAfterMs > 0) {
        const completed = await wait(step.delayAfterMs, controller.signal)
        if (!completed) {
          cancelled = true
          break
        }
      }
    }
  } finally {
    activeChains.delete(request.gameEntryId)
  }

  const ok = !cancelled && steps.length > 0 && steps.every((step) => step.ok)
  const message = cancelled
    ? '已取消'
    : failure
      ? `启动失败：${failure}`
      : ok
        ? '启动完成'
        : '没有可执行的步骤'

  return { ok, cancelled, steps, message }
}

export function cancelChain(id: unknown): boolean {
  const entryId = sanitizeEntryId(id)
  const controller = activeChains.get(entryId)
  if (!controller) return false
  controller.abort()
  return true
}

function validDirectory(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    return fs.statSync(value).isDirectory() ? value : null
  } catch {
    return null
  }
}

export async function pickEntryImage(): Promise<ImagePickResult | null> {
  const defaultPath = validDirectory(file?.lastImageDir)
  const result = await dialog.showOpenDialog({
    title: '选择卡片背景图',
    defaultPath: defaultPath ?? undefined,
    properties: ['openFile'],
    filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }]
  })

  if (result.canceled || result.filePaths.length === 0) return null

  const sourcePath = result.filePaths[0]

  if (file) {
    file.lastImageDir = path.dirname(sourcePath)
    persistQuiet()
  }
  const image = nativeImage.createFromPath(sourcePath)
  if (image.isEmpty()) {
    throw new Error('无法读取该图片文件')
  }

  const size = image.getSize()
  const previewWidth = Math.min(size.width, 1000)
  const preview =
    previewWidth < size.width
      ? image.resize({ width: previewWidth, quality: 'good' })
      : image

  return {
    path: sourcePath,
    width: size.width,
    height: size.height,
    previewDataUrl: preview.toDataURL()
  }
}

function readRect(value: unknown): { x: number; y: number; width: number; height: number } {
  if (!value || typeof value !== 'object') throw new Error('裁切区域无效')
  const raw = value as Record<string, unknown>
  const numbers = ['x', 'y', 'width', 'height'].map((key) => {
    const item = raw[key]
    if (typeof item !== 'number' || !Number.isFinite(item)) {
      throw new Error('裁切区域无效')
    }
    return item
  })
  const [x, y, width, height] = numbers
  if (width < 0.05 || height < 0.05) throw new Error('裁切区域太小')
  if (x < 0 || y < 0 || x + width > 1.0001 || y + height > 1.0001) {
    throw new Error('裁切区域超出图片范围')
  }
  return { x, y, width, height }
}

export function setEntryBackground(raw: unknown): LaunchEntryView {
  if (!file) throw new Error('条目服务尚未初始化')
  if (!raw || typeof raw !== 'object') throw new Error('背景请求无效')

  const input = raw as Record<string, unknown>
  const entryId = sanitizeEntryId(input.entryId)
  const entry = findEntry(entryId)
  if (!entry) throw new Error('条目不存在')

  if (typeof input.sourcePath !== 'string' || !path.isAbsolute(input.sourcePath)) {
    throw new Error('图片路径必须是绝对路径')
  }
  const sourcePath = input.sourcePath
  if (!IMAGE_EXTENSIONS.has(path.extname(sourcePath).toLowerCase())) {
    throw new Error('只支持 png / jpg / webp / bmp 图片')
  }
  if (!fs.existsSync(sourcePath)) throw new Error('图片文件不存在')

  const image = nativeImage.createFromPath(sourcePath)
  if (image.isEmpty()) throw new Error('无法读取该图片文件')

  const size = image.getSize()
  const rect = readRect(input.rect)
  const pixelRect = {
    x: Math.max(0, Math.floor(rect.x * size.width)),
    y: Math.max(0, Math.floor(rect.y * size.height)),
    width: Math.max(1, Math.floor(rect.width * size.width)),
    height: Math.max(1, Math.floor(rect.height * size.height))
  }
  pixelRect.width = Math.min(pixelRect.width, size.width - pixelRect.x)
  pixelRect.height = Math.min(pixelRect.height, size.height - pixelRect.y)

  const cropped = image
    .crop(pixelRect)
    .resize({ width: BACKGROUND_WIDTH, height: BACKGROUND_HEIGHT, quality: 'good' })

  const dir = backgroundDir()
  fs.mkdirSync(dir, { recursive: true })
  const target = path.join(dir, `${entryId.replace(/[^A-Za-z0-9_-]/g, '_')}.png`)
  fs.writeFileSync(target, cropped.toPNG())

  entry.background = target
  entry.updatedAt = now()
  backgroundCache.delete(target)
  persist()
  return toView(entry)
}

export function clearEntryBackground(id: unknown): LaunchEntryView {
  if (!file) throw new Error('条目服务尚未初始化')

  const entryId = sanitizeEntryId(id)
  const entry = findEntry(entryId)
  if (!entry) throw new Error('条目不存在')

  if (entry.background && isPathInside(entry.background, backgroundDir())) {
    try {
      fs.rmSync(entry.background, { force: true })
    } catch {
      // 删除失败不影响清除引用。
    }
    backgroundCache.delete(entry.background)
  }

  entry.background = null
  entry.updatedAt = now()
  persist()
  return toView(entry)
}

export interface EntriesServiceApi {
  get: () => EntriesPayload
  create: (raw: unknown) => LaunchEntryView
  update: (id: unknown, raw: unknown) => LaunchEntryView
  remove: (id: unknown) => void
  patchPreferences: (raw: unknown) => LaunchPreferences
  launch: (id: unknown) => Promise<LaunchResult>
  launchChain: (raw: unknown) => Promise<LaunchChainResult>
  cancel: (id: unknown) => boolean
  pickImage: () => Promise<ImagePickResult | null>
  setBackground: (raw: unknown) => LaunchEntryView
  clearBackground: (id: unknown) => LaunchEntryView
  scanWork: (mode?: unknown, target?: unknown) => WorkScanResult
  scanHistory: () => ReturnType<typeof getWorkScanHistory>
  clearScanHistory: (target?: unknown) => ReturnType<typeof getWorkScanHistory>
}

export const entriesService: EntriesServiceApi = {
  get: getEntries,
  create: createEntry,
  update: updateEntry,
  remove: removeEntry,
  patchPreferences: patchPreferences,
  launch: launchById,
  launchChain: launchChain,
  cancel: cancelChain,
  pickImage: pickEntryImage,
  setBackground: setEntryBackground,
  clearBackground: clearEntryBackground,
  scanWork: scanWork,
  scanHistory: scanHistory,
  clearScanHistory: clearScanHistory
}
