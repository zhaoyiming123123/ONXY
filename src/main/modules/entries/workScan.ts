import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { LaunchEntryView } from '@shared/types/entries'
import type {
  WorkScanHistoryEntry,
  WorkScanMode,
  WorkScanResult,
  WorkToolAlternate,
  WorkToolCandidate
} from '@shared/types/workScan'

/** 可通过环境变量 ONXY_WORK_ROOT 覆盖；默认使用用户目录下的 Work 文件夹。 */
export const WORK_ROOT =
  process.env.ONXY_WORK_ROOT?.trim() || path.join(os.homedir(), 'Work')
const ALGORITHM_VERSION = 2
const MAX_TOP_DIRS = 200
const MAX_FILES_PER_DIR = 600

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.svn', '__pycache__', 'pdb', 'symbols', 'third_party', 'thirdparty',
  'runtime', 'redist', 'redistributable', 'locales', 'locales64', 'cache', 'temp', 'tmp', 'logs'
])
const NOISY = /^(unins|uninstall|setup|install|installer|update|updater|crash|crashpad|createdump|vc_redist|dxsetup|dotnet|report|watchdog|elevate|squirrel|cef|chrome|ffmpeg|ffprobe|exiftool|pdbcopy|amanhlp|help|start_tracing)/i
const INSTALLER = /(安装|安装包|setup|installer|_install|_setup|redist|v?\d{4,}|-[0-9]{3,}|_\d{3,}_[a-z0-9]+)/i
const HELPER = /(7z\.exe|7zg\.exe|7zfm\.exe|unins|uninstall|卸载|helper|service|crash|updater|update)/i
const SCRIPT_EXT = new Set(['.bat', '.cmd', '.ps1', '.ahk'])

interface HistoryFile {
  schemaVersion: number
  algorithmVersion: number
  entries: Record<string, WorkScanHistoryEntry>
}

let historyPath = ''
let historyFile: HistoryFile = {
  schemaVersion: 1,
  algorithmVersion: ALGORITHM_VERSION,
  entries: {}
}

function normKey(target: string): string {
  return path.resolve(target).replace(/[\\/]+$/, '').toLowerCase()
}

function loadHistory(): void {
  if (!historyPath) return
  try {
    const raw = JSON.parse(fs.readFileSync(historyPath, 'utf8')) as HistoryFile
    if (raw && raw.schemaVersion === 1 && raw.entries && typeof raw.entries === 'object') {
      historyFile = {
        schemaVersion: 1,
        algorithmVersion: ALGORITHM_VERSION,
        entries: raw.entries
      }
    }
  } catch {
    historyFile = { schemaVersion: 1, algorithmVersion: ALGORITHM_VERSION, entries: {} }
  }
}

function persistHistory(): void {
  if (!historyPath) return
  try {
    fs.mkdirSync(path.dirname(historyPath), { recursive: true })
    fs.writeFileSync(historyPath, JSON.stringify(historyFile, null, 2), 'utf8')
  } catch {
    // 历史写入失败不阻断本次扫描。
  }
}

export function initWorkScanHistory(filePath: string): void {
  historyPath = filePath
  loadHistory()
}

export function getWorkScanHistory(): WorkScanHistoryEntry[] {
  if (historyPath) loadHistory()
  return Object.values(historyFile.entries).sort((left, right) =>
    right.scannedAt.localeCompare(left.scannedAt)
  )
}

export function clearWorkScanHistory(target?: string): WorkScanHistoryEntry[] {
  if (historyPath) loadHistory()
  if (target) delete historyFile.entries[normKey(target)]
  else historyFile.entries = {}
  persistHistory()
  return getWorkScanHistory()
}

function evidenceForFile(target: string): string[] {
  const ext = path.extname(target).toLowerCase()
  const tags: string[] = [path.basename(target)]
  if (ext === '.lnk') tags.push('官方/目录快捷方式')
  if (SCRIPT_EXT.has(ext)) tags.push('启动脚本')
  return tags
}

