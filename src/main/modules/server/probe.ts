import net from 'node:net'
import type { SnapshotIssue } from '@shared/types/common'
import type {
  PortProxyRule,
  ServerModuleInfo,
  ServerModuleKind,
  WslInfo
} from '@shared/types/server'
import { run } from '../../core/exec'
import {
  imageVersion,
  parseDockerPs,
  parseFirstIpv4,
  parseKernel,
  parseListeningPorts,
  parsePortProxy,
  parseWslList
} from './wsl'

interface ModuleDefinition {
  id: string
  name: string
  kind: ServerModuleKind
  icon: ServerModuleInfo['icon']
  port: number | null
  container: string | null
}

export const SERVER_MODULES: readonly ModuleDefinition[] = [
  {
    id: 'pingvin-share',
    name: '企鹅传文件',
    kind: 'container',
    icon: 'app',
    port: 3456,
    container: 'pingvin-share'
  },
  {
    id: 'memos',
    name: '日记本',
    kind: 'container',
    icon: 'app',
    port: 5230,
    container: 'memos'
  },
  {
    id: 'cockpit',
    name: '控制中心 Cockpit',
    kind: 'service',
    icon: 'cockpit',
    port: 9090,
    container: null
  }
]

export function measureTcp(port: number, timeoutMs = 800): Promise<number | null> {
  return new Promise((resolve) => {
    const started = process.hrtime.bigint()
    const socket = new net.Socket()
    let settled = false

    const finish = (value: number | null): void => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(value)
    }

    socket.setTimeout(timeoutMs)
    socket.once('connect', () => {
      const elapsed = Number(process.hrtime.bigint() - started) / 1e6
      finish(Math.round(elapsed * 10) / 10)
    })
    socket.once('timeout', () => finish(null))
    socket.once('error', () => finish(null))
    socket.connect(port, '127.0.0.1')
  })
}

/**
 * portproxy 的监听端口在 WSL 停止时仍可能完成 TCP 握手，
 * 因此必须用真实 HTTP 请求判断服务是否可用。
 */
