import type { LucideIcon } from 'lucide-react'
import { ArrowUpRight } from 'lucide-react'
import styles from './ActionTile.module.css'

interface ActionTileProps {
  icon: LucideIcon
  title: string
  description: string
  onClick: () => void
  disabled?: boolean
  disabledReason?: string
  badge?: string
}

/**
 * 网络页 / 安全页统一的功能磁贴。
 * 只负责展示与点击，不包含任何 IPC 或业务判断。
 */
export function ActionTile({
  icon: Icon,
  title,
  description,
  onClick,
  disabled = false,
  disabledReason,
  badge
}: ActionTileProps) {
  return (
    <button
      type="button"
      className={styles.tile}
      onClick={onClick}
      disabled={disabled}
      title={disabled ? disabledReason ?? description : description}
    >
      <span className={styles.icon}>
        <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
      </span>
      <span className={styles.body}>
        <span className={styles.titleRow}>
          <span className={styles.title}>{title}</span>
          {badge ? <span className={styles.badge}>{badge}</span> : null}
        </span>
        <span className={styles.description}>{description}</span>
      </span>
      <ArrowUpRight className={styles.arrow} size={16} strokeWidth={1.6} aria-hidden="true" />
    </button>
  )
}