function collectFiles(folder: string, state: { count: number; truncated: boolean }): string[] {
  const files: string[] = []
  const stack: Array<{ dir: string; depth: number }> = [{ dir: folder, depth: 1 }]
  while (stack.length > 0) {
    const current = stack.pop()
    if (!current) break
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(current.dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      const full = path.join(current.dir, entry.name)
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name.toLowerCase())) continue
        if (current.depth >= 3) {
          state.truncated = true
          continue
        }
        stack.push({ dir: full, depth: current.depth + 1 })
        continue
      }
      if (!entry.isFile()) continue
      if (state.count >= MAX_FILES_PER_DIR) {
        state.truncated = true
        continue
      }
      const ext = path.extname(entry.name).toLowerCase()
      if (ext !== '.exe' && ext !== '.lnk' && !SCRIPT_EXT.has(ext)) continue
      state.count += 1
      files.push(full)
    }
  }
  return files
}

function isNoisy(folderName: string, filePath: string): boolean {
  const base = path.basename(filePath)
  const stem = base.replace(/\.[^.]+$/, '')
  const folder = folderName.toLowerCase()
  if (NOISY.test(base)) return true
  if (INSTALLER.test(base)) return true
  if (`${folder}${base}`.toLowerCase().includes('7z') && /7z(fm|g)?\.exe$/i.test(base)) {
    return !folder.includes('7z') && !folder.includes('压缩')
  }
  if (/third_party|labscripts/i.test(filePath)) return true
  if (stem.length <= 2) return false
  return false
}

function scoreFile(folderName: string, filePath: string, folder: string): number {
  const base = path.basename(filePath)
  const stem = base.replace(/\.[^.]+$/, '').toLowerCase()
  const folderLower = folderName.toLowerCase()
  const rel = path.relative(folder, filePath)
  const depth = rel.split(path.sep).length
  let score = 0
  if (stem === folderLower) score += 100
  else if (stem.startsWith(folderLower) || folderLower.includes(stem)) score += 70
  else if (stem.includes(folderLower)) score += 50
  if (path.extname(base).toLowerCase() === '.lnk') score += 35
  if (SCRIPT_EXT.has(path.extname(base).toLowerCase())) score -= 70
  score += depth === 1 ? 25 : depth === 2 ? 12 : 0
  if (INSTALLER.test(base)) score -= 80
  if (HELPER.test(rel)) score -= 45
  if (/main|app|client|launcher/i.test(stem)) score += 8
  return score
}

interface FolderAnalysis {
  candidate: Omit<WorkToolCandidate, 'existing' | 'existingName'> | null
  failed: boolean
}

function analyzeFolder(
  folder: string,
  state: { truncated: boolean }
): FolderAnalysis {
  const folderName = path.basename(folder)
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true })
  } catch {
    return { candidate: null, failed: true }
  }
  const collector = { count: 0, truncated: false }
  const files = collectFiles(folder, collector)
  if (collector.truncated) state.truncated = true

  const scored = files
    .filter((file) => !isNoisy(folderName, file))
    .map((file) => ({ file, score: scoreFile(folderName, file, folder) }))
    .sort((left, right) => right.score - left.score)

  const installer = files
    .filter((file) => path.extname(file).toLowerCase() === '.exe' && INSTALLER.test(path.basename(file)))
    .sort((left, right) => left.length - right.length)[0]

  let primary = scored[0]?.file ?? null
  let confidence: WorkToolCandidate['confidence'] = 'medium'
  let installerOnly = false
  const evidence: string[] = []

  if (!primary && installer) {
    primary = installer
    confidence = 'low'
    installerOnly = true
    evidence.push(`仅发现安装包：${path.basename(installer)}`)
  }
  if (!primary) {
    return { candidate: null, failed: false }
  }

  const kind: WorkToolCandidate['kind'] =
    path.extname(primary).toLowerCase() === '.lnk'
      ? 'shortcut'
      : path.extname(primary).toLowerCase() === '.ahk'
        ? 'ahk'
        : 'exe'

  if (!installerOnly) {
    const primaryBase = path.basename(primary)
    const stem = primaryBase.replace(/\.[^.]+$/, '').toLowerCase()
    if (stem === folderName.toLowerCase() || folderName.toLowerCase().includes(stem)) {
      evidence.push(`主程序与目录名一致：${primaryBase}`)
      confidence = 'high'
    } else {
      evidence.push(`主程序评分最高：${primaryBase}`)
      confidence = 'medium'
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const configName = entry.name.toLowerCase()
      if (['package.json', 'pyproject.toml', 'cargo.toml', 'go.mod', 'dockerfile'].includes(configName)) {
        evidence.push(configName)
      }
    }
    if (entries.some((entry) => /\.lnk$/i.test(entry.name))) evidence.push('目录含快捷方式')
  }

  const alternates: WorkToolAlternate[] = scored
    .filter((item) => item.file !== primary)
    .slice(0, 4)
    .map((item) => ({ path: item.file, name: path.basename(item.file) }))

  return {
    candidate: {
      name: folderName,
      folderPath: folder,
      target: primary,
      kind,
      evidence: evidence.length > 0 ? evidence : evidenceForFile(primary),
      confidence,
      alternates
    },
    failed: false
  }
}

