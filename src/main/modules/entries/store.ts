import type { LaunchEntry, LaunchPreferences } from '@shared/types/entries'
import type { SnapshotIssue } from '@shared/types/common'
import { readJson, writeJsonAtomic } from '../../core/store'
import { GAME_NOTES, SEED_ENTRIES, SEED_VERSION, type SeedEntry } from './seed'
import { DEFAULT_CHAIN_DELAY_MS, assertEntryConsistent, sanitizeEntryId } from './validate'

export interface EntriesFile {
  schemaVersion: 1
  seedVersion: number
  removedSeedIds: string[]
  preferences: LaunchPreferences
  entries: LaunchEntry[]
  /** 上次选择背景图所在的目录，用于下次打开对话框的默认位置。 */
  lastImageDir: string | null
  updatedAt: string
}

export const DEFAULT_PREFERENCES: LaunchPreferences = {
  defaultAcceleratorId: null,
  chainDelayMs: DEFAULT_CHAIN_DELAY_MS
}

export function emptyFile(now: string): EntriesFile {
  return {
    schemaVersion: 1,
    seedVersion: SEED_VERSION,
    removedSeedIds: [],
    preferences: { ...DEFAULT_PREFERENCES },
    entries: [],
    lastImageDir: null,
    updatedAt: now
  }
}

function seedToEntry(seed: SeedEntry, now: string): LaunchEntry {
  return {
    id: seed.id,
    name: seed.name,
    scope: seed.scope,
    kind: seed.kind,
    target: seed.target,
    args: [...(seed.args ?? [])],
    cwd: seed.cwd ?? null,
    category: seed.category,
    platform: seed.platform ?? null,
    requiresAccelerator: seed.requiresAccelerator ?? false,
    enabled: true,
    note: GAME_NOTES[seed.id] ?? seed.note ?? '',
    description: '',
    source: 'seed',
    createdAt: now,
    updatedAt: now,
    lastUsedAt: null,
    background: null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeEntry(raw: unknown): LaunchEntry | null {
  if (!isRecord(raw)) return null

  try {
    const id = sanitizeEntryId(raw.id)
    const entry: LaunchEntry = {
      id,
      name: String(raw.name ?? '').trim(),
      scope: raw.scope as LaunchEntry['scope'],
      kind: raw.kind as LaunchEntry['kind'],
      target: String(raw.target ?? '').trim(),
      args: Array.isArray(raw.args) ? raw.args.map((item) => String(item)) : [],
      cwd: typeof raw.cwd === 'string' ? raw.cwd : null,
      category: raw.category as LaunchEntry['category'],
      platform: raw.platform === null || raw.platform === undefined ? null : (raw.platform as LaunchEntry['platform']),
      requiresAccelerator: raw.requiresAccelerator === true,
      enabled: raw.enabled !== false,
      note: typeof raw.note === 'string' ? raw.note : '',
      description: typeof raw.description === 'string' ? raw.description : '',
      source: raw.source === 'user' ? 'user' : 'seed',
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      lastUsedAt: typeof raw.lastUsedAt === 'string' ? raw.lastUsedAt : null,
      background: typeof raw.background === 'string' ? raw.background : null
    }

    if (!entry.name || entry.name.length > 80) return null
    assertEntryConsistent(entry)

    // Steam 平台的游戏类条目强制要求加速器。
    if (entry.scope === 'game' && entry.platform === 'steam') {
      entry.requiresAccelerator = true
    }

    return entry
  } catch {
    return null
  }
}

export function normalizeFile(
  raw: unknown,
  now: string
): { file: EntriesFile; issues: SnapshotIssue[] } {
  const issues: SnapshotIssue[] = []
  const file = emptyFile(now)

  if (!isRecord(raw)) {
    return { file, issues }
  }

  const preferences = isRecord(raw.preferences) ? raw.preferences : {}
  const defaultAcceleratorId =
    typeof preferences.defaultAcceleratorId === 'string' ? preferences.defaultAcceleratorId : null
  const chainDelayMs =
    typeof preferences.chainDelayMs === 'number' && Number.isFinite(preferences.chainDelayMs)
      ? Math.min(Math.max(Math.round(preferences.chainDelayMs), 0), 15000)
      : DEFAULT_CHAIN_DELAY_MS

  file.preferences = { defaultAcceleratorId, chainDelayMs }
  file.lastImageDir = typeof raw.lastImageDir === 'string' ? raw.lastImageDir : null
  file.seedVersion = typeof raw.seedVersion === 'number' ? raw.seedVersion : 0
  file.removedSeedIds = Array.isArray(raw.removedSeedIds)
    ? raw.removedSeedIds.filter((id): id is string => typeof id === 'string')
    : []

  if (Array.isArray(raw.entries)) {
    for (const item of raw.entries) {
      const entry = normalizeEntry(item)
      if (entry) {
        file.entries.push(entry)
      } else {
        issues.push({
          source: 'entries',
          code: 'invalid-entry',
          message: '跳过一个无法校验的条目'
        })
      }
    }
  }

  const seen = new Set<string>()
  file.entries = file.entries.filter((entry) => {
    if (seen.has(entry.id)) return false
    seen.add(entry.id)
    return true
  })

  return { file, issues }
}

export function mergeSeed(
  file: EntriesFile,
  now: string
): { file: EntriesFile; added: number; updated: number } {
  const existing = new Set(file.entries.map((entry) => entry.id))
  const removed = new Set(file.removedSeedIds)
  let added = 0
  let updated = 0

  // v2：用清单里的一句话描述统一种子条目；仅迁移一次。
  const migrateNotes = file.seedVersion < 2
  for (const entry of file.entries) {
    if (!entry.source || entry.source !== 'seed') continue
    const description = GAME_NOTES[entry.id]
    if (!description) continue
    if (migrateNotes || entry.note === '') {
      if (entry.note !== description) {
        entry.note = description
        updated += 1
      }
    }
  }

  for (const seed of SEED_ENTRIES) {
    if (existing.has(seed.id) || removed.has(seed.id)) continue
    file.entries.push(seedToEntry(seed, now))
    added += 1
  }

  if (migrateNotes || added > 0 || updated > 0) {
    file.seedVersion = Math.max(file.seedVersion, SEED_VERSION)
    file.updatedAt = now
  }

  return { file, added, updated }
}

export interface LoadResult {
  file: EntriesFile
  issues: SnapshotIssue[]
  created: boolean
  changed: boolean
}

export function loadEntriesFile(entriesPath: string, now: string): LoadResult {
  const issues: SnapshotIssue[] = []

  const raw = readJson<unknown>(entriesPath, null, (error, quarantine) => {
    issues.push({
      source: 'entries.json',
      code: 'corrupt',
      message: `条目文件损坏，已隔离：${String(error)}（${quarantine}）`
    })
  })

  const created = raw === null || raw === undefined

  const normalized = created ? { file: emptyFile(now), issues: [] } : normalizeFile(raw, now)
  issues.push(...normalized.issues)

  const merged = mergeSeed(normalized.file, now)
  const changed = created || merged.added > 0 || merged.updated > 0

  return { file: merged.file, issues, created, changed }
}

export function saveEntriesFile(entriesPath: string, file: EntriesFile): void {
  writeJsonAtomic(entriesPath, file)
}
