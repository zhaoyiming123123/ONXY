import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { dialog, shell, type BrowserWindow, type OpenDialogOptions } from 'electron'
import type {
  GameFolderEntry,
  GameFolderInput,
  GameFolderOpenResult
} from '@shared/types/gameFolders'
import { isAbsoluteCleanPath } from '../../core/paths'
import { readJson, writeJsonAtomic } from '../../core/store'

const MAX_FOLDERS = 30
const MAX_NAME = 60
const MAX_PATH = 2048

interface StoredGameFolder {
  id: string
  name: string
  path: string
  createdAt: string
  updatedAt: string
}

interface GameFoldersFile {
  schemaVersion: 1
  items: StoredGameFolder[]
}

let filePath = ''
let cache: GameFoldersFile | null = null

function now(): string {
  return new Date().toISOString()
}

function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') throw new Error('名称无效')
  const name = raw.trim()
  if (!name || name.length > MAX_NAME) throw new Error(`名称必须是 1–${MAX_NAME} 个字符`)
  if (/[\u0000-\u001f\u007f]/.test(name)) throw new Error('名称包含非法字符')
  return name
}

function cleanPath(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > MAX_PATH || !isAbsoluteCleanPath(raw)) {
    throw new Error('路径必须是绝对路径')
  }
  return path.resolve(raw)
}

function normalizeFile(raw: unknown): GameFoldersFile {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const items: StoredGameFolder[] = []
  if (Array.isArray(record.items)) {
    for (const item of record.items.slice(0, MAX_FOLDERS)) {
      if (!item || typeof item !== 'object') continue
      const value = item as Record<string, unknown>
      if (
        typeof value.id !== 'string' ||
        !/^folder-[A-Za-z0-9-]{8,64}$/.test(value.id) ||
        typeof value.name !== 'string' ||
        typeof value.path !== 'string' ||
        !isAbsoluteCleanPath(value.path)
      ) {
        continue
      }
      const name = value.name.trim().slice(0, MAX_NAME)
      if (!name) continue
      items.push({
        id: value.id,
        name,
        path: path.resolve(value.path),
        createdAt: typeof value.createdAt === 'string' ? value.createdAt : now(),
        updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : now()
      })
    }
  }
  return { schemaVersion: 1, items }
}

function load(): GameFoldersFile {
  if (cache) return cache
  cache = normalizeFile(readJson<unknown>(filePath, null))
  return cache
}

function persist(): void {
  if (!cache) return
  writeJsonAtomic(filePath, cache)
}

function toView(item: StoredGameFolder): GameFolderEntry {
  let exists = false
  let readable = false
  let error: string | null = null
  try {
    const stat = fs.statSync(item.path)
    if (!stat.isDirectory()) {
      error = '路径不是文件夹'
    } else {
      exists = true
      try {
        fs.accessSync(item.path, fs.constants.R_OK)
        readable = true
      } catch {
        error = '没有读取权限'
      }
    }
  } catch {
    error = '路径不存在'
  }
  return { ...item, exists, readable, error }
}

function findItem(id: string): StoredGameFolder | null {
  return load().items.find((item) => item.id === id) ?? null
}

function assertDirectory(folderPath: string): void {
  let stat: fs.Stats
  try {
    stat = fs.statSync(folderPath)
  } catch {
    throw new Error('文件夹不存在')
  }
  if (!stat.isDirectory()) throw new Error('路径不是文件夹')
  try {
    fs.accessSync(folderPath, fs.constants.R_OK)
  } catch {
    throw new Error('没有读取权限')
  }
}

function assertUnique(folderPath: string, ignoreId?: string): void {
  const duplicate = load().items.some(
    (item) => item.id !== ignoreId && item.path.toLowerCase() === folderPath.toLowerCase()
  )
  if (duplicate) throw new Error('该文件夹已添加')
}

export function initGameFolders(paths: { filePath: string }): void {
  filePath = paths.filePath
  cache = null
}

export function listGameFolders(): GameFolderEntry[] {
  return load().items.map(toView)
}

export function createGameFolder(raw: unknown): GameFolderEntry {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const name = cleanName(input.name)
  const folderPath = cleanPath(input.path)
  assertDirectory(folderPath)
  assertUnique(folderPath)
  const file = load()
  if (file.items.length >= MAX_FOLDERS) throw new Error(`最多添加 ${MAX_FOLDERS} 个文件夹`)
  const timestamp = now()
  const item: StoredGameFolder = {
    id: `folder-${randomUUID()}`,
    name,
    path: folderPath,
    createdAt: timestamp,
    updatedAt: timestamp
  }
  file.items.push(item)
  persist()
  return toView(item)
}

export function updateGameFolder(idRaw: unknown, raw: unknown): GameFolderEntry {
  if (typeof idRaw !== 'string') throw new Error('无效的文件夹 ID')
  const item = findItem(idRaw)
  if (!item) throw new Error('文件夹入口不存在')
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const name = cleanName(input.name)
  const folderPath = cleanPath(input.path)
  assertDirectory(folderPath)
  assertUnique(folderPath, item.id)
  item.name = name
  item.path = folderPath
  item.updatedAt = now()
  persist()
  return toView(item)
}

export function removeGameFolder(idRaw: unknown): void {
  if (typeof idRaw !== 'string') throw new Error('无效的文件夹 ID')
  const file = load()
  const next = file.items.filter((item) => item.id !== idRaw)
  if (next.length === file.items.length) throw new Error('文件夹入口不存在')
  file.items = next
  persist()
}

export async function openGameFolder(idRaw: unknown): Promise<GameFolderOpenResult> {
  try {
    if (typeof idRaw !== 'string') throw new Error('无效的文件夹 ID')
    const item = findItem(idRaw)
    if (!item) throw new Error('文件夹入口不存在')
    assertDirectory(item.path)
    const error = await shell.openPath(item.path)
    return error ? { ok: false, message: error } : { ok: true, message: null }
  } catch (cause) {
    return {
      ok: false,
      message: cause instanceof Error ? cause.message : String(cause)
    }
  }
}

export async function pickGameFolder(parent: BrowserWindow | null): Promise<string | null> {
  const options: OpenDialogOptions = {
    title: '选择游戏文件夹',
    properties: ['openDirectory']
  }
  const result = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
}

export const gameFoldersService = {
  list: () => listGameFolders(),
  create: (raw: unknown) => createGameFolder(raw),
  update: (id: unknown, raw: unknown) => updateGameFolder(id, raw),
  remove: (id: unknown) => removeGameFolder(id),
  open: (id: unknown) => openGameFolder(id),
  pick: (parent: BrowserWindow | null) => pickGameFolder(parent)
}

export type { GameFolderInput }
