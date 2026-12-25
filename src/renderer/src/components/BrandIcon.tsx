import type { ReactElement } from 'react'

interface BrandIconProps {
  id: 'ubuntu' | 'docker' | 'cockpit' | 'app' | 'engine'
  size?: number
  label?: string
}

/**
 * 内置品牌标识。网络受限无法拉取官方 SVG，这里用可识别的简化图形；
 * 后续可替换 assets 中的官方文件而不改调用方。
 */
export function BrandIcon({ id, size = 28, label }: BrandIconProps): ReactElement {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 48 48',
    role: label ? ('img' as const) : undefined,
    'aria-label': label,
    'aria-hidden': label ? undefined : true
  }

  if (id === 'ubuntu') {
    return (
      <svg {...common}>
        <circle cx="24" cy="24" r="22" fill="#E95420" />
        <circle cx="24" cy="24" r="9.5" fill="none" stroke="#fff" strokeWidth="3" />
        <circle cx="24" cy="11.5" r="3.2" fill="#fff" />
        <circle cx="13.2" cy="30.2" r="3.2" fill="#fff" />
        <circle cx="34.8" cy="30.2" r="3.2" fill="#fff" />
      </svg>
    )
  }

  if (id === 'docker') {
    return (
      <svg {...common}>
        <rect x="4" y="21" width="40" height="14" rx="5" fill="#2496ED" />
        <rect x="11" y="13" width="7" height="7" rx="1" fill="#2496ED" />
        <rect x="20" y="13" width="7" height="7" rx="1" fill="#2496ED" />
        <rect x="29" y="13" width="7" height="7" rx="1" fill="#2496ED" />
        <rect x="20" y="5" width="7" height="7" rx="1" fill="#2496ED" />
        <path d="M4 28c-2.5 0-4 1.6-4 4h8v-4H4z" fill="#2496ED" opacity="0.75" />
      </svg>
    )
  }

  if (id === 'cockpit') {
    return (
      <svg {...common}>
        <rect x="3" y="6" width="42" height="30" rx="4" fill="none" stroke="#5bc8f0" strokeWidth="3" />
        <path d="M10 29V21M18 29V15M26 29V18M34 29V12" stroke="#5bc8f0" strokeWidth="3" strokeLinecap="round" />
        <path d="M18 40h12" stroke="#5bc8f0" strokeWidth="3" strokeLinecap="round" />
      </svg>
    )
  }

  if (id === 'engine') {
    return (
      <svg {...common}>
        <rect x="8" y="14" width="32" height="22" rx="4" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M18 14V8M30 14V8M8 24h32" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <circle cx="17" cy="30" r="2.5" fill="currentColor" />
        <circle cx="31" cy="30" r="2.5" fill="currentColor" />
      </svg>
    )
  }

  return (
    <svg {...common}>
      <rect x="8" y="8" width="32" height="32" rx="8" fill="none" stroke="currentColor" strokeWidth="3" />
      <circle cx="24" cy="19" r="4" fill="currentColor" />
      <path d="M15 33c1.5-5 5-7 9-7s7.5 2 9 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}
