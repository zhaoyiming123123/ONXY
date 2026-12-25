import { shell } from 'electron'
import fs from 'node:fs'
import { launchDetached, run } from '../../core/exec'
import { isAllowedLaunchTarget } from '../../core/paths'
import { getScriptPath } from '../../core/scripts'
import type { SnapshotIssue } from '@shared/types/common'
import type { StorageInfo, StorageOpenTarget, StorageSnapshot, VolumeInfo } from '@shared/types/storage'

const CACHE_TTL_MS = 60_000

let cache: StorageSnapshot | null = null
let cacheAt = 0
let inFlight: Promise<StorageSnapshot> | null = null

function emptyStorageInfo(): StorageInfo {
  return { volumes: [], tencentCleanupPath: null }
}

function failedSnapshot(issues: SnapshotIssue[], durationMs: number): StorageSnapshot {
  return {
    fetchedAt: new Date().toISOString(),
    data: emptyStorageInfo(),
    issues,
    durationMs
  }
}

async function loadStorageSnapshot(): Promise<StorageSnapshot> {
  const started = Date.now()
  const script = getScriptPath('storage.ps1')

  const result = await run(
    'powershell.exe',
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
    { timeoutMs: 15000, encoding: 'utf8' }
  )

  const durationMs = Date.now() - started
  if (result.code !== 0 || !result.stdout.trim()) {
    return failedSnapshot(
      [
        {
          source: 'storage.ps1',
          code: 'probe-failed',
          message: result.stderr.trim() || `PowerShell exited with code ${result.code}`
        }
      ],
      durationMs
    )
  }

  try {
    const raw = JSON.parse(result.stdout) as {
      error?: string
      volumes?: VolumeInfo[]
      tencentCleanupPath?: string | null
    }
    if (raw.error) {
      return failedSnapshot(
        [{ source: 'storage.ps1', code: 'probe-failed', message: raw.error }],
        durationMs
      )
    }

    const volumes = Array.isArray(raw.volumes)
      ? raw.volumes
          .filter((volume): volume is VolumeInfo => Boolean(volume) && typeof volume.letter === 'string')
          .map((volume) => ({
            letter: volume.letter,
            label: typeof volume.label === 'string' ? volume.label : '',
            filesystem: typeof volume.filesystem === 'string' ? volume.filesystem : '',
            totalBytes:
              typeof volume.totalBytes === 'number' && Number.isFinite(volume.totalBytes)
                ? volume.totalBytes
                : 0,
            freeBytes:
              typeof volume.freeBytes === 'number' && Number.isFinite(volume.freeBytes)
                ? volume.freeBytes
                : 0,
            driveType: typeof volume.driveType === 'number' ? volume.driveType : 3
          }))
      : []

    return {
      fetchedAt: new Date().toISOString(),
      data: {
        volumes,
        tencentCleanupPath:
          typeof raw.tencentCleanupPath === 'string' ? raw.tencentCleanupPath : null
      },
      issues: [],
      durationMs
    }
  } catch (error) {
    return failedSnapshot(
      [
        {
          source: 'storage.ps1',
          code: 'parse-error',
          message: error instanceof Error ? error.message : String(error)
        }
      ],
      durationMs
    )
  }
}

async function getStorageSnapshot(force = false): Promise<StorageSnapshot> {
  const now = Date.now()
  if (!force && cache && now - cacheAt < CACHE_TTL_MS) {
    return cache
  }
  if (inFlight) {
    return inFlight
  }

  inFlight = loadStorageSnapshot()
  try {
    const snapshot = await inFlight
    cache = snapshot
    cacheAt = Date.now()
    return snapshot
  } finally {
    inFlight = null
  }
}

async function openStorageTarget(target: StorageOpenTarget): Promise<void> {
  if (target === 'storagesense') {
    await shell.openExternal('ms-settings:storagesense')
    return
  }

  if (target === 'diskmgmt') {
    launchDetached('mmc.exe', ['diskmgmt.msc'])
    return
  }

  if (target === 'cleanmgr') {
    launchDetached('cleanmgr.exe')
    return
  }

  const snapshot = await getStorageSnapshot(false)
  const tencentPath = snapshot.data.tencentCleanupPath
  if (!tencentPath || !fs.existsSync(tencentPath) || !isAllowedLaunchTarget(tencentPath)) {
    throw new Error('未找到可用的腾讯电脑管家路径')
  }
  launchDetached(tencentPath)
}

export const storageService = {
  get: (force = false) => getStorageSnapshot(force),
  open: (target: StorageOpenTarget) => openStorageTarget(target)
}
