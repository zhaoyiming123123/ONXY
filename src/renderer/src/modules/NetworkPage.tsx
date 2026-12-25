import { useState, type ReactNode } from 'react'
import { Activity, Network, RefreshCw, Settings2, SlidersHorizontal } from 'lucide-react'
import type { NetworkOpenTarget, NetworkSnapshot } from '@shared/types/network'
import { ActionTile } from '../components/ActionTile'
import { QuickAccess } from '../components/QuickAccess'
import { Button, InlineError } from '../components/ui'
import { useProfileSnapshot } from '../lib/staticProfile'
import { formatUpdated } from './profileParts'
import styles from './netsec.module.css'

const load = (): Promise<NetworkSnapshot> => window.nenux.network.refresh()

function Address({ value }: { value?: string | null }): ReactNode {
  return value ? <>{value}</> : <span className={styles.muted}>暂不可用</span>
}

export function NetworkPage() {
  const { snapshot, busy, error, refresh } = useProfileSnapshot('network', load)
  const [openError, setOpenError] = useState<string | null>(null)
  const data = snapshot?.data

  const hasInterface = Boolean(data?.name)
  const hasAddress = Boolean(data?.ipv4)
  const statusText =
    snapshot === null
      ? '尚未读取'
      : hasInterface
        ? hasAddress
          ? '已发现活动接口'
          : '接口已枚举，地址缺失'
        : '未发现活动接口'

  async function open(target: NetworkOpenTarget): Promise<void> {
    setOpenError(null)
    try {
      await window.nenux.network.open(target)
    } catch (cause) {
      setOpenError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ONXY / 网络档案</p>
          <h1 className={styles.title}>网络</h1>
        </div>
        <div className={styles.headerSide}>
          <span className={styles.stamp}>{formatUpdated(snapshot?.fetchedAt ?? null)}</span>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => void refresh()}
            icon={
              <RefreshCw
                className={busy ? styles.spin : ''}
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            }
          >
            {busy ? '读取中…' : '刷新'}
          </Button>
        </div>
      </header>

      {error ? (
        <div className={styles.alert}>
          <InlineError>读取失败：{error}</InlineError>
        </div>
      ) : null}
      {snapshot && snapshot.issues.length > 0 ? (
        <div className={styles.alert}>
          <InlineError>接口读取提示：{snapshot.issues[0].message}</InlineError>
        </div>
      ) : null}

      <div className={styles.content}>
        <section className={styles.summary}>
          <div className={styles.summaryMain}>
            <span className={styles.label}>活动接口</span>
            <h2 className={styles.primary}>
              {data?.name ?? (
                <span className={styles.primaryMuted}>
                  {snapshot ? '未发现活动接口' : '尚未读取'}
                </span>
              )}
            </h2>
            <p className={styles.summarySub}>
              来自本机网络接口表的静态地址；不访问外网，也不判断是否已连接。
            </p>
            <div className={styles.statusRow}>
              <span
                className={[
                  styles.statusPill,
                  hasInterface && hasAddress ? '' : styles.statusPillMuted
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <Activity size={12} strokeWidth={1.7} aria-hidden="true" />
                {statusText}
              </span>
              <span className={styles.statusNote}>连接状态未检测</span>
            </div>
          </div>

          <div className={styles.aside}>
            <span className={styles.label}>IPv4 地址</span>
            <span className={styles.asideValue}>
              <Address value={data?.ipv4} />
            </span>
            <span className={styles.asideSub}>
              {hasInterface ? '本机接口地址 · 手动刷新' : '尚未读取本机接口'}
            </span>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>连接信息</h2>
            <span className={styles.sectionMeta}>本机接口表</span>
          </div>
          <div className={styles.facts}>
            <div className={styles.fact}>
              <span className={styles.factLabel}>子网掩码</span>
              <span className={styles.factValue}>
                <Address value={data?.subnetMask} />
              </span>
            </div>
            <div className={styles.fact}>
              <span className={styles.factLabel}>IPv6 地址</span>
              <span className={styles.factValue}>
                <Address value={data?.ipv6} />
              </span>
            </div>
            <div className={styles.fact}>
              <span className={styles.factLabel}>数据来源</span>
              <span className={`${styles.factValue} ${styles.factValueSoft}`}>
                os.networkInterfaces()
              </span>
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>网络入口</h2>
            <span className={styles.sectionMeta}>打开 Windows 现有设置</span>
          </div>
          <div className={styles.tiles}>
            <ActionTile
              icon={Settings2}
              title="网络和 Internet 设置"
              description="打开 Windows 网络、代理与连接设置"
              onClick={() => void open('network')}
            />
            <ActionTile
              icon={SlidersHorizontal}
              title="代理设置"
              description="打开 Windows 代理配置"
              onClick={() => void open('proxy')}
            />
            <ActionTile
              icon={Network}
              title="网络适配器"
              description="打开控制面板的网络连接列表"
              onClick={() => void open('adapters')}
            />
          </div>
          {openError ? <p className={styles.errorLine}>{openError}</p> : null}
        </section>

        <QuickAccess
          storageKey="nenux.network.shortcuts.v1"
          title="NETWORK QUICK ACCESS"
          subtitle="网络快捷工具"
          pickerTitle="选择网络快捷工具"
        />

        <p className={styles.note}>
          只读取当前活动接口的静态地址；不测速、不测延迟，也不显示连接状态。进入页面只读上次缓存，
          点击刷新才重新读取一次。
        </p>
      </div>
    </div>
  )
}
