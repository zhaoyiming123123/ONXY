import type { SnapshotIssue } from '@shared/types/common'
import type {
  ServerInfo,
  ServerSnapshot,
  ServerStartState,
  StartPhase,
  StartStep
} from '@shared/types/server'
import { launchProcess, run } from '../../core/exec'
import {
  buildModules,
  dockerReady,
  measureHttp,
  readDistroData,
  readPortProxy,
  readWslInfo
} from './probe'

const CACHE_TTL_MS = 5000
const MODULE_PORTS = [3456, 5230, 9090]

const STEP_DEFINITIONS: Array<{ id: StartPhase; label: string }> = [
  { id: 'wsl', label: '启动 WSL 发行版' },
  { id: 'docker-engine', label: '启动 Docker 引擎' },
  { id: 'containers', label: '启动容器' },
  { id: 'cockpit', label: '启动 Cockpit' },
  { id: 'health', label: '健康检查' }
]

let cache: ServerSnapshot | null = null
let cacheAt = 0
let inFlight: Promise<ServerSnapshot> | null = null
let getDistro: () => string = () => 'Ubuntu'

let startState: ServerStartState = idleStartState()
let cancelRequested = false

function now(): string {
  return new Date().toISOString()
}

function idleStartState(): ServerStartState {
  return {
    running: false,
    phase: 'idle',
    progress: 0,
    steps: STEP_DEFINITIONS.map((step) => ({ ...step, status: 'pending' })),
    error: null,
    startedAt: null,
    finishedAt: null
  }
}

export function configureServer(distroGetter: () => string): void {
  getDistro = distroGetter
}

export function getServerStartState(): ServerStartState {
  return {
    ...startState,
    steps: startState.steps.map((step) => ({ ...step }))
  }
}

function updateStep(
  phase: StartPhase,
  status: StartStep['status'],
  message?: string
): void {
  startState.phase = phase
  startState.steps = startState.steps.map((step) =>
    step.id === phase ? { ...step, status, message: message ?? step.message } : step
  )
  const order = STEP_DEFINITIONS.map((step) => step.id)
  const index = order.indexOf(phase)
  if (index >= 0) {
    startState.progress = Math.min(100, Math.round((index / order.length) * 100))
  }
}

function failStart(message: string): void {
  const current = startState.steps.find((step) => step.id === startState.phase)
  if (current) {
    updateStep(current.id, 'error', message)
  }
  startState.running = false
  startState.phase = 'error'
  startState.error = message
  startState.finishedAt = now()
}

async function wait(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}


async function runStart(): Promise<void> {
  const distro = getDistro()

  // 1. 启动发行版
  updateStep('wsl', 'running')
  const boot = await run(
    'wsl.exe',
    ['-d', distro, '-u', 'root', '-e', '/bin/true'],
    { timeoutMs: 45000, encoding: 'utf8' }
  )
  if (boot.code !== 0) {
    failStart(boot.stderr.trim() || `WSL 启动失败（exit ${boot.code}）`)
    return
  }
  updateStep('wsl', 'ok')

  if (cancelRequested) {
    failStart('已取消')
    return
  }

  // 2. Docker 引擎
  updateStep('docker-engine', 'running')
  if (await dockerReady(distro)) {
    updateStep('docker-engine', 'skipped', 'Docker 引擎已在运行')
  } else {
    try {
      await launchProcess('wsl.exe', ['-d', distro, '-u', 'root', '-e', 'dockerd'])
    } catch (error) {
      failStart(
        `无法启动 dockerd：${error instanceof Error ? error.message : String(error)}`
      )
      return
    }

    let ready = false
    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (cancelRequested) {
        failStart('已取消')
        return
      }
      if (await dockerReady(distro)) {
        ready = true
        break
      }
      await wait(1000)
    }

    if (!ready) {
      failStart('dockerd 在 60 秒内没有准备好（docker version 无响应）')
      return
    }
    updateStep('docker-engine', 'ok')
  }

  // 3. 容器：dockerd 刚就绪时 API 仍可能短暂繁忙，失败则重试
  updateStep('containers', 'running')
  let startContainers = await run(
    'wsl.exe',
    ['-d', distro, '-u', 'root', '-e', 'docker', 'start', 'pingvin-share', 'memos'],
    { timeoutMs: 30000, encoding: 'utf8' }
  )

  for (let attempt = 0; attempt < 10 && startContainers.code !== 0; attempt += 1) {
    if (cancelRequested) {
      failStart('已取消')
      return
    }
    await wait(1000)
    startContainers = await run(
      'wsl.exe',
      ['-d', distro, '-u', 'root', '-e', 'docker', 'start', 'pingvin-share', 'memos'],
      { timeoutMs: 30000, encoding: 'utf8' }
    )
  }

  if (startContainers.code !== 0) {
    failStart(
      startContainers.stderr.trim() ||
        `容器启动失败（exit ${startContainers.code}）`
    )
    return
  }
  updateStep('containers', 'ok')

  // 4. Cockpit
  updateStep('cockpit', 'running')
  const cockpitLatency = await measureHttp(9090, 800)
  if (cockpitLatency !== null) {
    updateStep('cockpit', 'skipped', 'Cockpit 已在运行')
  } else {
    try {
      await launchProcess('wsl.exe', [
        '-d',
        distro,
        '-u',
        'root',
        '-e',
        '/usr/lib/cockpit/cockpit-ws',
        '--port',
        '9090',
        '--no-tls',
        '--address',
        '0.0.0.0'
      ])
    } catch (error) {
      failStart(
        `无法启动 Cockpit：${error instanceof Error ? error.message : String(error)}`
      )
      return
    }

    let ready = false
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (cancelRequested) {
        failStart('已取消')
        return
      }
      if ((await measureHttp(9090, 800)) !== null) {
        ready = true
        break
      }
      await wait(500)
    }

    if (!ready) {
      failStart('Cockpit 在 10 秒内没有监听 9090')
      return
    }
    updateStep('cockpit', 'ok')
  }

  // 5. 健康检查：容器内应用启动需要额外时间，最多等 25 秒
  updateStep('health', 'running')
  let missing = [...MODULE_PORTS]
  for (let attempt = 0; attempt < 25; attempt += 1) {
    if (cancelRequested) {
      failStart('已取消')
      return
    }
    const latencies = await Promise.all(MODULE_PORTS.map((port) => measureHttp(port, 1000)))
    missing = MODULE_PORTS.filter((_, index) => latencies[index] === null)
    if (missing.length === 0) break
    await wait(1000)
  }

  if (missing.length > 0) {
    failStart(`以下端口在 25 秒内未就绪：${missing.join(', ')}`)
    return
  }

  updateStep('health', 'ok')
  startState.progress = 100
  startState.phase = 'done'
  startState.running = false
  startState.error = null
  startState.finishedAt = now()
  cache = null
  cacheAt = 0
}

