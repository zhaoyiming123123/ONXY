export interface WorkToolAlternate {
  path: string
  name: string
}

export interface WorkToolCandidate {
  name: string
  folderPath: string
  target: string
  kind: 'exe' | 'shortcut' | 'folder' | 'ahk'
  evidence: string[]
  confidence: 'high' | 'medium' | 'low'
  alternates: WorkToolAlternate[]
  existing: boolean
  existingName: string | null
}

export type WorkScanMode = 'new' | 'all' | 'dir'

export interface WorkScanHistoryEntry {
  path: string
  folderName: string
  scannedAt: string
  status: 'success' | 'failed'
  candidateCount: number
  algorithmVersion: number
}

export interface WorkScanResult {
  root: string
  mode: WorkScanMode
  scannedAt: string
  durationMs: number
  candidates: WorkToolCandidate[]
  scannedFolders: number
  skippedFolders: number
  history: WorkScanHistoryEntry[]
  truncated: boolean
  issues: string[]
}
