import { useEffect, useRef, useState, type ReactElement } from 'react'
import {
  ChevronDown,
  File as FileIcon,
  Folder,
  MoreHorizontal,
  Plus,
  RefreshCw
} from 'lucide-react'
import type {
  FileEntryInfo,
  FileKind,
  FileLibraryEntry,
  FileLibraryFile,
  FileLibraryKind,
  FilesState
} from '@shared/types/files'
import { Button, InlineError } from '../components/ui'
import { FilePreview } from '../components/FilePreview'
import { useAutoRefresh } from '../lib/refreshMode'
import styles from './files.module.css'

type ViewId = 'recent' | 'documents' | 'music' | 'bookshelf'

const VIEWS: Array<{ id: ViewId; label: string }> = [
  { id: 'recent', label: '最近' },
  { id: 'documents', label: '文档' },
  { id: 'music', label: '音乐' },
  { id: 'bookshelf', label: '书架' }
]

function formatShortDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

function errorText(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause)
  return message
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^(?:Uncaught\s+)?Error:\s*/i, '')
}

interface TileProps {
  path: string
  name: string
  meta: string
  version: string
  isDirectory?: boolean
  fallbackKind?: FileKind
  onOpen: (path: string) => void
  onReveal: (path: string) => void
  onRemove?: (path: string) => void
}