export async function measureHttp(port: number, timeoutMs = 1500): Promise<number | null> {
  const started = process.hrtime.bigint()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    await fetch(`http://127.0.0.1:${port}/`, {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal
    })
    const elapsed = Number(process.hrtime.bigint() - started) / 1e6
    return Math.round(elapsed * 10) / 10
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Docker 就绪必须以 API 能应答为准，不能只看 /var/run/docker.sock 是否存在：
 * dockerd 会先创建 socket，稳定前的 docker start 会失败；旧进程留下的 socket 也会误判。
 */
export async function dockerReady(distro: string): Promise<boolean> {
  const result = await run(
    'wsl.exe',
    ['-d', distro, '-u', 'root', '-e', 'docker', 'version', '--format', '{{.Server.Version}}'],
    { timeoutMs: 5000, encoding: 'utf8' }
  )
  return result.code === 0 && result.stdout.trim().length > 0
}

export async function readWslInfo(): Promise<{ info: WslInfo; issues: SnapshotIssue[] }> {
  const issues: SnapshotIssue[] = []
  const result = await run('wsl.exe', ['-l', '-v'], {
    encoding: 'utf16le',
    timeoutMs: 8000
  })

  if (result.code !== 0 && !result.stdout.trim()) {
    return {
      info: { installed: false, distros: [], defaultDistro: null, version: null },
      issues: [
        {
          source: 'wsl.exe -l -v',
          code: 'probe-failed',
          message: result.stderr.trim() || `exit ${result.code}`
        }
      ]
    }
  }

  const distros = parseWslList(result.stdout)
  const defaultDistro = distros.find((item) => item.isDefault)?.name ?? distros[0]?.name ?? null

  return {
    info: {
      installed: distros.length > 0,
      distros,
      defaultDistro,
      version: distros[0] ? `WSL${distros[0].version}` : null
    },
    issues
  }
}

export interface DistroData {
  ip: string | null
  kernel: string | null
  systemd: boolean
  ports: number[]
  containers: ReturnType<typeof parseDockerPs>
  engineVersion: string | null
  engineLatencyMs: number | null
  cockpitVersion: string | null
  probeFailed: boolean
}

const DISTRO_SCRIPT = [
  'printf "__NENUX_IP__\\n"; hostname -I 2>/dev/null || true',
  'printf "__NENUX_KERNEL__\\n"; uname -r 2>/dev/null || true',
  'printf "__NENUX_SYSTEMD__\\n"; [ -d /run/systemd/system ] && echo yes || echo no',
  'printf "__NENUX_PORTS__\\n"; ss -tlnH 2>/dev/null || true',
  'printf "__NENUX_DOCKER__\\n"; docker ps -a --format "{{.Names}}|{{.Image}}|{{.Status}}|{{.Ports}}" 2>/dev/null || true'
].join('\n')

function section(raw: string, name: string): string {
  const marker = `__NENUX_${name}__`
  const start = raw.indexOf(marker)
  if (start < 0) return ''
  const rest = raw.slice(start + marker.length)
  const next = rest.indexOf('__NENUX_')
  return (next >= 0 ? rest.slice(0, next) : rest).trim()
}

export async function readDistroData(
  distro: string,
  issues: SnapshotIssue[]
): Promise<DistroData> {
  const empty: DistroData = {
    ip: null,
    kernel: null,
    systemd: false,
    ports: [],
    containers: [],
    engineVersion: null,
    engineLatencyMs: null,
    cockpitVersion: null,
    probeFailed: false
  }

  const result = await run(
    'wsl.exe',
    ['-d', distro, '-u', 'root', '-e', 'sh', '-c', DISTRO_SCRIPT],
    { timeoutMs: 12000, encoding: 'utf8' }
  )

  if (result.code !== 0 && !result.stdout.trim()) {
    issues.push({
      source: 'wsl distro probe',
      code: 'probe-failed',
      message: result.stderr.trim() || `exit ${result.code}`
    })
    return { ...empty, probeFailed: true }
  }

  const ip = parseFirstIpv4(section(result.stdout, 'IP'))
  const kernel = parseKernel(section(result.stdout, 'KERNEL'))
  const systemd = section(result.stdout, 'SYSTEMD').includes('yes')
  const ports = parseListeningPorts(section(result.stdout, 'PORTS'))
  const containers = parseDockerPs(section(result.stdout, 'DOCKER'))

  const engineStarted = Date.now()
  const engine = await run(
    'wsl.exe',
    ['-d', distro, '-u', 'root', '-e', 'docker', 'version', '--format', '{{.Server.Version}}'],
    { timeoutMs: 5000, encoding: 'utf8' }
  )
  const engineVersion = engine.code === 0 ? engine.stdout.trim() || null : null
  const engineRoundTrip = Date.now() - engineStarted

  let cockpitVersion: string | null = null
  const dpkg = await run(
    'wsl.exe',
    ['-d', distro, '-u', 'root', '-e', 'dpkg-query', '-W', '-f=${Version}', 'cockpit'],
    { timeoutMs: 5000, encoding: 'utf8' }
  )
  if (dpkg.code === 0) {
    cockpitVersion = dpkg.stdout.trim() || null
  } else {
    const fallback = await run(
      'wsl.exe',
      ['-d', distro, '-u', 'root', '-e', '/usr/lib/cockpit/cockpit-ws', '--version'],
      { timeoutMs: 5000, encoding: 'utf8' }
    )
    cockpitVersion = fallback.code === 0 ? fallback.stdout.trim() || null : null
  }

  return {
    ip,
    kernel,
    systemd,
    ports,
    containers,
    engineVersion,
    engineLatencyMs: engineVersion ? engineRoundTrip : null,
    cockpitVersion,
    probeFailed: false
  }
}

export async function readPortProxy(): Promise<PortProxyRule[]> {
  const result = await run('netsh.exe', ['interface', 'portproxy', 'show', 'v4tov4'], {
    timeoutMs: 5000,
    encoding: 'utf8'
  })
  if (result.code !== 0) return []
  return parsePortProxy(result.stdout)
}

export function buildModules(
  data: DistroData | null,
  latencies: Map<number, number | null>
): ServerModuleInfo[] {
  const configured: ServerModuleInfo[] = SERVER_MODULES.map((definition) => {
    const container = definition.container
      ? data?.containers.find((item) => item.name === definition.container) ?? null
      : null
    const portOpen = definition.port ? latencies.get(definition.port) != null : false
    const containerUp = container ? /^Up\b/i.test(container.status) : false
    const running = definition.container ? containerUp || portOpen : portOpen
    const state = data?.probeFailed
      ? 'probe-failed'
      : running
        ? 'running'
        : definition.id === 'cockpit'
          ? data?.cockpitVersion
            ? 'stopped'
            : 'not-installed'
          : container
            ? 'stopped'
            : 'not-installed'

    return {
      id: definition.id,
      name: definition.name,
      kind: definition.kind,
      icon: definition.icon,
      version:
        definition.id === 'cockpit'
          ? data?.cockpitVersion ?? null
          : container
            ? imageVersion(container.image)
            : null,
      port: definition.port,
      container: definition.container,
      running,
      latencyMs: definition.port ? latencies.get(definition.port) ?? null : null,
      origin: 'configured',
      configured: true,
      state,
      image: container?.image ?? null
    }
  })

  configured.unshift({
    id: 'docker-engine',
    name: 'Docker Engine',
    kind: 'engine',
    icon: 'engine',
    version: data?.engineVersion ?? null,
    port: null,
    container: null,
    running: Boolean(data?.engineVersion),
    latencyMs: data?.engineLatencyMs ?? null,
    origin: 'configured',
    configured: true,
    state: data?.probeFailed
      ? 'probe-failed'
      : data?.engineVersion
        ? 'running'
        : 'not-installed',
    image: null
  })

  const configuredContainers = new Set(
    SERVER_MODULES.map((definition) => definition.container).filter(
      (name): name is string => Boolean(name)
    )
  )

  const detected: ServerModuleInfo[] = (data?.containers ?? [])
    .filter((container) => !configuredContainers.has(container.name))
    .slice(0, 30)
    .map((container) => {
      const port = container.ports[0] ?? null
      const running = /^Up\b/i.test(container.status)
      return {
        id: `detected-${container.name}`,
        name: container.name,
        kind: 'container',
        icon: 'app',
        version: imageVersion(container.image),
        port,
        container: container.name,
        running,
        latencyMs: port ? latencies.get(port) ?? null : null,
        origin: 'detected',
        configured: false,
        state: data?.probeFailed ? 'probe-failed' : running ? 'running' : 'stopped',
        image: container.image
      }
    })

  return [...configured, ...detected]
}
