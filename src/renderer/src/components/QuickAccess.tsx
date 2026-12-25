import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, Plus, X } from 'lucide-react'
import type { EntryCategory, LaunchEntryView } from '@shared/types/entries'
import { CATEGORY_LABELS, CATEGORY_ORDER } from '../lib/entryMeta'
import { Button } from './ui'
import { ToolIcon } from './ToolIcon'
import styles from './quickAccess.module.css'

const MAX_SHORTCUTS = 24

function readShortcuts(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const unique: string[] = []
    for (const item of parsed) {
      if (typeof item !== 'string' || unique.includes(item)) continue
      unique.push(item)
      if (unique.length >= MAX_SHORTCUTS) break
    }
    return unique
  } catch {
    return []
  }
}

interface QuickAccessProps {
  storageKey: string
  title: string
  subtitle: string
  pickerTitle: string
}

/**
 * 快捷访问磁贴区：工具搜索/分类筛选、添加/移除、拖拽排序、
 * localStorage 持久化与 entries.launch 启动，四个页面共用。
 */
export function QuickAccess({ storageKey, title, subtitle, pickerTitle }: QuickAccessProps) {
  const [shortcuts, setShortcuts] = useState<string[]>(() => readShortcuts(storageKey))
  const [library, setLibrary] = useState<LaunchEntryView[] | null>(null)
  const [libraryError, setLibraryError] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<EntryCategory | 'all'>('all')
  const [launchingId, setLaunchingId] = useState<string | null>(null)
  const [launchError, setLaunchError] = useState<string | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const draggedRef = useRef(false)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(shortcuts))
    } catch {
      // 缓存写入失败不影响页面。
    }
  }, [shortcuts, storageKey])

  useEffect(() => {
    if (shortcuts.length === 0 || library) return
    let cancelled = false
    void (async () => {
      try {
        const payload = await window.nenux.entries.get()
        if (!cancelled) {
          setLibrary(payload.entries.filter((entry) => entry.scope === 'tool'))
        }
      } catch (cause) {
        if (!cancelled) {
          setLibraryError(cause instanceof Error ? cause.message : String(cause))
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [shortcuts.length, library])

  useEffect(() => {
    if (!pickerOpen) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setPickerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pickerOpen])

  async function ensureLibrary(): Promise<void> {
    if (library) return
    setLibraryError(null)
    try {
      const payload = await window.nenux.entries.get()
      setLibrary(payload.entries.filter((entry) => entry.scope === 'tool'))
    } catch (cause) {
      setLibraryError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  function openPicker(): void {
    setQuery('')
    setCategory('all')
    setPickerOpen(true)
    void ensureLibrary()
  }

  function addTool(id: string): void {
    setShortcuts((current) =>
      current.includes(id) || current.length >= MAX_SHORTCUTS ? current : [...current, id]
    )
  }

  function removeTool(id: string): void {
    setShortcuts((current) => current.filter((item) => item !== id))
  }

  function moveTool(id: string, delta: number): void {
    setShortcuts((current) => {
      const index = current.indexOf(id)
      const target = index + delta
      if (index < 0 || target < 0 || target >= current.length) return current
      const next = [...current]
      const swap = next[index]
      next[index] = next[target]
      next[target] = swap
      return next
    })
  }

  function reorderTool(sourceId: string, targetId: string): void {
    if (!sourceId || sourceId === targetId) return
    setShortcuts((current) => {
      const from = current.indexOf(sourceId)
      const to = current.indexOf(targetId)
      if (from < 0 || to < 0 || from === to) return current
      const next = [...current]
      next.splice(from, 1)
      next.splice(to, 0, sourceId)
      return next
    })
  }

  function startDrag(event: DragEvent<HTMLDivElement>, id: string): void {
    draggedRef.current = true
    setDraggingId(id)
    setDragOverId(null)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', id)
  }

  function overDrag(event: DragEvent<HTMLDivElement>, id: string): void {
    if (!draggingId || draggingId === id) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDragOverId(id)
  }

  function leaveDrag(event: DragEvent<HTMLDivElement>, id: string): void {
    const next = event.relatedTarget as Node | null
    if (next && event.currentTarget.contains(next)) return
    if (dragOverId === id) setDragOverId(null)
  }

  function dropDrag(event: DragEvent<HTMLDivElement>, targetId: string): void {
    event.preventDefault()
    const sourceId = draggingId || event.dataTransfer.getData('text/plain')
    reorderTool(sourceId, targetId)
    setDraggingId(null)
    setDragOverId(null)
  }

  function endDrag(): void {
    setDraggingId(null)
    setDragOverId(null)
    window.setTimeout(() => {
      draggedRef.current = false
    }, 200)
  }

  async function launchTool(entry: LaunchEntryView): Promise<void> {
    if (draggedRef.current) {
      draggedRef.current = false
      return
    }
    if (entry.availability !== 'ok') {
      setLaunchError(entry.availabilityDetail ?? '路径不可用')
      return
    }
    setLaunchingId(entry.id)
    setLaunchError(null)
    try {
      const result = await window.nenux.entries.launch(entry.id)
      if (!result.ok) setLaunchError(result.message || '启动失败')
    } catch (cause) {
      setLaunchError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setLaunchingId(null)
    }
  }

  const toolMap = useMemo(() => {
    const map = new Map<string, LaunchEntryView>()
    for (const entry of library ?? []) map.set(entry.id, entry)
    return map
  }, [library])

  const shortcutTiles = shortcuts
    .map((id) => ({ id, entry: toolMap.get(id) ?? null }))
    .filter((item): item is { id: string; entry: LaunchEntryView } => item.entry !== null)

  const categories = useMemo(() => {
    const present = new Set((library ?? []).filter((entry) => entry.enabled).map((entry) => entry.category))
    return CATEGORY_ORDER.filter((item) => present.has(item))
  }, [library])

  const pickerTools = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (library ?? []).filter((entry) => {
      if (!entry.enabled) return false
      if (category !== 'all' && entry.category !== category) return false
      if (!needle) return true
      return (
        entry.name.toLowerCase().includes(needle) ||
        entry.description.toLowerCase().includes(needle) ||
        CATEGORY_LABELS[entry.category].toLowerCase().includes(needle)
      )
    })
  }, [library, query, category])

  return (
    <>
      <section className={styles.quick}>
        <div className={styles.quickHead}>
          <div className={styles.quickTitles}>
            <h2 className={styles.quickTitle}>{title}</h2>
            <span className={styles.quickSub}>{subtitle}</span>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={openPicker}
            icon={<Plus size={14} strokeWidth={1.75} aria-hidden="true" />}
          >
            添加
          </Button>
        </div>

        {shortcutTiles.length > 0 ? (
          <div className={styles.tiles}>
            {shortcutTiles.map(({ id, entry }) => {
              const index = shortcuts.indexOf(id)
              return (
                <div
                  key={id}
                  className={[
                    styles.tileWrap,
                    draggingId === id ? styles.tileWrapDragging : '',
                    dragOverId === id ? styles.tileWrapOver : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  draggable
                  onDragStart={(event) => startDrag(event, id)}
                  onDragOver={(event) => overDrag(event, id)}
                  onDragLeave={(event) => leaveDrag(event, id)}
                  onDrop={(event) => dropDrag(event, id)}
                  onDragEnd={endDrag}
                >
                  <button
                    type="button"
                    className={styles.tile}
                    disabled={launchingId === id}
                    onClick={() => void launchTool(entry)}
                  >
                    <span className={styles.tileIcon}>
                      <ToolIcon id={id} name={entry.name} size={30} />
                    </span>
                    <span className={styles.tileBody}>
                      <span className={styles.tileName}>{entry.name}</span>
                      <span className={styles.tileMeta}>
                        {entry.availability !== 'ok'
                          ? entry.availabilityDetail ?? '路径不可用'
                          : entry.description || CATEGORY_LABELS[entry.category]}
                      </span>
                    </span>
                    <ArrowUpRight
                      className={styles.tileArrow}
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>
                  <div className={styles.tileControls}>
                    <button
                      type="button"
                      aria-label={`${entry.name} 前移`}
                      disabled={index <= 0}
                      onClick={() => moveTool(id, -1)}
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      aria-label={`${entry.name} 后移`}
                      disabled={index < 0 || index >= shortcuts.length - 1}
                      onClick={() => moveTool(id, 1)}
                    >
                      ›
                    </button>
                    <button
                      type="button"
                      aria-label={`移除 ${entry.name} 快捷引用`}
                      onClick={() => removeTool(id)}
                    >
                      <X size={11} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        ) : shortcuts.length > 0 && library === null && !libraryError ? (
          <p className={styles.statusLine}>读取工具库…</p>
        ) : (
          <button type="button" className={styles.emptyTile} onClick={openPicker}>
            <span className={styles.emptyPlus}>
              <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span>从工具库添加快捷工具</span>
          </button>
        )}

        {launchError ? (
          <p className={`${styles.statusLine} ${styles.statusError}`}>{launchError}</p>
        ) : null}
        {libraryError ? (
          <p className={`${styles.statusLine} ${styles.statusError}`}>
            工具库读取失败：{libraryError}
          </p>
        ) : null}
      </section>

      {pickerOpen
        ? createPortal(
            <div
              className={styles.modal}
              role="dialog"
              aria-modal="true"
              aria-label={pickerTitle}
              onClick={() => setPickerOpen(false)}
            >
              <div className={styles.panel} onClick={(event) => event.stopPropagation()}>
                <div className={styles.panelHead}>
                  <h2 className={styles.panelTitle}>{pickerTitle}</h2>
                  <button
                    type="button"
                    className={styles.panelClose}
                    onClick={() => setPickerOpen(false)}
                    aria-label="关闭"
                  >
                    ×
                  </button>
                </div>
                <input
                  className={styles.search}
                  type="search"
                  placeholder="搜索工具名称或描述"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  autoFocus
                />
                <div className={styles.filters}>
                  <button
                    type="button"
                    className={[styles.filter, category === 'all' ? styles.filterActive : '']
                      .filter(Boolean)
                      .join(' ')}
                    aria-pressed={category === 'all'}
                    onClick={() => setCategory('all')}
                  >
                    全部
                  </button>
                  {categories.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={[styles.filter, category === item ? styles.filterActive : '']
                        .filter(Boolean)
                        .join(' ')}
                      aria-pressed={category === item}
                      onClick={() => setCategory(item)}
                    >
                      {CATEGORY_LABELS[item]}
                    </button>
                  ))}
                </div>
                <div className={styles.list}>
                  {library === null ? (
                    <p className={styles.listEmpty}>
                      {libraryError ? `工具库读取失败：${libraryError}` : '读取工具库…'}
                    </p>
                  ) : pickerTools.length === 0 ? (
                    <p className={styles.listEmpty}>没有匹配的工具</p>
                  ) : (
                    pickerTools.map((entry) => {
                      const added = shortcuts.includes(entry.id)
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          className={styles.listRow}
                          disabled={added}
                          onClick={() => addTool(entry.id)}
                        >
                          <span className={styles.listIcon}>
                            <ToolIcon id={entry.id} name={entry.name} size={22} />
                          </span>
                          <span className={styles.listInfo}>
                            <span className={styles.listName}>{entry.name}</span>
                            <span className={styles.listDesc}>
                              {entry.description || '暂无描述'}
                            </span>
                          </span>
                          <span className={styles.listMeta}>
                            {CATEGORY_LABELS[entry.category]}
                          </span>
                          <span className={styles.listAdd}>{added ? '已添加' : '添加'}</span>
                        </button>
                      )
                    })
                  )}
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
