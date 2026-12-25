import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import type { StorageOpenTarget, StorageSnapshot } from '@shared/types/storage'
import { QuickAccess } from '../components/QuickAccess'
import { Button, InlineError } from '../components/ui'
import { formatBytes } from '../lib/format'
import { useProfileSnapshot } from '../lib/staticProfile'
import styles from './storage.module.css'

const load = (): Promise<StorageSnapshot> => window.nenux.storage.refresh()
const RING_RADIUS = 86
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function formatStamp(iso: string | null): string {
  if (!iso) return '尚未读取'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '尚未读取'
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `更新于 ${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function formatPercent(value: number): string {
  return `${Math.round(value * 10) / 10}%`
}

export function StoragePage() {
  const { snapshot, busy, error, refresh } = useProfileSnapshot('storage-v1', load)
  const [openError, setOpenError] = useState<string | null>(null)

  const volumes = snapshot?.data.volumes ?? []
  const tencentPath = snapshot?.data.tencentCleanupPath ?? null
  const issues = snapshot?.issues ?? []

  const totalBytes = volumes.reduce((sum, volume) => sum + volume.totalBytes, 0)
  const freeBytes = volumes.reduce((sum, volume) => sum + volume.freeBytes, 0)
  const usedBytes = Math.max(0, totalBytes - freeBytes)
  const overallPercent = totalBytes > 0 ? (usedBytes / totalBytes) * 100 : null

  const fullest = volumes.reduce<{ letter: string; percent: number } | null>((best, volume) => {
    if (volume.totalBytes <= 0) return best
    const percent = ((volume.totalBytes - volume.freeBytes) / volume.totalBytes) * 100
    if (!best || percent > best.percent) return { letter: volume.letter, percent }
    return best
  }, null)

  const ringPercent = overallPercent ?? 0
  const ringOffset = RING_CIRCUMFERENCE * (1 - Math.min(100, Math.max(0, ringPercent)) / 100)

  async function open(target: StorageOpenTarget): Promise<void> {
    setOpenError(null)
    try {
      await window.nenux.storage.open(target)
    } catch (cause) {
      setOpenError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ONXY / Storage</p>
          <h1 className={styles.title}>存储</h1>
        </div>
        <div className={styles.headerSide}>
          <span className={styles.stamp}>{formatStamp(snapshot?.fetchedAt ?? null)}</span>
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

      {error ? <InlineError>读取失败：{error}</InlineError> : null}
      {issues.length > 0 ? (
        <InlineError>容量读取失败：{issues[0].message}。不会用假数据填充。</InlineError>
      ) : null}

      <div className={styles.content}>
        <section className={styles.overview}>
          <div className={styles.overviewMain}>
            <span className={styles.label}>总容量</span>
            <div className={styles.total}>
              {totalBytes > 0 ? (
                formatBytes(totalBytes)
              ) : (
                <span className={styles.muted}>暂不可用</span>
              )}
            </div>
            <div className={styles.stats}>
              <div>
                <div className={styles.statValue}>
                  {totalBytes > 0 ? formatBytes(usedBytes) : '—'}
                </div>
                <div className={styles.statLabel}>已用</div>
              </div>
              <div>
                <div className={styles.statValue}>
                  {totalBytes > 0 ? formatBytes(freeBytes) : '—'}
                </div>
                <div className={styles.statLabel}>可用</div>
              </div>
              <div>
                <div className={styles.statValue}>{snapshot ? volumes.length : '—'}</div>
                <div className={styles.statLabel}>磁盘卷</div>
              </div>
            </div>
          </div>

          <div className={styles.ringWrap}>
            <svg className={styles.ring} viewBox="0 0 220 220" aria-hidden="true">
              <circle className={styles.ringTrack} cx="110" cy="110" r={RING_RADIUS} />
              <circle
                className={[
                  styles.ringUsed,
                  overallPercent !== null && overallPercent >= 90 ? styles.ringUsedHigh : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                cx="110"
                cy="110"
                r={RING_RADIUS}
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className={styles.ringCenter}>
              <span className={styles.ringValue}>
                {overallPercent === null ? '—' : formatPercent(overallPercent)}
              </span>
              <span className={styles.ringLabel}>总体使用率</span>
            </div>
          </div>

          <div className={styles.overviewAside}>
            <span className={styles.label}>容量状态</span>
            <span className={styles.asideValue}>{snapshot ? `${volumes.length} 个卷` : '—'}</span>
            <span className={styles.asideSub}>
              {fullest ? `最满 ${fullest.letter} · ${formatPercent(fullest.percent)}` : '尚无容量数据'}
            </span>
            <span className={styles.asideHint}>
              {totalBytes > 0 ? `剩余 ${formatBytes(freeBytes)}` : '刷新后读取真实容量'}
            </span>
          </div>
        </section>

        <section className={styles.analysis}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>磁盘空间分析</h2>
            <span className={styles.sectionMeta}>
              {snapshot ? `${volumes.length} 个卷 · 按真实容量比例` : '尚未读取'}
            </span>
          </div>

          {volumes.length > 0 ? (
            <>
              <div className={styles.spectrum} aria-label="磁盘容量比例">
                {volumes.map((volume) => (
                  <span
                    key={`spectrum-${volume.letter}`}
                    className={styles.spectrumSegment}
                    style={{
                      width: `${totalBytes > 0 ? (volume.totalBytes / totalBytes) * 100 : 0}%`
                    }}
                    title={`${volume.letter} ${formatBytes(volume.totalBytes)}`}
                  />
                ))}
              </div>

              <div className={styles.volumeGrid}>
                {volumes.map((volume) => {
                  const used = Math.max(0, volume.totalBytes - volume.freeBytes)
                  const percent =
                    volume.totalBytes > 0 ? (used / volume.totalBytes) * 100 : 0
                  const high = percent >= 90
                  const driveLabel =
                    volume.label || (volume.driveType === 2 ? '可移动磁盘' : '本地磁盘')
                  return (
                    <article
                      key={volume.letter}
                      className={[styles.volumeCard, high ? styles.volumeCardHigh : '']
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <div className={styles.volumeHead}>
                        <span className={styles.letter}>{volume.letter}</span>
                        <span className={styles.volumeName}>{driveLabel}</span>
                        <span className={styles.volumePercent}>{formatPercent(percent)}</span>
                      </div>

                      <div className={styles.volumeBar}>
                        <div
                          className={[styles.volumeFill, high ? styles.volumeFillHigh : '']
                            .filter(Boolean)
                            .join(' ')}
                          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
                        />
                      </div>

                      <div className={styles.volumeStats}>
                        <div>
                          <span className={styles.volumeStatLabel}>已用</span>
                          <span className={styles.volumeStatValue}>{formatBytes(used)}</span>
                        </div>
                        <div>
                          <span className={styles.volumeStatLabel}>可用</span>
                          <span className={styles.volumeStatValue}>
                            {formatBytes(volume.freeBytes)}
                          </span>
                        </div>
                        <div>
                          <span className={styles.volumeStatLabel}>总量</span>
                          <span className={styles.volumeStatValue}>
                            {formatBytes(volume.totalBytes)}
                          </span>
                        </div>
                      </div>

                      <div className={styles.volumeFoot}>
                        <span>{volume.filesystem || '文件系统未知'}</span>
                        <span className={high ? styles.volumeHighBadge : ''}>
                          {high ? '接近满载' : driveLabel}
                        </span>
                      </div>
                    </article>
                  )
                })}
              </div>
            </>
          ) : (
            <div className={styles.empty}>
              {snapshot
                ? '未读取到本地卷。'
                : '尚未读取存储信息，点击右上方「刷新」读取一次。'}
            </div>
          )}
        </section>

        <section className={styles.tools}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>系统存储工具</h2>
            <span className={styles.sectionMeta}>只打开已有工具</span>
          </div>
          <div className={styles.toolLinks}>
            <Button size="sm" variant="ghost" onClick={() => void open('diskmgmt')}>
              磁盘管理
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void open('cleanmgr')}>
              磁盘清理
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void open('storagesense')}>
              存储感知
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!tencentPath}
              title={tencentPath ? tencentPath : '未检测到腾讯电脑管家'}
              onClick={() => void open('tencent')}
            >
              腾讯电脑管家清理
            </Button>
          </div>
          {openError ? <p className={styles.note}>{openError}</p> : null}
          <p className={styles.note}>
            本页不轮询、不后台扫描；进入时只显示上次缓存，点击刷新才读取一次。应用内不执行删除或清理。
          </p>
        </section>

        <QuickAccess
          storageKey="nenux.storage.shortcuts.v1"
          title="STORAGE QUICK ACCESS"
          subtitle="存储快捷工具"
          pickerTitle="选择存储快捷工具"
        />
      </div>
    </div>
  )
}
