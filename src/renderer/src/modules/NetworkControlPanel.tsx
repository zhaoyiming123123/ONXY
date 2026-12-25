import { useEffect, useState } from 'react'
import { LockKeyhole, Wifi, WifiOff } from 'lucide-react'
import type {
  NetworkAdapterAction,
  NetworkControlState
} from '@shared/types/networkControl'
import { Button } from '../components/ui'
import styles from './networkControl.module.css'

function errorText(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause)
  return message.replace(/^Error invoking remote method '[^']+':\s*/i, '')
}

function statusLabel(status: string): string {
  if (status === 'Up') return '网络已连接'
  if (status === 'Disabled') return '网络已断开'
  if (status === 'Disconnected') return '网络未连接'
  return status || '状态未知'
}

function statusTone(status: string): string {
  if (status === 'Up') return ''
  if (status === 'Disabled') return styles.statusPillWarn
  return styles.statusPillMuted
}

export function NetworkControlPanel() {
  const [state, setState] = useState<NetworkControlState | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<NetworkAdapterAction | null>(null)

  async function load(): Promise<void> {
    setLoading(true)
    setError(null)
    try {
      setState(await window.nenux.networkControl.get())
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const selected = state?.adapters.find((item) => item.name === state.selectedAdapter) ?? null
  const recovery =
    state?.disabledAdapter
      ? state.adapters.find((item) => item.name === state.disabledAdapter) ?? null
      : null
  const recoveryMissing = Boolean(state?.disabledAdapter && !recovery)

  async function selectAdapter(name: string): Promise<void> {
    setBusy(true)
    setError(null)
    setConfirm(null)
    try {
      setState(await window.nenux.networkControl.select(name))
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  async function runAction(action: NetworkAdapterAction, adapterName: string): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      const result = await window.nenux.networkControl.set(adapterName, action)
      if (result.state) setState(result.state)
      if (!result.ok) setError(result.message ?? '适配器操作失败')
      setConfirm(null)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={styles.section}>
      <div className={styles.head}>
        <div>
          <h2 className={styles.title}>网络控制</h2>
          <p className={styles.sub}>
            只控制选定的网络适配器；用于需要暂时断网的游戏或反作弊更新场景。
          </p>
        </div>
        <Button size="sm" variant="ghost" disabled={loading || busy} onClick={() => void load()}>
          {loading ? '读取中…' : '刷新状态'}
        </Button>
      </div>

      {recoveryMissing ? (
        <div className={styles.recovery}>
          <span>上次断网记录仍在，但受控适配器当前不存在。请检查设备后恢复。</span>
        </div>
      ) : recovery && recovery.status === 'Disabled' ? (
        <div className={styles.recovery}>
          <span>
            上次断网尚未恢复：{recovery.name}。程序重启或异常退出后仍保留此入口。
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void runAction('enable', recovery.name)}
          >
            恢复网络
          </Button>
        </div>
      ) : null}

      {state && state.adapters.length > 0 ? (
        <>
          <div className={[styles.panel, selected?.status === 'Disabled' ? styles.panelDanger : '']
            .filter(Boolean)
            .join(' ')}>
            <div className={styles.main}>
              <div className={styles.statusRow}>
                <span
                  className={[styles.statusPill, selected ? statusTone(selected.status) : styles.statusPillMuted]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <span className={styles.statusDot} />
                  {selected ? statusLabel(selected.status) : '尚未选择适配器'}
                </span>
                <span className={styles.statusText}>
                  {state.elevated ? '当前进程已具备管理员权限' : '断网/恢复时由 Windows UAC 授权'}
                </span>
              </div>

              <div className={styles.selectRow}>
                <select
                  className={styles.select}
                  value={state.selectedAdapter ?? ''}
                  disabled={busy}
                  onChange={(event) => void selectAdapter(event.target.value)}
                >
                  {state.adapters.map((adapter) => (
                    <option key={adapter.name} value={adapter.name}>
                      {adapter.name} · {adapter.status}
                      {adapter.physical ? '' : ' · 虚拟'}
                    </option>
                  ))}
                </select>
                {selected?.status === 'Up' ? (
                  <Wifi size={17} strokeWidth={1.6} aria-hidden="true" />
                ) : (
                  <WifiOff size={17} strokeWidth={1.6} aria-hidden="true" />
                )}
              </div>

              {selected ? (
                <div className={styles.adapterMeta}>
                  <span>{selected.description}</span>
                  <span>{selected.physical ? '物理适配器' : '虚拟适配器'}</span>
                  {selected.macAddress ? (
                    <code>{selected.macAddress}</code>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className={styles.actions}>
              {selected?.status === 'Disabled' ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !selected}
                  onClick={() => setConfirm('enable')}
                  icon={<Wifi size={14} strokeWidth={1.8} aria-hidden="true" />}
                >
                  恢复网络
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy || !selected}
                  onClick={() => setConfirm('disable')}
                  icon={<WifiOff size={14} strokeWidth={1.8} aria-hidden="true" />}
                >
                  断开网络
                </Button>
              )}
              <span className={styles.actionsHint}>
                <LockKeyhole size={10} strokeWidth={1.8} aria-hidden="true" /> 仅作用于当前选择，
                不会批量禁用适配器
              </span>
            </div>
          </div>

          {confirm && selected ? (
            <div className={styles.confirm}>
              <span>
                {confirm === 'disable'
                  ? `确认断开「${selected.name}」？当前网络可能立即中断；恢复入口会保留。`
                  : `确认恢复「${selected.name}」？Windows 可能弹出管理员授权窗口。`}
              </span>
              <div className={styles.confirmActions}>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm(null)}>
                  取消
                </Button>
                <Button
                  size="sm"
                  variant={confirm === 'disable' ? 'danger' : 'secondary'}
                  disabled={busy}
                  onClick={() => void runAction(confirm, selected.name)}
                >
                  {busy ? '执行中…' : '确认'}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <div className={styles.empty}>
          {loading ? '读取网络适配器…' : '未检测到可控制的网络适配器。'}
        </div>
      )}

      {error ? <p className={styles.error}>{error}</p> : null}
    </section>
  )
}
