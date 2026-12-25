import type { Snapshot } from './common'

export interface WslDistro {
  name: string
  state: string
  version: number
  isDefault: boolean
}

export interface WslInfo {
  installed: boolean
  distros: WslDistro[]
  defaultDistro: string | null
  version: string | null
}

export type ServerModuleKind = 'container' | 'service' | 'engine'

export type ServerModuleOrigin = 'configured' | 'detected'

export type ServerModuleState = 'running' | 'stopped' | 'not-installed' | 'probe-failed'

export interface ServerModuleInfo {
  id: string
  name: string
  kind: ServerModuleKind
  icon: 'docker' | 'cockpit' | 'app' | 'engine'
  version: string | null
  port: number | null
  container: string | null
  running: boolean
  latencyMs: number | null
  /** configured = 项目预设；detected = Docker 中实际发现但未配置。 */
  origin: ServerModuleOrigin
  configured: boolean
  state: ServerModuleState
  /** Docker 容器镜像；非容器为 null。 */
  image: string | null
}

export interface PortProxyRule {
  listenPort: number
  connectAddress: string
  connectPort: number
}

export interface ServerInfo {
  wsl: WslInfo
  ip: string | null
  kernel: string | null
  systemd: boolean
  modules: ServerModuleInfo[]
  portProxy: PortProxyRule[]
  /** null = 无法判断 */
  portProxyMatches: boolean | null
}

export type ServerSnapshot = Snapshot<ServerInfo>

export type StartPhase =
  | 'idle'
  | 'wsl'
  | 'docker-engine'
  | 'containers'
  | 'cockpit'
  | 'health'
  | 'done'
  | 'error'

export type StartStepStatus = 'pending' | 'running' | 'ok' | 'error' | 'skipped'

export interface StartStep {
  id: StartPhase
  label: string
  status: StartStepStatus
  message?: string
}

export interface ServerStartState {
  running: boolean
  phase: StartPhase
  progress: number
  steps: StartStep[]
  error: string | null
  startedAt: string | null
  finishedAt: string | null
}
