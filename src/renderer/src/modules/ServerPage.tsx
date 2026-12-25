import { useEffect, useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import type {
  ServerModuleInfo,
  ServerSnapshot,
  ServerStartState,
  StartStep
} from '@shared/types/server'
import { Badge, Button, EmptyState, InlineError, StatusDot } from '../components/ui'
import { BrandIcon } from '../components/BrandIcon'
import { formatDateTime } from '../lib/format'
import { useAutoRefresh } from '../lib/refreshMode'
import styles from './server.module.css'

const RING_RADIUS = 88
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

const IDLE_STEPS: StartStep[] = [
  { id: 'wsl', label: '启动 WSL 发行版', status: 'pending' },
  { id: 'docker-engine', label: '启动 Docker 引擎', status: 'pending' },
  { id: 'containers', label: '启动容器', status: 'pending' },
  { id: 'cockpit', label: '启动 Cockpit', status: 'pending' },
  { id: 'health', label: '健康检查', status: 'pending' }
]

function stepTone(status: StartStep['status']): 'ok' | 'error' | 'accent' | 'muted' {
  if (status === 'ok') return 'ok'
  if (status === 'error') return 'error'
  if (status === 'running') return 'accent'
  return 'muted'
}

function stepLabel(status: StartStep['status']): string {
  if (status === 'ok') return '完成'
  if (status === 'skipped') return '跳过'
  if (status === 'running') return '进行中'
  if (status === 'error') return '失败'
  return '等待'
}

function moduleIcon(module: ServerModuleInfo): 'ubuntu' | 'docker' | 'cockpit' | 'app' | 'engine' {
  if (module.icon === 'docker') return 'docker'
  if (module.icon === 'cockpit') return 'cockpit'
  if (module.icon === 'engine') return 'engine'
  return 'app'
}

function moduleStateLabel(module: ServerModuleInfo): string {
  if (module.state === 'probe-failed') return '检测失败'
  if (module.state === 'not-installed') return '未检测到'
  if (module.state === 'stopped') return '未运行'
  return '运行中'
}

function moduleStateTone(module: ServerModuleInfo): 'ok' | 'warn' | 'error' | 'muted' {
  if (module.state === 'probe-failed') return 'error'
  if (module.state === 'not-installed') return 'muted'
  if (module.state === 'stopped') return 'warn'
  return 'ok'
}

export function ServerPage() {
  const [snapshot, setSnapshot] = useState<ServerSnapshot | null>(null)
  const [startState, setStartState] = useState<ServerStartState | null>(null)
  const [loading, setLoading] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function load(force: boolean): Promise<void> {
    setLoading(true)
    setError(null)
    try {
      const next = force
        ? await window.nenux.server.refresh()
        : await window.nenux.server.get()
      setSnapshot(next)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setLoading(false)
    }
  }

  useAutoRefresh('server', () => load(true))

  useEffect(() => {
    void load(false)
    void window.nenux.server
      .startState()
      .then(setStartState)
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!starting) return
    let cancelled = false

    const timer = window.setInterval(() => {
      void window.nenux.server
        .startState()
        .then((state) => {
          if (cancelled) return
          setStartState(state)
          if (!state.running) {
            setStarting(false)
            void load(true)
          }
        })
        .catch(() => undefined)
    }, 600)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [starting])

  async function start(): Promise<void> {
    setError(null)
    setStarting(true)
    try {
      const state = await window.nenux.server.start()
      setStartState(state)
      if (!state.running) {
        setStarting(false)
        await load(true)
      }
    } catch (cause) {
      setStarting(false)
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function cancel(): Promise<void> {
    try {
      await window.nenux.server.cancel()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const data = snapshot?.data
  const modules = data?.modules ?? []
  const configuredModules = modules.filter((module) => module.configured)
  const detectedModules = modules.filter((module) => !module.configured)
  const configuredRunning = configuredModules.filter((module) => module.running).length
  const allRunning = configuredModules.length > 0 && configuredRunning === configuredModules.length

  const latencies = modules
    .filter((module) => module.kind !== 'engine')
    .map((module) => module.latencyMs)
    .filter((value): value is number => value !== null)

  const averageLatency = useMemo(() => {
    if (latencies.length === 0) return null
    const sum = latencies.reduce((acc, value) => acc + value, 0)
    return Math.round((sum / latencies.length) * 10) / 10
  }, [latencies])

  const steps = startState?.steps ?? IDLE_STEPS
  const progress = starting
    ? (startState?.progress ?? 0) / 100
    : startState?.phase === 'done' || allRunning
      ? 1
      : 0

  const distro =
    data?.wsl.distros.find((item) => item.name === data.wsl.defaultDistro) ??
    data?.wsl.distros[0] ??
    null

  const primaryLabel = starting
    ? '启动中…'
    : allRunning
      ? '服务器运行中'
      : startState?.phase === 'error'
        ? '重试启动'
        : '启动服务器'

  const statusLabel = data
    ? `${configuredRunning}/${configuredModules.length} 已配置运行`
    : '读取中'

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ONXY / SERVER</p>
          <h1 className={styles.title}>服务器</h1>
        </div>
        <div className={styles.headerSide}>
          <span className={styles.stamp}>
            {snapshot ? formatDateTime(snapshot.fetchedAt) : '尚未读取'}
          </span>
          <Button
            size="sm"
            variant="ghost"
            disabled={loading}
            onClick={() => void load(true)}
            icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
          >
            {loading ? '检测中…' : '重新检测'}
          </Button>
          <Badge tone={allRunning ? 'ok' : data ? 'warn' : 'muted'}>{statusLabel}</Badge>
        </div>
      </header>

      {error ? <InlineError>{error}</InlineError> : null}
      {snapshot && snapshot.issues.length > 0 ? (
        <InlineError>{snapshot.issues[0].message}</InlineError>
      ) : null}

      <section className={styles.heroPanel}>
        <div className={styles.ringColumn}>
          <div className={styles.ringWrap}>
            <svg className={styles.ring} viewBox="0 0 200 200" aria-hidden="true">
              <circle className={styles.ringTrack} cx="100" cy="100" r={RING_RADIUS} />
              <circle
                className={styles.ringProgress}
                cx="100"
                cy="100"
                r={RING_RADIUS}
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={RING_CIRCUMFERENCE * (1 - progress)}
              />
            </svg>
            <button
              type="button"
              className={[styles.startButton, starting ? styles.startButtonBusy : '']
                .filter(Boolean)
                .join(' ')}
              onClick={() => void start()}
              disabled={starting || allRunning}
            >
              <span className={styles.startTitle}>{primaryLabel}</span>
              <span className={styles.startHint}>
                {starting
                  ? `${Math.round(progress * 100)}%`
                  : averageLatency !== null
                    ? `平均 ${averageLatency} ms`
                    : 'WSL 本机服务'}
              </span>
            </button>
          </div>
        </div>

        <div className={styles.metaColumn}>
          <div className={styles.statusLine}>
            <Badge tone={allRunning ? 'ok' : data ? 'warn' : 'muted'}>{statusLabel}</Badge>
            <span className={styles.statusText}>
              {data ? `${detectedModules.length} 个未配置容器` : '等待读取'}
            </span>
          </div>

          <div className={styles.identity}>
            <BrandIcon id="ubuntu" size={42} label="Ubuntu" />
            <div>
              <div className={styles.identityName}>{data?.wsl.defaultDistro ?? 'WSL'}</div>
              <div className={styles.identityHint}>
                {distro
                  ? `${distro.name} · WSL${distro.version} · ${distro.state}`
                  : '未检测到发行版'}
              </div>
            </div>
          </div>

          <div className={styles.facts}>
            <div className={styles.fact}>
              <span className={styles.factLabel}>内核</span>
              <span className={styles.factValue}>{data?.kernel ?? '—'}</span>
            </div>
            <div className={styles.fact}>
              <span className={styles.factLabel}>WSL IP</span>
              <span className={styles.factValue}>{data?.ip ?? '—'}</span>
            </div>
            <div className={styles.fact}>
              <span className={styles.factLabel}>systemd</span>
              <span className={styles.factValue}>
                {data?.systemd ? '运行中' : '未作为 PID 1'}
              </span>
            </div>
            <div className={styles.fact}>
              <span className={styles.factLabel}>平均延迟</span>
              <span className={styles.factValue}>
                {averageLatency !== null ? `${averageLatency} ms` : '—'}
              </span>
            </div>
          </div>

          {starting ? (
            <div className={styles.cancelRow}>
              <Button variant="ghost" size="sm" onClick={() => void cancel()}>
                取消启动（已启动的进程不会回滚）
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      <section className={styles.stepsPanel}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>启动链路</h2>
          <span className={styles.sectionMeta}>真实启动状态</span>
        </div>
        <div className={styles.steps}>
          {steps.map((step) => (
            <div key={step.id} className={styles.step}>
              <StatusDot tone={stepTone(step.status)} label={stepLabel(step.status)} />
              <span className={styles.stepLabel}>{step.label}</span>
              {step.message ? <span className={styles.stepMessage}>{step.message}</span> : null}
            </div>
          ))}
        </div>

        {startState?.error ? (
          <div className={styles.errorLine}>
            <InlineError>{startState.error}</InlineError>
          </div>
        ) : null}
        {data && data.portProxyMatches === false ? (
          <div className={styles.errorLine}>
            <InlineError>
              portproxy 指向的 IP 与当前 WSL IP 不一致，局域网/本机转发可能失效。本程序不会修改
              portproxy，请手动更新规则。
            </InlineError>
          </div>
        ) : null}
      </section>

      <section className={styles.modules}>
        <div>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>已配置模块</h2>
            <span className={styles.sectionMeta}>
              版本来自容器镜像、dpkg 与 Docker 引擎
            </span>
          </div>
          {configuredModules.length > 0 ? (
            <div className={styles.moduleGrid}>
              {configuredModules.map((module) => (
                <article key={module.id} className={styles.moduleCard}>
                  <div className={styles.moduleHead}>
                    <BrandIcon id={moduleIcon(module)} size={24} />
                    <span className={styles.moduleName}>{module.name}</span>
                    <span className={styles.moduleBadge}>
                      <Badge tone={moduleStateTone(module)}>{moduleStateLabel(module)}</Badge>
                    </span>
                  </div>
                  <div className={styles.moduleVersion}>{module.version ?? '未知版本'}</div>
                  <div className={styles.moduleMeta}>
                    <span>{module.port !== null ? `:${module.port}` : 'CLI 往返'}</span>
                    <span>{module.latencyMs !== null ? `${module.latencyMs} ms` : '—'}</span>
                  </div>
                  <div className={styles.moduleFoot}>
                    <span className={styles.moduleImage}>{module.image ?? '本地服务'}</span>
                    <span className={styles.moduleImage}>
                      {module.container ? `容器 ${module.container}` : '非容器'}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              title="还没有模块数据"
              description="启动服务器或点击「重新检测」后显示真实模块、版本与延迟。"
              badge={<Badge tone="muted">待检测</Badge>}
            />
          )}
        </div>

        {detectedModules.length > 0 ? (
          <div>
            <div className={styles.sectionHead}>
              <h2 className={styles.sectionTitle}>新发现容器</h2>
              <span className={styles.sectionMeta}>
                Docker 中存在但未写入项目配置；不会自动添加或启动
              </span>
            </div>
            <div className={styles.moduleGrid}>
              {detectedModules.map((module) => (
                <article
                  key={module.id}
                  className={`${styles.moduleCard} ${styles.moduleCardDetected}`}
                >
                  <div className={styles.moduleHead}>
                    <BrandIcon id={moduleIcon(module)} size={24} />
                    <span className={styles.moduleName}>{module.name}</span>
                    <span className={styles.moduleBadge}>
                      <Badge tone={moduleStateTone(module)}>{moduleStateLabel(module)}</Badge>
                    </span>
                  </div>
                  <div className={styles.moduleVersion}>{module.version ?? '未知版本'}</div>
                  <div className={styles.moduleMeta}>
                    <span>{module.port !== null ? `:${module.port}` : '无宿主机端口'}</span>
                    <span>{module.latencyMs !== null ? `${module.latencyMs} ms` : '—'}</span>
                  </div>
                  <div className={styles.moduleFoot}>
                    <span className={styles.moduleImage}>{module.image ?? '容器'}</span>
                    <Badge tone="accent">新发现</Badge>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  )
}
