import { shell } from 'electron'
import fs from 'node:fs'
import { launchDetached, run } from '../../core/exec'
import { isAllowedLaunchTarget } from '../../core/paths'
import { getScriptPath } from '../../core/scripts'
import type { SnapshotIssue } from '@shared/types/common'
import type { SecurityInfo, SecurityOpenTarget, SecuritySnapshot } from '@shared/types/security'

const CACHE_TTL_MS = 60_000

let cache: SecuritySnapshot | null = null
let cacheAt = 0
let inFlight: Promise<SecuritySnapshot> | null = null

function emptySecurityInfo(): SecurityInfo {
  return { tencentPath: null }
}

function failedSnapshot(issues: SnapshotIssue[], durationMs: number): SecuritySnapshot {
  return {
    fetchedAt: new Date().toISOString(),
    data: emptySecurityInfo(),
    issues,
    durationMs
  }
}

async function loadSecuritySnapshot(): Promise<SecuritySnapshot> {
  const started = Date.now()

  const result = await run(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      getScriptPath('security-static.ps1')
    ],
    { timeoutMs: 20000, encoding: 'utf8' }
  )

  const durationMs = Date.now() - started
  if (result.code !== 0 || !result.stdout.trim()) {
    return failedSnapshot(
      [
        {
          source: 'security-static.ps1',
          code: 'probe-failed',
          message: result.stderr.trim() || `PowerShell exited with code ${result.code}`
        }
      ],
      durationMs
    )
  }

  try {
    const raw = JSON.parse(result.stdout) as { error?: string; tencentPath?: unknown }
    if (raw.error) {
      return failedSnapshot(
        [{ source: 'security-static.ps1', code: 'probe-failed', message: raw.error }],
        durationMs
      )
    }

    return {
      fetchedAt: new Date().toISOString(),
      data: {
        tencentPath:
          typeof raw.tencentPath === 'string' && raw.tencentPath.trim()
            ? raw.tencentPath
            : null
      },
      issues: [],
      durationMs
    }
  } catch (error) {
    return failedSnapshot(
      [
        {
          source: 'security-static.ps1',
          code: 'parse-error',
          message: error instanceof Error ? error.message : String(error)
        }
      ],
      durationMs
    )
  }
}

async function getSecuritySnapshot(force = false): Promise<SecuritySnapshot> {
  const now = Date.now()
  if (!force && cache && now - cacheAt < CACHE_TTL_MS) {
    return cache
  }
  if (inFlight) return inFlight

  inFlight = loadSecuritySnapshot()
  try {
    const snapshot = await inFlight
    cache = snapshot
    cacheAt = Date.now()
    return snapshot
  } finally {
    inFlight = null
  }
}

async function openSecurityTarget(target: SecurityOpenTarget): Promise<void> {
  if (target === 'windowssecurity') {
    await shell.openExternal('windowsdefender:')
    return
  }

  if (target === 'firewall') {
    launchDetached('control.exe', ['firewall.cpl'])
    return
  }

  const snapshot = await getSecuritySnapshot(false)
  const tencentPath = snapshot.data.tencentPath
  if (!tencentPath || !fs.existsSync(tencentPath) || !isAllowedLaunchTarget(tencentPath)) {
    throw new Error('未找到可用的腾讯电脑管家路径')
  }
  launchDetached(tencentPath)
}

export const securityService = {
  get: (force = false) => getSecuritySnapshot(force),
  open: (target: SecurityOpenTarget) => openSecurityTarget(target)
}