export function scanWorkTools(
  existing: LaunchEntryView[],
  root: string = WORK_ROOT,
  options: { mode?: WorkScanMode; target?: string } = {}
): WorkScanResult {
  const started = Date.now()
  const mode: WorkScanMode = options.mode ?? 'new'
  if (!historyPath) {
    historyFile = { schemaVersion: 1, algorithmVersion: ALGORITHM_VERSION, entries: {} }
  }
  const history = getWorkScanHistory()
  const scannedAt = new Date().toISOString()
  const state = { truncated: false }
  const issues: string[] = []
  const candidates: WorkToolCandidate[] = []
  let scannedFolders = 0
  let skippedFolders = 0

  if (!fs.existsSync(root)) throw new Error(`扫描目录不存在：${root}`)
  if (!fs.statSync(root).isDirectory()) throw new Error(`扫描路径不是文件夹：${root}`)
  let topEntries: fs.Dirent[]
  try {
    topEntries = fs.readdirSync(root, { withFileTypes: true })
  } catch (error) {
    throw new Error(`无法读取 ${root}：${error instanceof Error ? error.message : String(error)}`)
  }

  const dirs = topEntries
    .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
    .map((entry) => path.join(root, entry.name))
    .sort((left, right) => left.localeCompare(right))
    .slice(0, MAX_TOP_DIRS)

  const scannedKeys = new Set(
    history.filter((entry) => entry.status === 'success').map((entry) => normKey(entry.path))
  )
  const targetKey = options.target ? normKey(options.target) : ''
  const selected = dirs.filter((folder) => {
    const key = normKey(folder)
    if (mode === 'dir') return key === targetKey
    if (mode === 'all') return true
    return !scannedKeys.has(key)
  })
  skippedFolders = mode === 'new' ? dirs.length - selected.length : 0

  for (const folder of selected) {
    const analysis = analyzeFolder(folder, state)
    const key = normKey(folder)
    if (analysis.failed) {
      issues.push(`${folder}：目录读取失败`)
      historyFile.entries[key] = {
        path: folder,
        folderName: path.basename(folder),
        scannedAt,
        status: 'failed',
        candidateCount: 0,
        algorithmVersion: ALGORITHM_VERSION
      }
      continue
    }
    scannedFolders += 1
    let candidateCount = 0
    if (analysis.candidate) {
      const existingEntry = existing.find((entry) => {
        const target = normKey(entry.target)
        const cwd = entry.cwd ? normKey(entry.cwd) : ''
        return target === normKey(analysis.candidate!.target) || cwd === normKey(folder) || target === normKey(folder)
      })
      candidates.push({
        ...analysis.candidate,
        existing: Boolean(existingEntry),
        existingName: existingEntry?.name ?? null
      })
      candidateCount = 1
    }
    historyFile.entries[key] = {
      path: folder,
      folderName: path.basename(folder),
      scannedAt,
      status: 'success',
      candidateCount,
      algorithmVersion: ALGORITHM_VERSION
    }
  }
  persistHistory()

  return {
    root,
    mode,
    scannedAt,
    durationMs: Date.now() - started,
    candidates,
    scannedFolders,
    skippedFolders,
    history: getWorkScanHistory(),
    truncated: state.truncated || dirs.length >= MAX_TOP_DIRS,
    issues
  }
}
