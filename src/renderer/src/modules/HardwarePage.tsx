import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import type { HardwareSnapshot, MemoryModuleInfo } from '@shared/types/hardware'
import { QuickAccess } from '../components/QuickAccess'
import { Button, InlineError } from '../components/ui'
import { cpuBrand, gpuBrand, memoryBrand, type BrandLogo } from '../lib/brands'
import { formatBytes } from '../lib/format'
import { useProfileSnapshot } from '../lib/staticProfile'
import styles from './hardware.module.css'

const load = (): Promise<HardwareSnapshot> => window.nenux.hardware.refresh()

function formatStamp(iso: string | null): string {
  if (!iso) return '尚未读取'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '尚未读取'
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `更新于 ${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function formatCapacity(bytes: number | null): string | null {
  if (bytes === null || !Number.isFinite(bytes) || bytes <= 0) return null
  const gb = bytes / 1024 ** 3
  return Number.isInteger(gb) ? `${gb} GB` : `${gb.toFixed(1)} GB`
}

function speedLines(module: MemoryModuleInfo): string[] {
  const lines: string[] = []
  if (module.speedMhz) lines.push(`标称 ${module.speedMhz} MHz`)
  if (module.configuredSpeedMhz) lines.push(`配置 ${module.configuredSpeedMhz} MHz`)
  if (module.partSpeedMhz && module.partSpeedMhz !== module.speedMhz) {
    lines.push(`型号标注 ${module.partSpeedMhz} MHz`)
  }
  return lines
}

function Muted({ children }: { children: ReactNode }) {
  return <span className={styles.modelMuted}>{children}</span>
}

function Value({ children }: { children?: ReactNode }) {
  const empty = children === null || children === undefined || children === ''
  return <>{empty ? <Muted>暂不可用</Muted> : children}</>
}

function Logo({ logo }: { logo: BrandLogo | null }) {
  if (!logo) return null
  return (
    <img
      className={[styles.logo, logo.plate ? styles.logoPlate : ''].join(' ')}
      src={logo.src}
      alt={logo.label}
      draggable={false}
    />
  )
}

export function HardwarePage() {
  const { snapshot, busy, error, refresh } = useProfileSnapshot('hardware-v2', load)

  const data = snapshot?.data
  const cpuModel = data?.cpuModel ?? null
  const gpuModel = data?.gpuModel ?? null
  const cpuLogo = cpuBrand(cpuModel)
  const gpuLogo = gpuBrand(gpuModel)

  const modules = data?.memoryModules ?? []
  const installedBytes = modules.reduce((sum, item) => sum + (item.capacityBytes ?? 0), 0)
  const totalBytes = installedBytes > 0 ? installedBytes : (data?.memoryTotalBytes ?? null)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ONXY / Hardware</p>
          <h1 className={styles.title}>硬件</h1>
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

      <div key={snapshot?.fetchedAt ?? 'empty'} className={styles.content}>
        <section className={styles.duo}>
          <div className={styles.core}>
            <div className={styles.coreHead}>
              <Logo logo={cpuLogo} />
              <span className={styles.kind}>处理器</span>
            </div>
            <h2 className={styles.model}>
              {cpuModel ? cpuModel : <Muted>暂不可用</Muted>}
            </h2>
            <div className={styles.coreMeta}>
              <div>
                <div className={styles.metaValue}>
                  {data?.physicalCores ? data.physicalCores : '—'}
                </div>
                <div className={styles.metaLabel}>物理核心</div>
              </div>
              <div>
                <div className={styles.metaValue}>
                  {data?.logicalProcessors ? data.logicalProcessors : '—'}
                </div>
                <div className={styles.metaLabel}>逻辑处理器</div>
              </div>
            </div>
          </div>

          <div className={styles.core}>
            <div className={styles.coreHead}>
              <Logo logo={gpuLogo} />
              <span className={styles.kind}>图形处理器</span>
            </div>
            <h2 className={styles.model}>
              {gpuModel ? gpuModel : <Muted>暂不可用</Muted>}
            </h2>
            <div className={styles.coreMeta}>
              <div>
                <div className={styles.metaValue}>
                  {data?.gpuVramMb ? `${data.gpuVramMb} MB` : '—'}
                </div>
                <div className={styles.metaLabel}>显存</div>
              </div>
              <div>
                <div className={styles.metaValue}>
                  {data?.gpuDriverVersion ?? '—'}
                </div>
                <div className={styles.metaLabel}>驱动版本</div>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.memory}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>内存</h2>
            <span className={styles.sectionMeta}>
              {modules.length > 0 ? `${modules.length} 条` : ''}
            </span>
          </div>

          <div className={styles.memoryMain}>
            <span className={styles.memoryTotal}>
              <Value>{formatCapacity(totalBytes)}</Value>
            </span>
            <span className={styles.memoryCaption}>
              {modules.length > 0 && data?.memoryTotalBytes
                ? `系统可用 ${formatBytes(data.memoryTotalBytes)}`
                : '系统报告总量'}
            </span>
          </div>

          <div className={styles.moduleList}>
            {modules.length > 0 ? (
              modules.map((module, index) => {
                const logo = memoryBrand(module.brand)
                const lines = speedLines(module)
                return (
                  <div key={`${module.partNumber ?? 'module'}-${index}`} className={styles.moduleRow}>
                    <span>
                      {logo ? (
                        <img
                          className={[
                            styles.moduleLogo,
                            logo.plate ? styles.moduleLogoPlate : ''
                          ].join(' ')}
                          src={logo.src}
                          alt={logo.label}
                          draggable={false}
                        />
                      ) : (
                        <Muted>—</Muted>
                      )}
                    </span>
                    <span className={styles.moduleInfo}>
                      <span className={styles.moduleBrand}>
                        <Value>{module.brand}</Value>
                      </span>
                      <span className={styles.modulePart}>
                        <Value>{module.partNumber}</Value>
                      </span>
                    </span>
                    <span className={styles.moduleCapacity}>
                      <Value>{formatCapacity(module.capacityBytes)}</Value>
                    </span>
                    <span className={styles.moduleSpeed}>
                      {lines.length > 0 ? (
                        lines.map((line) => (
                          <span key={line} className={styles.speedNote}>
                            {line}
                          </span>
                        ))
                      ) : (
                        '频率暂不可用'
                      )}
                    </span>
                  </div>
                )
              })
            ) : (
              <div className={styles.moduleEmpty}>内存条信息暂不可用</div>
            )}
          </div>
        </section>

        <section className={styles.platform}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>平台</h2>
            <span className={styles.sectionMeta}>主板与固件</span>
          </div>
          <div className={styles.platformGrid}>
            <div className={styles.platformCol}>
              <span className={styles.platformLabel}>主板</span>
              <span className={styles.platformValue}>
                <Value>{data?.baseboardProduct}</Value>
              </span>
              <span className={styles.platformSub}>
                <Value>{data?.baseboardManufacturer}</Value>
              </span>
            </div>
            <div className={styles.platformCol}>
              <span className={styles.platformLabel}>BIOS</span>
              <span className={styles.platformValue}>
                <Value>{data?.biosVersion}</Value>
              </span>
              <span className={styles.platformSub}>
                <Value>{data?.biosDate}</Value>
              </span>
            </div>
          </div>
        </section>

        <QuickAccess
          storageKey="nenux.hardware.shortcuts.v1"
          title="HARDWARE QUICK ACCESS"
          subtitle="硬件快捷工具"
          pickerTitle="选择硬件快捷工具"
        />
      </div>
    </div>
  )
}
