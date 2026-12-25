export type FieldStatus = 'ok' | 'partial' | 'pending' | 'unavailable' | 'error'

export type FieldCode =
  | 'not-installed'
  | 'not-running'
  | 'permission-denied'
  | 'timeout'
  | 'unsupported'
  | 'parse-error'
  | 'missing-path'
  | 'policy-blocked'
  | 'not-configured'

export interface Field<T> {
  value: T | null
  status: FieldStatus
  source: string
  updatedAt: string
  code?: FieldCode
  note?: string
}

export interface SnapshotIssue {
  source: string
  code: string
  message: string
}

export interface Snapshot<T> {
  fetchedAt: string
  data: T
  issues: SnapshotIssue[]
  durationMs: number
}
