import os from 'node:os'
import { run } from '../../core/exec'
import { getScriptPath } from '../../core/scripts'
import type { SnapshotIssue } from '@shared/types/common'
import type { HardwareInfo, HardwareSnapshot, MemoryModuleInfo } from '@shared/types/hardware'

const CACHE_TTL_MS = 60_000
const SCRIPT_TIMEOUT_MS = 25_000
const NVIDIA_TIMEOUT_MS = 5_000

let cache: HardwareSnapshot | null = null
let cacheAt = 0
let inFlight: Promise<HardwareSnapshot> | null = null

function clean(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text.length > 0 ? text : null
}

function toInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null
}

/** 去掉 (R)/(TM) 与「CPU @ 3.60GHz」这类营销后缀，保留完整型号。 */
function cleanCpuModel(value: string | null): string | null {
  if (!value) return null
  return clean(
    value
      .replace(/\s*\((?:R|TM|C)\)\s*/gi, ' ')
      .replace(/\s+CPU\s*@.*$/i, '')
      .replace(/\s+/g, ' ')
  )
}

const BRAND_PATTERNS: Array<[RegExp, string]> = [
  [/samsung/i, 'Samsung'],
  [/kimtigo|金泰克|\btigo\b/i, 'Tigo'],
  [/kingston|hyperx/i, 'Kingston'],
  [/crucial/i, 'Crucial'],
  [/micron/i, 'Micron'],
  [/hynix/i, 'SK Hynix'],
  [/corsair/i, 'Corsair'],
  [/g\.?skill/i, 'G.Skill'],
  [/team\s?group|t-force/i, 'TeamGroup'],
  [/adata/i, 'ADATA'],
  [/netac|朗科/i, 'Netac'],
  [/gloway|光威/i, 'Gloway'],
  [/ramaxel|记忆科技/i, 'Ramaxel'],
  [/kingbank|金百达/i, 'KingBank']
]

/** 品牌只从厂商名或型号推导；JEDEC 数字码（如 0710）不作为品牌。 */
function deriveBrand(manufacturer: string | null, partNumber: string | null): string | null {
  const haystack = `${manufacturer ?? ''} ${partNumber ?? ''}`
  for (const [pattern, name] of BRAND_PATTERNS) {
    if (pattern.test(haystack)) return name
  }
  return null
}

function readPartSpeed(partNumber: string | null): number | null {
  if (!partNumber) return null
  const match = /(\d{3,4})\s*mhz/i.exec(partNumber)
  if (!match) return null
  const value = Number(match[1])
  return Number.isFinite(value) && value > 0 ? value : null
}

interface StaticData {
  physicalCores: number | null
  baseboardManufacturer: string | null
  baseboardProduct: string | null
  biosVersion: string | null
  biosDate: string | null
  memoryModules: MemoryModuleInfo[]
  videoNames: string[]
  issue?: SnapshotIssue
}

function emptyStatic(): StaticData {
  return {
    physicalCores: null,
    baseboardManufacturer: null,
    baseboardProduct: null,
    biosVersion: null,
    biosDate: null,
    memoryModules: [],
    videoNames: []
  }
}

async function readStatic(): Promise<StaticData> {
  const result = await run(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      getScriptPath('hardware-static.ps1')
    ],
    { timeoutMs: SCRIPT_TIMEOUT_MS, encoding: 'utf8' }
  )

  if (result.code !== 0 || !result.stdout.trim()) {
    return {
      ...emptyStatic(),
      issue: {
        source: 'hardware-static.ps1',
        code: 'probe-failed',
        message: result.stderr.trim() || `PowerShell exited with code ${result.code}`
      }
    }
  }

  try {
    const raw = JSON.parse(result.stdout) as {
      error?: string
      processor?: { physicalCores?: unknown }
      baseboard?: { manufacturer?: unknown; product?: unknown }
      bios?: { version?: unknown; date?: unknown }
      memory?: unknown
      video?: unknown
    }

    if (raw.error) {
      return {
        ...emptyStatic(),
        issue: { source: 'hardware-static.ps1', code: 'probe-failed', message: raw.error }
      }
    }

    const modules: MemoryModuleInfo[] = Array.isArray(raw.memory)
      ? raw.memory
          .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
          .map((item) => {
            const manufacturer = clean(item.manufacturer)
            const partNumber = clean(item.partNumber)
            return {
              manufacturer,
              brand: deriveBrand(manufacturer, partNumber),
              partNumber,
              capacityBytes: toInt(item.capacityBytes),
              speedMhz: toInt(item.speedMhz),
              configuredSpeedMhz: toInt(item.configuredSpeedMhz),
              partSpeedMhz: readPartSpeed(partNumber)
            }
          })
          .filter((item) => (item.capacityBytes ?? 0) > 0)
      : []

    return {
      physicalCores: toInt(raw.processor?.physicalCores),
      baseboardManufacturer: clean(raw.baseboard?.manufacturer),
      baseboardProduct: clean(raw.baseboard?.product),
      biosVersion: clean(raw.bios?.version),
      biosDate: clean(raw.bios?.date),
      memoryModules: modules,
      videoNames: Array.isArray(raw.video)
        ? raw.video.filter((item): item is string => typeof item === 'string')
        : []
    }
  } catch (error) {
    return {
      ...emptyStatic(),
      issue: {
        source: 'hardware-static.ps1',
        code: 'parse-error',
        message: error instanceof Error ? error.message : String(error)
      }
    }
  }
}

