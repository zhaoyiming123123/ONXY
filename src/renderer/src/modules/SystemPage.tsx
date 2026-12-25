import { useState } from 'react'
import type { SystemOpenTarget, SystemSnapshot } from '@shared/types/system'
import { Button, InlineError } from '../components/ui'
import { WINDOWS_LOGO } from '../lib/brands'
import { formatUptime } from '../lib/format'
import { useProfileSnapshot } from '../lib/staticProfile'
import { BrandMark, ProfileHeader, SpecRow, Value } from './profileParts'
import styles from './profile.module.css'

const load = (): Promise<SystemSnapshot> => window.nenux.system.refresh()

/**
 * 物理像素分辨率：CSS 像素 × 缩放因子，不依赖任何系统探测。
 * DIP 与缩放因子的换算会带来 ±1 取整误差，物理分辨率按偶数对齐修正。
 */
function readResolution(): string | null {
  const snap = (value: number): number => Math.round(value / 2) * 2
  const width = snap(window.screen.width * window.devicePixelRatio)
  const height = snap(window.screen.height * window.devicePixelRatio)
  if (width <= 0 || height <= 0) return null
  return `${width} × ${height}`
}

export function SystemPage() {
  const { snapshot, busy, error, refresh } = useProfileSnapshot('system', load)
  const [openError, setOpenError] = useState<string | null>(null)
  const data = snapshot?.data

  const windowsLogo =
    data?.productName && /windows/i.test(data.productName) ? WINDOWS_LOGO : null

  const uptime =
    data?.uptimeSeconds !== null && data?.uptimeSeconds !== undefined
      ? formatUptime(data.uptimeSeconds)
      : null

  async function open(target: SystemOpenTarget): Promise<void> {
    setOpenError(null)
    try {
      await window.nenux.system.open(target)
    } catch (cause) {
      setOpenError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  return (
    <div className={styles.page}>
      <ProfileHeader
        eyebrow="ONXY / 系统档案"
        title="系统"
        updatedAt={snapshot?.fetchedAt ?? null}
        busy={busy}
        onRefresh={() => void refresh()}
      />

      {error ? <InlineError>读取失败：{error}</InlineError> : null}

      <section className={styles.hero}>
        <div>
          <BrandMark logo={windowsLogo} />
          <h2 className={styles.model}>
            {data?.productName ?? <span className={styles.modelMuted}>暂不可用</span>}
          </h2>
          <p className={styles.modelSub}>
            {data?.version ? `功能更新 ${data.version}` : '来自本机 Windows 版本注册表'}
          </p>
        </div>

        <div className={styles.aside}>
          <span className={styles.asideLabel}>Build</span>
          <span className={styles.asideValue}>
            <Value>{data?.build}</Value>
          </span>
          <span className={styles.asideModel}>
            系统架构 {data?.arch ?? '—'}
          </span>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>机器与运行</h2>
        </div>
        <div className={styles.specs}>
          <SpecRow label="电脑名称">
            <Value>{data?.hostname}</Value>
          </SpecRow>
          <SpecRow label="系统架构">
            <Value>{data?.arch}</Value>
          </SpecRow>
          <SpecRow label="开机时长">
            <Value>{uptime}</Value>
          </SpecRow>
          <SpecRow label="显示分辨率">
            <Value>{readResolution()}</Value>
          </SpecRow>
          <SpecRow label="ONXY 版本">
            <Value>{data?.appVersion}</Value>
          </SpecRow>
        </div>
      </section>

      <div className={styles.actions}>
        <Button size="sm" variant="secondary" onClick={() => void open('about')}>
          Windows 设置
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void open('display')}>
          显示设置
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => window.dispatchEvent(new Event('onxy:replay-splash'))}
        >
          重播启动动画
        </Button>
        {openError ? <span className={styles.actionHint}>{openError}</span> : null}
      </div>

      <p className={styles.note}>
        开机时只显示上次保存的缓存；点击刷新才会读取一次注册表与系统信息。
      </p>
    </div>
  )
}