export function startServer(): ServerStartState {
  if (startState.running) {
    return getServerStartState()
  }

  cancelRequested = false
  startState = {
    running: true,
    phase: 'wsl',
    progress: 0,
    steps: STEP_DEFINITIONS.map((step) => ({ ...step, status: 'pending' })),
    error: null,
    startedAt: now(),
    finishedAt: null
  }

  void runStart().catch((error: unknown) => {
    failStart(error instanceof Error ? error.message : String(error))
  })

  return getServerStartState()
}

export function cancelServerStart(): boolean {
  if (!startState.running) return false
  cancelRequested = true
  return true
}

async function loadSnapshot(): Promise<ServerSnapshot> {
  const started = Date.now()
  const issues: SnapshotIssue[] = []
  const distro = getDistro()

  const wsl = await readWslInfo()
  issues.push(...wsl.issues)

  const target =
    wsl.info.distros.find((item) => item.name === distro) ??
    wsl.info.distros.find((item) => item.name === wsl.info.defaultDistro) ??
    null

  const distroRunning = target?.state.toLowerCase() === 'running'

  let data = null
  if (target && distroRunning) {
    data = await readDistroData(target.name, issues)
  }

  const probePorts = new Set<number>(MODULE_PORTS)
  for (const container of data?.containers ?? []) {
    for (const port of container.ports) probePorts.add(port)
  }
  const portList = [...probePorts]
  const latencies = new Map<number, number | null>()
  const measured = distroRunning
    ? await Promise.all(portList.map((port) => measureHttp(port, 2500)))
    : portList.map(() => null)
  portList.forEach((port, index) => latencies.set(port, measured[index]))

  const portProxy = await readPortProxy()
  const proxied = portProxy.filter((rule) => MODULE_PORTS.includes(rule.listenPort))
  const portProxyMatches =
    proxied.length === 0 || !data?.ip
      ? null
      : proxied.every((rule) => rule.connectAddress === data?.ip)

  const info: ServerInfo = {
    wsl: wsl.info,
    ip: data?.ip ?? null,
    kernel: data?.kernel ?? null,
    systemd: Boolean(data?.systemd),
    modules: buildModules(data, latencies),
    portProxy,
    portProxyMatches
  }

  return {
    fetchedAt: new Date().toISOString(),
    data: info,
    issues,
    durationMs: Date.now() - started
  }
}

export function getServerSnapshot(force = false): Promise<ServerSnapshot> {
  const current = Date.now()
  if (!force && cache && current - cacheAt < CACHE_TTL_MS) {
    return Promise.resolve(cache)
  }
  if (inFlight) return inFlight

  inFlight = loadSnapshot()
    .then((snapshot) => {
      cache = snapshot
      cacheAt = Date.now()
      return snapshot
    })
    .finally(() => {
      inFlight = null
    })

  return inFlight
}

export const serverService = {
  get: (force = false) => getServerSnapshot(force),
  start: () => startServer(),
  startState: () => getServerStartState(),
  cancel: () => cancelServerStart()
}
