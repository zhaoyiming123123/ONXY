import type { ButtonHTMLAttributes, ReactNode } from 'react'
import styles from './UI.module.css'

export type Tone = 'default' | 'ok' | 'warn' | 'error' | 'accent' | 'muted'

const badgeToneClass: Record<Tone, string> = {
  default: styles.badgeDefault,
  ok: styles.badgeOk,
  warn: styles.badgeWarn,
  error: styles.badgeError,
  accent: styles.badgeAccent,
  muted: styles.badgeMuted
}

const dotToneClass: Record<Tone, string> = {
  default: styles.muted,
  ok: styles.ok,
  warn: styles.warn,
  error: styles.error,
  accent: styles.accent,
  muted: styles.muted
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: 'sm' | 'md'
  icon?: ReactNode
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  children,
  className = '',
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={[styles.button, styles[variant], size === 'sm' ? styles.sm : '', className]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {icon ? <span className={styles.icon}>{icon}</span> : null}
      {children}
    </button>
  )
}

interface CardProps {
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}

export function Card({ title, subtitle, actions, children, className = '' }: CardProps) {
  return (
    <section className={[styles.card, className].filter(Boolean).join(' ')}>
      {title || subtitle || actions ? (
        <header className={styles.cardHeader}>
          <div>
            {title ? <h3 className={styles.cardTitle}>{title}</h3> : null}
            {subtitle ? <p className={styles.cardSubtitle}>{subtitle}</p> : null}
          </div>
          {actions ? <div className={styles.cardActions}>{actions}</div> : null}
        </header>
      ) : null}
      <div className={styles.cardBody}>{children}</div>
    </section>
  )
}

export function Badge({ tone = 'default', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={[styles.badge, badgeToneClass[tone]].join(' ')}>{children}</span>
}

export function StatusDot({ tone = 'default', label }: { tone?: Tone; label?: string }) {
  return (
    <span className={styles.status}>
      <span className={[styles.dot, dotToneClass[tone]].join(' ')} aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </span>
  )
}

interface EmptyStateProps {
  title: string
  description: string
  badge?: ReactNode
  action?: ReactNode
}

export function EmptyState({ title, description, badge, action }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      <span className={styles.emptyTitle}>{title}</span>
      <span className={styles.emptyDesc}>{description}</span>
      {badge || action ? (
        <span className={styles.emptyBadge}>
          {badge}
          {action}
        </span>
      ) : null}
    </div>
  )
}

export function InlineError({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.inlineError} role="alert">
      <span>{children}</span>
      {action}
    </div>
  )
}

interface MetricProps {
  label: string
  value: string | null
  unit?: string
  hint?: string
  status?: 'ok' | 'pending' | 'error'
}

export function Metric({ label, value, unit, hint, status = 'pending' }: MetricProps) {
  return (
    <div className={styles.metric}>
      <span className={styles.metricLabel}>{label}</span>
      <span className={styles.metricValue}>
        {value ?? '—'}
        {value !== null && unit ? <span className={styles.metricUnit}>{unit}</span> : null}
      </span>
      {value === null || status === 'pending' ? (
        <span className={styles.metricPending}>
          <Badge tone="muted">待接入</Badge>
        </span>
      ) : (
        hint && <span className={styles.metricHint}>{hint}</span>
      )}
    </div>
  )
}

export function Meter({ value, label }: { value: number | null; label?: string }) {
  const clamped = value === null ? 0 : Math.min(100, Math.max(0, value))
  return (
    <div className={styles.meter}>
      <div className={styles.meterTrack} aria-hidden="true">
        <div className={styles.meterFill} style={{ width: `${clamped}%` }} />
      </div>
      {label ? <span className={styles.meterLabel}>{label}</span> : null}
    </div>
  )
}

interface PageHeaderProps {
  eyebrow?: string
  title: string
  description?: string
  actions?: ReactNode
}

export function PageHeader({ eyebrow, title, description, actions }: PageHeaderProps) {
  return (
    <header className={styles.pageHeader}>
      <div className={styles.pageHeaderMain}>
        {eyebrow ? <p className={styles.eyebrow}>{eyebrow}</p> : null}
        <h1 className={styles.pageTitle}>{title}</h1>
        {description ? <p className={styles.pageDesc}>{description}</p> : null}
      </div>
      {actions ? <div className={styles.pageActions}>{actions}</div> : null}
    </header>
  )
}

interface SectionHeaderProps {
  title: string
  description?: string
  actions?: ReactNode
}

export function SectionHeader({ title, description, actions }: SectionHeaderProps) {
  return (
    <div className={styles.sectionHeader}>
      <div>
        <h2 className={styles.sectionTitle}>{title}</h2>
        {description ? <p className={styles.sectionDesc}>{description}</p> : null}
      </div>
      {actions}
    </div>
  )
}
