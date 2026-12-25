import { useState } from 'react'
import { Flame, RefreshCw, Shield, ShieldAlert, ShieldCheck } from 'lucide-react'
import type { SecurityOpenTarget, SecuritySnapshot } from '@shared/types/security'
import { ActionTile } from '../components/ActionTile'
import { QuickAccess } from '../components/QuickAccess'
import { Button, InlineError } from '../components/ui'
import { useProfileSnapshot } from '../lib/staticProfile'
import { formatUpdated } from './profileParts'
import styles from './security.module.css'

const load = (): Promise<SecuritySnapshot> => window.nenux.security.refresh()

export function SecurityPage() {
  const { snapshot, busy, error, refresh } = useProfileSnapshot('security', load)
  const [openError, setOpenError] = useState<string | null>(null)

  const tencentPath = snapshot?.data.tencentPath ?? null
  const probeFailed = Boolean(snapshot && snapshot.issues.length > 0)
  const tencentMissing = snapshot !== null && !tencentPath

  const detectionText =
    snapshot === null
      ? '正在准备本机安全入口'
      : tencentPath
        ? '已检测到腾讯电脑管家'
        : probeFailed
          ? '本机入口检测未完成'
          : '未检测到腾讯电脑管家'

  const tencentDescription =
    snapshot === null
      ? '打开时自动检测本机安装路径'
      : tencentPath
        ? '已检测到本机安装'
        : probeFailed
          ? '检测失败；点击刷新重试'
          : '未检测到安装；点击刷新重试'

  const tencentBadge = tencentPath
    ? undefined
    : snapshot
      ? probeFailed
        ? '检测失败'
        : '未检测到'
      : undefined

  async function open(target: SecurityOpenTarget): Promise<void> {
    setOpenError(null)
    try {
      await window.nenux.security.open(target)
    } catch (cause) {
      setOpenError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function openWindowsUpdate(): Promise<void> {
    setOpenError(null)
    try {
      await window.nenux.system.open('windowsupdate')
    } catch (cause) {
      setOpenError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ONXY / 安全入口</p>
          <h1 className={styles.title}>安全</h1>
        </div>
        <div className={styles.headerSide}>
          <span className={styles.stamp}>
            {snapshot ? formatUpdated(snapshot.fetchedAt) : '点击刷新更新'}
          </span>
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
      {probeFailed ? (
        <div className={styles.alert}>
          <InlineError>安全入口读取提示：{snapshot?.issues[0]?.message}</InlineError>
        </div>
      ) : null}

      <div className={styles.content}>
        <section className={styles.hero}>
          <div className={styles.heroMain}>
            <span className={styles.label}>系统安全中心</span>
            <h2 className={styles.primary}>安全与防护设置</h2>
            <p className={styles.sub}>
              集中打开已安装的安全软件、防火墙与 Windows 更新等系统防护入口。
            </p>
            <div className={styles.statusRow}>
              <span
                className={[styles.statusPill, snapshot ? '' : styles.statusPillMuted]
                  .filter(Boolean)
                  .join(' ')}
              >
                <ShieldCheck size={12} strokeWidth={1.7} aria-hidden="true" />
                {snapshot ? '安全入口已就绪' : '正在加载安全入口'}
              </span>
              <span className={styles.statusNote}>{detectionText}</span>
            </div>
          </div>

          <div className={styles.statusPanel}>
            <span className={styles.statusIcon}>
              <ShieldAlert size={22} strokeWidth={1.6} aria-hidden="true" />
            </span>
            <span className={styles.label}>防护入口</span>
            <span className={styles.statusValue}>系统工具入口</span>
            <span className={styles.statusHint}>
              安全软件、防火墙与系统更新可从下方直接打开。
            </span>
          </div>
        </section>

        <section className={styles.groups}>
          <div className={`${styles.groupPanel} ${styles.groupPanelAccent}`}>
            <div className={styles.groupHead}>
              <span className={styles.groupIcon}>
                <ShieldCheck size={18} strokeWidth={1.6} aria-hidden="true" />
              </span>
              <h2 className={styles.groupTitle}>安全软件</h2>
              <span className={styles.groupMeta}>常用入口</span>
            </div>
            <div className={styles.groupTiles}>
              <ActionTile
                icon={ShieldCheck}
                title="Windows 安全中心"
                description="打开 Windows 安全中心与 Defender"
                onClick={() => void open('windowssecurity')}
              />
              <ActionTile
                icon={Shield}
                title="腾讯电脑管家"
                description={tencentDescription}
                badge={tencentBadge}
                disabled={tencentMissing}
                disabledReason="未找到可用的腾讯电脑管家路径"
                onClick={() => void open('tencent')}
              />
            </div>
          </div>

          <div className={styles.groupPanel}>
            <div className={styles.groupHead}>
              <span className={styles.groupIcon}>
                <Shield size={18} strokeWidth={1.6} aria-hidden="true" />
              </span>
              <h2 className={styles.groupTitle}>系统防护</h2>
              <span className={styles.groupMeta}>Windows 设置</span>
            </div>
            <div className={styles.groupTiles}>
              <ActionTile
                icon={Flame}
                title="防火墙与网络保护"
                description="打开控制面板的防火墙设置"
                onClick={() => void open('firewall')}
              />
              <ActionTile
                icon={RefreshCw}
                title="Windows 更新"
                description="打开 Windows 更新页面"
                onClick={() => void openWindowsUpdate()}
              />
            </div>
          </div>
        </section>

        {openError ? <p className={styles.errorLine}>{openError}</p> : null}

        <QuickAccess
          storageKey="nenux.security.shortcuts.v1"
          title="SECURITY QUICK ACCESS"
          subtitle="安全快捷工具"
          pickerTitle="选择安全快捷工具"
        />

        <p className={styles.note}>
          以上入口会打开对应的系统设置或已安装的安全软件；实际防护状态以各软件页面为准。
        </p>
      </div>
    </div>
  )
}
