import type { ThemeId } from '@shared/ipc'

export interface ThemeDefinition {
  id: ThemeId
  label: string
  color: string
}

export const THEMES: ThemeDefinition[] = [
  { id: 'ice', label: '冰蓝', color: '#5bc8f0' },
  { id: 'emerald', label: '翡翠', color: '#4cc9a0' },
  { id: 'violet', label: '紫罗兰', color: '#a78bfa' },
  { id: 'amber', label: '琥珀', color: '#e0a94a' }
]

let currentTheme: ThemeId = 'ice'
const listeners = new Set<() => void>()

export function applyTheme(theme: ThemeId): void {
  currentTheme = theme
  document.documentElement.dataset.theme = theme
  for (const listener of listeners) listener()
}

export function getTheme(): ThemeId {
  return currentTheme
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export async function setTheme(theme: ThemeId): Promise<void> {
  applyTheme(theme)
  await window.nenux.config.patch({ appearance: { theme } })
}

export function nextTheme(theme: ThemeId): ThemeId {
  const index = THEMES.findIndex((item) => item.id === theme)
  return THEMES[(index + 1) % THEMES.length].id
}