function FileTile({
  path,
  name,
  meta,
  version,
  isDirectory = false,
  fallbackKind,
  onOpen,
  onReveal,
  onRemove
}: TileProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (event: MouseEvent): void => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  return (
    <div className={styles.tileWrap}>
      <button
        type="button"
        className={styles.tile}
        title={`${name}\n${path}`}
        onClick={() => onOpen(path)}
      >
        <span className={styles.tileMedia}>
          <FilePreview
            path={path}
            version={version}
            fallback={isDirectory ? 'folder' : 'file'}
            fallbackKind={fallbackKind}
            alt={name}
          />
        </span>
        <span className={styles.tileName}>{name}</span>
        <span className={styles.tileMeta}>{meta}</span>
      </button>

      <div className={styles.menuWrap} ref={menuRef}>
        <button
          type="button"
          className={styles.menuButton}
          aria-label={`${name} 更多操作`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={(event) => {
            event.stopPropagation()
            setMenuOpen((open) => !open)
          }}
        >
          <MoreHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
        </button>
        {menuOpen ? (
          <div className={styles.menu} role="menu">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false)
                onOpen(path)
              }}
            >
              打开
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false)
                onReveal(path)
              }}
            >
              打开所在文件夹
            </button>
            {onRemove ? (
              <button
                type="button"
                role="menuitem"
                className={styles.menuDanger}
                onClick={() => {
                  setMenuOpen(false)
                  onRemove(path)
                }}
              >
                从列表移除
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

export function FilesPage() {
  const [state, setState] = useState<FilesState | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<'scan' | 'add' | 'remove' | null>(null)
  const [libraryBusy, setLibraryBusy] = useState<FileLibraryKind | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [dirsOpen, setDirsOpen] = useState(false)
  const [view, setView] = useState<ViewId>('recent')
  const [recentLimit, setRecentLimit] = useState(8)
  const [limitDraft, setLimitDraft] = useState('8')
  const [limitBusy, setLimitBusy] = useState(false)

  useAutoRefresh('files', async () => {
    const next = await window.nenux.files.scan()
    setState(next)
  })

  useEffect(() => {
    let cancelled = false
    void window.nenux.files
      .get()
      .then((next) => {
        if (!cancelled) setState(next)
      })
      .catch((cause) => {
        if (!cancelled) setError(errorText(cause))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void window.nenux.config
      .get()
      .then((config) => {
        if (cancelled) return
        setRecentLimit(config.files.recentLimit)
        setLimitDraft(String(config.files.recentLimit))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const directories = state?.directories ?? []
  const lastScan = state?.lastScan ?? null
  const files = lastScan?.files ?? []
  const documents = files.filter((file) => file.kind === 'document')
  const musicSources = state?.music ?? []
  const bookshelfSources = state?.bookshelf ?? []
  const musicFiles = state?.musicFiles ?? []
  const bookshelfFiles = state?.bookshelfFiles ?? []
  const libraryIssues = state?.libraryIssues ?? []

  const counts: Record<ViewId, number> = {
    recent: files.length,
    documents: documents.length,
    music: musicFiles.length,
    bookshelf: bookshelfFiles.length
  }

  async function addDirectory(): Promise<void> {
    if (busy) return
    setBusy('add')
    setError(null)
    try {
      const picked = await window.nenux.files.pickDirectory()
      if (!picked) return
      setState(await window.nenux.files.addDirectory(picked))
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(null)
    }
  }

  async function removeDirectory(dir: string): Promise<void> {
    if (busy) return
    setBusy('remove')
    setError(null)
    try {
      setState(await window.nenux.files.removeDirectory(dir))
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(null)
    }
  }

  async function scan(): Promise<void> {
    if (busy || directories.length === 0) return
    setBusy('scan')
    setError(null)
    setMessage(null)
    try {
      setState(await window.nenux.files.scan())
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(null)
    }
  }

  async function applyLimit(): Promise<void> {
    if (limitBusy || busy) return
    const parsed = Number(limitDraft)
    const next = Number.isFinite(parsed) ? Math.min(50, Math.max(1, Math.round(parsed))) : recentLimit
    setLimitDraft(String(next))
    if (next === recentLimit) return

    setLimitBusy(true)
    setError(null)
    try {
      await window.nenux.config.patch({ files: { recentLimit: next } })
      setRecentLimit(next)
      const nextState = await window.nenux.files.get()
      setState(nextState)
      const shown = nextState.lastScan?.files.length ?? 0
      if (next > shown && nextState.directories.length > 0) {
        setBusy('scan')
        try {
          setState(await window.nenux.files.scan())
        } finally {
          setBusy(null)
        }
      }
    } catch (cause) {
      setError(errorText(cause))
      setLimitDraft(String(recentLimit))
    } finally {
      setLimitBusy(false)
    }
  }

  async function addLibrary(kind: FileLibraryKind): Promise<void> {
    if (libraryBusy) return
    setLibraryBusy(kind)
    setError(null)
    try {
      const picked = await window.nenux.files.pickLibraryPaths()
      if (picked.length === 0) return
      setState(await window.nenux.files.addLibraryEntries(kind, picked))
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setLibraryBusy(null)
    }
  }

  async function removeLibrary(kind: FileLibraryKind, path: string): Promise<void> {
    setError(null)
    try {
      setState(await window.nenux.files.removeLibraryEntry(kind, path))
    } catch (cause) {
      setError(errorText(cause))
    }
  }

  async function openPath(path: string): Promise<void> {
    setMessage(null)
    try {
      const result = await window.nenux.files.open(path)
      if (!result.ok) setMessage(result.message ?? '打开失败')
    } catch (cause) {
      setMessage(errorText(cause))
    }
  }

  async function revealPath(path: string): Promise<void> {
    setMessage(null)
    try {
      const result = await window.nenux.files.reveal(path)
      if (!result.ok) setMessage(result.message ?? '无法定位文件')
    } catch (cause) {
      setMessage(errorText(cause))
    }
  }

  const scanning = busy === 'scan'
  const lastScanMeta = lastScan
    ? `扫描于 ${formatShortDate(lastScan.scannedAt)} · 用时 ${Math.max(1, Math.round(lastScan.durationMs / 1000))}s`
    : loading
      ? '读取中…'
      : '尚未扫描'

  const currentLibraryKind: FileLibraryKind = view === 'music' ? 'music' : 'bookshelf'
  const currentSources = view === 'music' ? musicSources : bookshelfSources
  const currentFiles = view === 'music' ? musicFiles : bookshelfFiles

  const renderScanTile = (file: FileEntryInfo): ReactElement => (
    <FileTile
      key={file.path}
      path={file.path}
      name={file.name}
      version={file.modifiedAt}
      fallbackKind={file.kind}
      meta={`${formatSize(file.sizeBytes)} · ${formatShortDate(file.modifiedAt)}`}
      onOpen={(target) => void openPath(target)}
      onReveal={(target) => void revealPath(target)}
    />
  )

  const renderLibraryTile = (file: FileLibraryFile): ReactElement => (
    <FileTile
      key={file.path}
      path={file.path}
      name={file.name}
      version={file.modifiedAt}
      fallbackKind={file.kind}
      meta={`${formatSize(file.sizeBytes)} · ${formatShortDate(file.modifiedAt)}`}
      onOpen={(target) => void openPath(target)}
      onReveal={(target) => void revealPath(target)}
    />
  )

  const renderLibrarySources = (
    kind: FileLibraryKind,
    sources: FileLibraryEntry[]
  ): ReactElement | null => {
    if (sources.length === 0) return null
    return (
      <div className={styles.sourceChips}>
        {sources.map((source) => (
          <span
            key={source.path}
            className={[styles.sourceChip, source.error ? styles.sourceChipError : ''].join(' ')}
            title={source.error ? `${source.path}（${source.error}）` : source.path}
          >
            {source.isDirectory ? (
              <Folder size={12} strokeWidth={1.7} aria-hidden="true" />
            ) : (
              <FileIcon size={12} strokeWidth={1.7} aria-hidden="true" />
            )}
            <span className={styles.sourceName}>{source.name}</span>
            {source.error ? <span className={styles.sourceBadge}>{source.error}</span> : null}
            <button
              type="button"
              className={styles.sourceRemove}
              aria-label={`移除 ${source.name}`}
              title="移除该来源"
              onClick={() => void removeLibrary(kind, source.path)}
            >
              ×
            </button>
          </span>
        ))}
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ONXY / Files</p>
          <h1 className={styles.title}>文件</h1>
        </div>
        <div className={styles.headerSide}>
          <label className={styles.limitControl} title="最近文件显示数量（1–50）">
            <span>最近</span>
            <input
              className={styles.limitInput}
              type="number"
              min={1}
              max={50}
              value={limitDraft}
              disabled={limitBusy || busy !== null}
              onChange={(event) => setLimitDraft(event.target.value)}
              onBlur={() => void applyLimit()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void applyLimit()
                }
              }}
            />
            <span>个</span>
          </label>
          <span className={styles.stamp}>{lastScanMeta}</span>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy !== null || directories.length === 0}
            onClick={() => void scan()}
            title={directories.length === 0 ? '请先添加目录' : '扫描已配置目录'}
            icon={
              <RefreshCw
                className={scanning ? styles.spin : ''}
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            }
          >
            {scanning ? '扫描中…' : '扫描'}
          </Button>
        </div>
      </header>

      {error ? <InlineError>{error}</InlineError> : null}
      {message ? <p className={styles.issueLine}>{message}</p> : null}

      <div className={styles.content}>
        <section>
          <button
            type="button"
            className={styles.dirsToggle}
            aria-expanded={dirsOpen}
            onClick={() => setDirsOpen((open) => !open)}
          >
            <ChevronDown
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className={[styles.chevron, dirsOpen ? styles.chevronOpen : ''].join(' ')}
            />
            <span className={styles.sectionTitle}>目录</span>
            <span className={styles.sectionMeta}>已配置 {directories.length} 个</span>
            <span className={styles.dirsHint}>{dirsOpen ? '收起' : '展开'}</span>
          </button>

          {dirsOpen ? (
            <div className={styles.dirsBody}>
              <div className={styles.dirsActions}>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy !== null}
                  onClick={() => void addDirectory()}
                >
                  {busy === 'add' ? '选择中…' : '添加目录…'}
                </Button>
              </div>

              {directories.length > 0 ? (
                <div className={styles.dirList}>
                  {directories.map((dir) => (
                    <div key={dir.path} className={styles.dirRow}>
                      <span className={styles.dirIcon}>
                        <Folder size={16} strokeWidth={1.6} aria-hidden="true" />
                      </span>
                      <span className={styles.dirMain}>
                        <span className={styles.dirName}>{dir.name}</span>
                        <span className={styles.dirPath} title={dir.path}>
                          {dir.path}
                        </span>
                      </span>
                      <span
                        className={[
                          styles.dirStatus,
                          dir.exists && dir.readable ? styles.statusOk : styles.statusError
                        ].join(' ')}
                      >
                        {dir.exists && dir.readable ? '可读取' : dir.error ?? '不可用'}
                      </span>
                      <span className={styles.dirRemove}>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy !== null}
                          onClick={() => void removeDirectory(dir.path)}
                        >
                          移除
                        </Button>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className={styles.empty}>
                  {loading
                    ? '读取配置中…'
                    : '尚未配置目录。点击「添加目录…」选择要扫描的文件夹。'}
                </div>
              )}
            </div>
          ) : null}
        </section>

        <div className={styles.tabs}>
          {VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={[styles.tab, view === item.id ? styles.tabActive : ''].join(' ')}
              onClick={() => setView(item.id)}
            >
              {item.label}
              <span className={styles.tabCount}>{counts[item.id]}</span>
            </button>
          ))}
        </div>

        {view === 'recent' || view === 'documents' ? (
          <section>
            <div className={styles.sectionHead}>
              <h2 className={styles.sectionTitle}>
                {view === 'recent' ? '最近修改' : '文档'}
              </h2>
              <span className={styles.sectionMeta}>
                {view === 'recent'
                  ? lastScan
                    ? `最新 ${files.length} 个（上限 ${recentLimit}）${lastScan.truncated ? ' · 已达扫描上限' : ''}`
                    : '尚未扫描'
                  : `最近 ${recentLimit} 个中的 ${documents.length} 个`}
              </span>
            </div>

            {(view === 'recent' ? files : documents).length > 0 ? (
              <div className={styles.grid}>
                {(view === 'recent' ? files : documents).map(renderScanTile)}
              </div>
            ) : (
              <div className={styles.empty}>
                {directories.length === 0
                  ? '添加目录并扫描后，这里显示配置目录中的文件。'
                  : !lastScan
                    ? '尚未扫描。点击右上方「扫描」读取配置目录中的文件。'
                    : view === 'documents'
                      ? `最近 ${recentLimit} 个文件中没有文档。`
                      : '未在配置目录中找到文件。'}
              </div>
            )}

            {lastScan && lastScan.issues.length > 0
              ? lastScan.issues.slice(0, 3).map((issue) => (
                  <p key={`${issue.code}-${issue.message}`} className={styles.issueLine}>
                    {issue.message}
                  </p>
                ))
              : null}
          </section>
        ) : null}

        {view === 'music' || view === 'bookshelf' ? (
          <section>
            <div className={styles.sectionHead}>
              <h2 className={styles.sectionTitle}>{view === 'music' ? '音乐' : '书架'}</h2>
              <span className={styles.sectionMeta}>
                {currentFiles.length} 个文件 · {currentSources.length} 个来源
              </span>
              <span className={styles.sectionActions}>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={libraryBusy !== null}
                  onClick={() => void addLibrary(currentLibraryKind)}
                  icon={<Plus size={14} strokeWidth={1.75} aria-hidden="true" />}
                >
                  {libraryBusy === currentLibraryKind ? '选择中…' : '添加文件或文件夹…'}
                </Button>
              </span>
            </div>

            {renderLibrarySources(currentLibraryKind, currentSources)}

            {currentFiles.length > 0 ? (
              <div className={styles.grid}>
                {currentFiles.map(renderLibraryTile)}
              </div>
            ) : (
              <div className={styles.empty}>
                {currentSources.length === 0
                  ? view === 'music'
                    ? '尚未添加音乐。可添加音乐文件或存放音乐的文件夹。'
                    : '书架为空。可添加电子书文件或文件夹。'
                  : view === 'music'
                    ? '已添加的路径中没有发现音乐文件（支持 mp3、flac、wav、aac、m4a、ogg、wma）。'
                    : '已添加的路径中没有发现电子书（支持 epub、pdf、mobi、azw、azw3、txt）。'}
              </div>
            )}

            {libraryIssues.slice(0, 3).map((issue) => (
              <p key={`${issue.code}-${issue.message}`} className={styles.issueLine}>
                {issue.message}
              </p>
            ))}
          </section>
        ) : null}

        <p className={styles.note}>
          最近文件只扫描已配置目录（最多 20 个），所有目录统一按修改时间排序，只保留配置数量（默认 8，最多 50）；
          跳过系统目录与符号链接。音乐与书架只在手动添加的文件或文件夹内按格式递归发现
          （深度 8，每个列表最多 500 个），不参与全局扫描。点击磁贴用系统默认程序打开，
          右上角菜单可定位文件夹。不轮询、不后台扫描。
        </p>
      </div>
    </div>
  )
}
