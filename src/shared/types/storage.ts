import type { Snapshot } from './common'

export interface VolumeInfo {
  letter: string
  label: string
  filesystem: string
  totalBytes: number
  freeBytes: number
  driveType: number
}

export interface StorageInfo {
  volumes: VolumeInfo[]
  tencentCleanupPath: string | null
}

export type StorageSnapshot = Snapshot<StorageInfo>

export type StorageOpenTarget = 'diskmgmt' | 'cleanmgr' | 'storagesense' | 'tencent'
