import type { Snapshot } from './common'

/** 静态系统档案：Windows 版本、机器身份与开机时长。 */
export interface SystemInfo {
  productName: string | null
  /** 功能更新版本，例如 22H2。 */
  version: string | null
  /** 完整 Build，例如 19045.3803。 */
  build: string | null
  arch: string | null
  hostname: string | null
  uptimeSeconds: number | null
  /** 当前 NENUX 版本。 */
  appVersion: string | null
}

export type SystemSnapshot = Snapshot<SystemInfo>

export type SystemOpenTarget = 'about' | 'display' | 'sound' | 'windowsupdate' | 'power'
