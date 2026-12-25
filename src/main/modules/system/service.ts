import os from 'node:os'
import { app } from 'electron'
import { run } from '../../core/exec'
import { getScriptPath } from '../../core/scripts'
import type { SnapshotIssue } from '@shared/types/common'
import type { SystemInfo, SystemSnapshot } from '@shared/types/system'

const CACHE_TTL_MS = 60_000

let cache: SystemSnapshot | null = null
let cacheAt = 0
let inFlight: Promise<SystemSnapshot> | null = null

function clean(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text.length > 0 ? text : null
}

async function readWindowsVersion(): Promise<{
  productName: string | null
  version: string | null
  build: string | null
  issue?: SnapshotIssue
}> {
  const result = await run(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      getScriptPath('system-static.ps1')
    ],
    { timeoutMs: 15000, encoding: 'utf8' }
  )

  const empty = { productName: null, version: null, build: null }

  if (result.code !== 0 || !result.stdout.trim()) {
    return {
      ...empty,
      issue: {
        source: 'system-static.ps1',
        code: 'probe-failed',
        message: result.stderr.trim() || `PowerShell exited with code ${result.code}`
      }
    }
  }

  try {
    const raw = JSON.parse(result.stdout) as {
      error?: string
      productName?: unknown
      version?: unknown
      build?: unknown
    }

    if (raw.error) {
      return {
        ...empty,
        issue: { source: 'system-static.ps1', code: 'probe-failed', message: raw.error }
      }
    }

    return {
      productName: clean(raw.productName),
      version: clean(raw.version),
      build: clean(raw.build)
    }
  } catch (error) {
    return {
      ...empty,
      issue: {
        source: 'system-static.ps1',
        code: 'parse-error',
        message: error instanceof Error ? error.message : String(error)
      }
    }
  }
}

async function loadSystemSnapshot(): Promise<SystemSnapshot> {
  const started = Date.now()
  const issues: SnapshotIssue[] = []

  const windows = await readWindowsVersion()
  if (windows.issue) issues.push(windows.issue)

  const hostname = clean(os.hostname())

  const data: SystemInfo = {
    productName: windows.productName,
    version: windows.version,
    build: windows.build,
    arch: clean(process.arch),
    hostname,
    uptimeSeconds: Math.round(os.uptime()),
    appVersion: clean(app.getVersion())
  }

  return {
    fetchedAt: new Date().toISOString(),
    data,
    issues,
    durationMs: Date.now() - started
  }
}

async function getSystemSnapshot(force = false): Promise<SystemSnapshot> {
  const now = Date.now()
  if (!force && cache && now - cacheAt < CACHE_TTL_MS) {
    return cache
  }
  if (inFlight) return inFlight

  inFlight = loadSystemSnapshot()
  try {
    const snapshot = await inFlight
    cache = snapshot
    cacheAt = Date.now()
    return snapshot
  } finally {
    inFlight = null
  }
}

export const systemService = {
  get: (force = false) => getSystemSnapshot(force)
}
