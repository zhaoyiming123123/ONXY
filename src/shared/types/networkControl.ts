export interface NetworkAdapterInfo {
  name: string
  description: string
  /** Windows 适配器状态：Up / Disconnected / Disabled 等。 */
  status: string
  macAddress: string
  ifIndex: number
  physical: boolean
  mediaType: string
}

export interface NetworkControlState {
  adapters: NetworkAdapterInfo[]
  selectedAdapter: string | null
  /** 由 NENUX 禁用、尚未恢复的适配器。 */
  disabledAdapter: string | null
  disabledAt: string | null
  elevated: boolean
}

export interface NetworkControlResult {
  ok: boolean
  message: string | null
  state: NetworkControlState | null
}

export type NetworkAdapterAction = 'disable' | 'enable'
