import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '../components/ui'
import type { BrandLogo } from '../lib/brands'
import styles from './profile.module.css'

export function formatUpdated(iso: string | null | undefined): string {
  if (!iso) return '尚未读取'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '尚未读取'
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `更新于 ${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

interface ProfileHeaderProps {
  eyebrow: string
  title: string
  updatedAt: string | null
  busy: boolean
  onRefresh: () => void
}

export function ProfileHeader({
  eyebrow,
  title,
  updatedAt,
  busy,
  onRefresh
}: ProfileHeaderProps) {
  return (
    <header className={styles.header}>
      <div>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1 className={styles.title}>{title}</h1>
      </div>
      <div className={styles.headerSide}>
        <span className={styles.stamp}>{formatUpdated(updatedAt)}</span>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={onRefresh}
          icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
        >
          {busy ? '读取中…' : '刷新'}
        </Button>
      </div>
    </header>
  )
}

function toneClass(logo: BrandLogo): string {
  return logo.tone === 'invert' ? styles.logoInvert : ''
}

export function BrandMark({ logo, label }: { logo: BrandLogo | null; label?: string }) {
  if (!logo) return null
  return (
    <div className={styles.brandRow}>
      <img
        className={[styles.logo, toneClass(logo)].join(' ')}
        src={logo.src}
        alt={logo.label}
        draggable={false}
      />
      <span className={styles.brandLabel}>{label ?? logo.label}</span>
    </div>
  )
}

export function InlineBrand({ logo }: { logo: BrandLogo | null }) {
  if (!logo) return null
  return (
    <img
      className={[styles.logo, styles.logoSmall, toneClass(logo)].join(' ')}
      src={logo.src}
      alt={logo.label}
      draggable={false}
    />
  )
}

export function Value({ children }: { children?: ReactNode }) {
  const empty = children === null || children === undefined || children === ''
  return <>{empty ? <span className={styles.muted}>暂不可用</span> : children}</>
}

export function SpecRow({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div className={styles.specRow}>
      <span className={styles.specKey}>{label}</span>
      <span className={styles.specValue}>{children}</span>
    </div>
  )
}

export function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div>
      <div className={styles.statValue}>
        {value === null || value === undefined ? (
          <span className={styles.muted}>暂不可用</span>
        ) : (
          value
        )}
      </div>
      <div className={styles.statLabel}>{label}</div>
    </div>
  )
}
