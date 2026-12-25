import type { Snapshot } from './common'

/** 只记录本地安全软件的入口路径；不读取、不推断任何防护状态。 */
export interface SecurityInfo {
  tencentPath: string | null
}

export type SecuritySnapshot = Snapshot<SecurityInfo>

export type SecurityOpenTarget = 'windowssecurity' | 'firewall' | 'tencent'
