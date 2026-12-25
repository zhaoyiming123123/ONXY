import type { Snapshot } from './common'

/** 当前活动接口的静态地址信息（来自 Node os.networkInterfaces）。 */
export interface NetworkInfo {
  name: string | null
  ipv4: string | null
  subnetMask: string | null
  ipv6: string | null
}

export type NetworkSnapshot = Snapshot<NetworkInfo>

export type NetworkOpenTarget = 'network' | 'adapters' | 'vpn' | 'proxy'