interface GpuData {
  model: string | null
  vramMb: number | null
  driverVersion: string | null
}

/** 优先读取驱动（nvidia-smi）报告的显卡名称、显存与驱动版本。 */
async function readGpuFromDriver(): Promise<GpuData | null> {
  const result = await run(
    'nvidia-smi',
    ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits'],
    { timeoutMs: NVIDIA_TIMEOUT_MS, encoding: 'utf8' }
  )

  if (result.code !== 0) return null

  const line = result.stdout.split(/\r?\n/).find((item) => item.trim())
  if (!line) return null

  const [name, memory, driver] = line.split(',').map((item) => item.trim())
  const vram = Number(memory)
  return {
    model: clean(name),
    vramMb: Number.isFinite(vram) && vram > 0 ? Math.round(vram) : null,
    driverVersion: clean(driver)
  }
}

/** 驱动不可用时，从同一批 CIM 结果里挑一个真实显卡名称。 */
function pickVideoName(names: string[]): string | null {
  const physical = names.filter(
    (name) => !/virtual|remote|basic display|indirect/i.test(name)
  )
  return physical[0] ?? null
}

async function loadHardwareSnapshot(): Promise<HardwareSnapshot> {
  const started = Date.now()
  const issues: SnapshotIssue[] = []

  const cpus = os.cpus()
  const [staticData, driverGpu] = await Promise.all([readStatic(), readGpuFromDriver()])
  if (staticData.issue) issues.push(staticData.issue)

  const gpu: GpuData = driverGpu ?? {
    model: pickVideoName(staticData.videoNames),
    vramMb: null,
    driverVersion: null
  }

  const data: HardwareInfo = {
    cpuModel: cleanCpuModel(clean(cpus[0]?.model)),
    physicalCores: staticData.physicalCores,
    logicalProcessors: cpus.length > 0 ? cpus.length : null,
    memoryTotalBytes: os.totalmem() > 0 ? os.totalmem() : null,
    memoryModules: staticData.memoryModules,
    gpuModel: gpu.model,
    gpuVramMb: gpu.vramMb,
    gpuDriverVersion: gpu.driverVersion,
    baseboardManufacturer: staticData.baseboardManufacturer,
    baseboardProduct: staticData.baseboardProduct,
    biosVersion: staticData.biosVersion,
    biosDate: staticData.biosDate
  }

  return {
    fetchedAt: new Date().toISOString(),
    data,
    issues,
    durationMs: Date.now() - started
  }
}

async function getHardwareSnapshot(force = false): Promise<HardwareSnapshot> {
  const now = Date.now()
  if (!force && cache && now - cacheAt < CACHE_TTL_MS) {
    return cache
  }
  if (inFlight) return inFlight

  inFlight = loadHardwareSnapshot()
  try {
    const snapshot = await inFlight
    cache = snapshot
    cacheAt = Date.now()
    return snapshot
  } finally {
    inFlight = null
  }
}

export const hardwareService = {
  get: (force = false) => getHardwareSnapshot(force)
}

/**
 * AI 页面仍需要整卡显存占用（动态值）。
 * 这里单独提供一次 nvidia-smi 读取，不进入硬件档案快照。
 */
export async function readGpuMemory(): Promise<{
  usedMb: number | null
  totalMb: number | null
} | null> {
  const result = await run(
    'nvidia-smi',
    ['--query-gpu=memory.used,memory.total', '--format=csv,noheader,nounits'],
    { timeoutMs: 5000, encoding: 'utf8' }
  )

  if (result.code !== 0) return null

  const line = result.stdout.split(/\r?\n/).find((item) => item.trim())
  if (!line) return null

  const [used, total] = line.split(',').map((item) => Number(item.trim()))
  if (!Number.isFinite(used) || !Number.isFinite(total)) return null

  return { usedMb: used, totalMb: total }
}
