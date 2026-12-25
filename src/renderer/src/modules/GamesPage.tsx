/*! Lucian UX/UI Prompt #050 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#050 */
import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { Image as ImageIcon, Pencil, Play, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import type {
  CropRect,
  EntriesPayload,
  ImagePickResult,
  LaunchChainResult,
  LaunchEntryInput,
  LaunchEntryView
} from '@shared/types/entries'
import { InlineError } from '../components/ui'
import { PLATFORM_LABELS } from '../lib/entryMeta'
import { useAutoRefresh } from '../lib/refreshMode'
import { CropDialog } from './CropDialog'
import { EntryEditor } from './EntryEditor'
import { GameFolders } from './GameFolders'
import { NetworkControlPanel } from './NetworkControlPanel'
import styles from './games.module.css'

const ROLE_LABELS = {
  accelerator: '加速器',
  platform: '平台',
  game: '游戏'
} as const

type EditorState = LaunchEntryView | 'new' | null

function fallbackColor(name: string): string {
  let hash = 0
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) | 0
  }
  const hue = Math.abs(hash) % 360
  return `linear-gradient(155deg, hsl(${hue} 24% 24%), hsl(${(hue + 34) % 360} 28% 12%))`
}

export function GamesPage() {
  const [payload, setPayload] = useState<EntriesPayload | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [runningId, setRunningId] = useState<string | null>(null)
  const [lastChain, setLastChain] = useState<LaunchChainResult | null>(null)
  const [cropEntry, setCropEntry] = useState<LaunchEntryView | null>(null)
  const [picked, setPicked] = useState<ImagePickResult | null>(null)
  const [bgBusy, setBgBusy] = useState(false)
  const [bgError, setBgError] = useState<string | null>(null)
  const [editor, setEditor] = useState<EditorState>(null)
  const [saving, setSaving] = useState(false)
  const [editorError, setEditorError] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function loadEntries(): Promise<void> {
    try {
      const next = await window.nenux.entries.get()
      setPayload(next)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  useEffect(() => {
    void loadEntries()
  }, [])

  useAutoRefresh('games', loadEntries)

  async function refresh(): Promise<void> {
    setLoading(true)
    setError(null)
    try {
      await loadEntries()
    } finally {
      setLoading(false)
    }
  }

  const entries = payload?.entries ?? []

  const platforms = useMemo(() => {
    const list = entries.filter((entry) => entry.scope === 'game' && entry.category === 'platform')
    const result: typeof list = []
    for (const entry of list) {
      const key = (entry.platform ?? entry.name).trim().toLowerCase()
      const existingIndex = result.findIndex(
        (item) => (item.platform ?? item.name).trim().toLowerCase() === key
      )
      if (existingIndex < 0) {
        result.push(entry)
      } else if (entry.enabled && !result[existingIndex].enabled) {
        result[existingIndex] = entry
      }
    }
    return result
  }, [entries])

  const games = useMemo(
    () =>
      entries.filter(
        (entry) => entry.scope === 'game' && entry.category === 'game' && entry.enabled
      ),
    [entries]
  )

  const defaultAccelerator = useMemo(() => {
    const id = payload?.preferences.defaultAcceleratorId
    if (!id) return null
    return entries.find((entry) => entry.id === id) ?? null
  }, [entries, payload])

  const needle = query.trim().toLowerCase()
  const filteredPlatforms = needle
    ? platforms.filter(
        (entry) =>
          entry.name.toLowerCase().includes(needle) ||
          entry.target.toLowerCase().includes(needle)
      )
    : platforms
  const filteredGames = needle
    ? games.filter(
        (entry) =>
          entry.name.toLowerCase().includes(needle) ||
          entry.target.toLowerCase().includes(needle)
      )
    : games

  async function runChain(entry: LaunchEntryView): Promise<void> {
    setRunningId(entry.id)
    setLastChain(null)
    setError(null)
    try {
      const result = await window.nenux.entries.chain({ gameEntryId: entry.id })
      setLastChain(result)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setRunningId(null)
    }
  }

  async function runDirect(entry: LaunchEntryView): Promise<void> {
    setRunningId(entry.id)
    setLastChain(null)
    setError(null)
    try {
      const result = await window.nenux.entries.launch(entry.id)
      setLastChain({
        ok: result.ok,
        cancelled: false,
        steps: [
          {
            entryId: entry.id,
            name: entry.name,
            role: 'platform',
            ok: result.ok,
            skipped: false,
            code: result.code,
            message: result.ok ? null : result.message
          }
        ],
        message: result.ok ? '已启动' : result.message
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setRunningId(null)
    }
  }

  async function cancel(entry: LaunchEntryView): Promise<void> {
    try {
      await window.nenux.entries.cancel(entry.id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function chooseBackground(entry: LaunchEntryView): Promise<void> {
    setBgError(null)
    try {
      const result = await window.nenux.entries.pickImage()
      if (!result) return
      setPicked(result)
      setCropEntry(entry)
    } catch (cause) {
      setBgError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function applyCrop(rect: CropRect): Promise<void> {
    if (!cropEntry || !picked) return
    setBgBusy(true)
    setBgError(null)
    try {
      await window.nenux.entries.setBackground({
        entryId: cropEntry.id,
        sourcePath: picked.path,
        rect
      })
      setCropEntry(null)
      setPicked(null)
      await loadEntries()
    } catch (cause) {
      setBgError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBgBusy(false)
    }
  }

  async function clearBackground(entry: LaunchEntryView): Promise<void> {
    setBgError(null)
    try {
      await window.nenux.entries.clearBackground(entry.id)
      await loadEntries()
    } catch (cause) {
      setBgError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function createCustomPlatform(name: string, target: string): Promise<LaunchEntryView> {
    const slug = `custom-${Date.now().toString(36)}`
    const trimmedTarget = target.trim()
    const created = await window.nenux.entries.create({
      name: name.trim(),
      scope: 'game',
      kind: trimmedTarget ? 'exe' : 'folder',
      target: trimmedTarget,
      args: [],
      cwd: null,
      category: 'platform',
      platform: slug,
      requiresAccelerator: false,
      enabled: true,
      note: '',
      description: '用户自定义平台'
    })
    setPayload(await window.nenux.entries.get())
    return created
  }

  async function saveEntry(input: LaunchEntryInput): Promise<void> {
    setSaving(true)
    setEditorError(null)
    try {
      if (editor === 'new') {
        const created = await window.nenux.entries.create(input)
        setEditor(null)
        await loadEntries()
        void chooseBackground(created)
      } else if (editor) {
        await window.nenux.entries.update(editor.id, input)
        setEditor(null)
        await loadEntries()
      }
    } catch (cause) {
      setEditorError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(entry: LaunchEntryView): Promise<void> {
    if (deletingId) return
    if (confirmDeleteId !== entry.id) {
      setNotice(null)
      setConfirmDeleteId(entry.id)
      window.setTimeout(() => {
        setConfirmDeleteId((current) => (current === entry.id ? null : current))
      }, 3000)
      return
    }
    setConfirmDeleteId(null)
    setDeletingId(entry.id)
    setError(null)
    try {
      await window.nenux.entries.remove(entry.id)
      await loadEntries()
      if (lastChain && lastChain.steps.some((step) => step.entryId === entry.id)) {
        setLastChain(null)
      }
      setNotice(`已删除：${entry.name}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setDeletingId(null)
    }
  }

  function handleCardMove(event: ReactPointerEvent<HTMLDivElement>): void {
    if (event.pointerType === 'touch') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const element = event.currentTarget
    const rect = element.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    element.classList.add(styles.cardWrapLive)
    element.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
    element.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
    element.style.setProperty('--tx', (x - 0.5).toFixed(3))
    element.style.setProperty('--ty', (y - 0.5).toFixed(3))
    element.style.setProperty('--ry', `${((x - 0.5) * 9).toFixed(2)}deg`)
    element.style.setProperty('--rx', `${((0.5 - y) * 7).toFixed(2)}deg`)
  }

  function handleCardLeave(event: ReactPointerEvent<HTMLDivElement>): void {
    const element = event.currentTarget
    element.classList.remove(styles.cardWrapLive)
    element.style.setProperty('--rx', '0deg')
    element.style.setProperty('--ry', '0deg')
    element.style.setProperty('--tx', '0')
    element.style.setProperty('--ty', '0')
  }

  function renderCard(entry: LaunchEntryView, isPlatform: boolean, index: number) {
    const ok = entry.availability === 'ok'
    const running = runningId === entry.id
    const platformLabel = entry.platform
      ? PLATFORM_LABELS[entry.platform] ?? entry.name
      : isPlatform
        ? '平台'
        : null

    return (
      <article
        key={entry.id}
        className={styles.cardWrap}
        style={{ '--card-index': index } as CSSProperties}
        onPointerMove={handleCardMove}
        onPointerLeave={handleCardLeave}
      >
        <div className={styles.card}>
          <div
            className={styles.cardBg}
            style={
              entry.backgroundDataUrl
                ? { backgroundImage: `url("${entry.backgroundDataUrl}")` }
                : { background: fallbackColor(entry.name) }
            }
            aria-hidden="true"
          />
          <div className={styles.cardShade} aria-hidden="true" />
          <div className={styles.glare} aria-hidden="true" />

          <div className={styles.cardContent}>
            <div className={styles.cardTop}>
              {isPlatform && platformLabel ? (
                <span className={styles.badge}>{platformLabel}</span>
              ) : null}
              {!ok ? (
                <span className={`${styles.badge} ${styles.badgeWarn}`}>
                  {entry.availabilityDetail ?? '不可用'}
                </span>
              ) : null}
              {isPlatform && entry.requiresAccelerator ? (
                <span className={`${styles.badge} ${styles.badgeMuted}`}>加速器联动</span>
              ) : null}
            </div>

            <div>
              <div className={styles.cardBody}>
                <span className={styles.cardSource}>
                  {isPlatform ? 'PLATFORM' : platformLabel ?? 'STANDALONE'}
                </span>
                <h3 className={styles.cardName} title={entry.name}>
                  {entry.name}
                </h3>
                {entry.description || entry.note ? (
                  <p className={styles.cardDesc}>{entry.description || entry.note}</p>
                ) : null}
              </div>

              <div className={styles.cardFoot}>
                <div className={styles.cardLaunch}>
                  {isPlatform ? (
                    <>
                      {entry.requiresAccelerator ? (
                        <button
                          type="button"
                          className={styles.launchBtn}
                          disabled={!ok || running}
                          onClick={() => void runChain(entry)}
                        >
                          <Play size={12} strokeWidth={2} aria-hidden="true" />
                          {running ? '启动中…' : '加速器 + 平台'}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={`${styles.launchBtn} ${
                          entry.requiresAccelerator ? styles.launchBtnGhost : ''
                        }`}
                        disabled={!ok || running}
                        onClick={() => void runDirect(entry)}
                      >
                        {entry.requiresAccelerator ? '仅启动' : '启动平台'}
                      </button>
                    </>
                  ) : running ? (
                    <button
                      type="button"
                      className={`${styles.launchBtn} ${styles.launchBtnGhost}`}
                      onClick={() => void cancel(entry)}
                    >
                      取消启动
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles.launchBtn}
                      disabled={!ok}
                      onClick={() => void runChain(entry)}
                    >
                      <Play size={12} strokeWidth={2} aria-hidden="true" />
                      一键启动
                    </button>
                  )}
                </div>

                <div className={styles.cardTools}>
                  <button
                    type="button"
                    className={styles.toolBtn}
                    disabled={!ok || running}
                    onClick={() => void chooseBackground(entry)}
                  >
                    <ImageIcon size={11} strokeWidth={1.8} aria-hidden="true" /> 背景
                  </button>
                  {entry.backgroundDataUrl ? (
                    <button
                      type="button"
                      className={styles.toolBtn}
                      disabled={running}
                      onClick={() => void clearBackground(entry)}
                    >
                      清除背景
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={styles.toolBtn}
                    disabled={Boolean(editor)}
                    onClick={() => {
                      setEditorError(null)
                      setEditor(entry)
                    }}
                  >
                    <Pencil size={11} strokeWidth={1.8} aria-hidden="true" /> 编辑
                  </button>
                  <button
                    type="button"
                    className={[
                      styles.toolBtn,
                      styles.toolBtnDanger,
                      confirmDeleteId === entry.id ? styles.toolBtnConfirm : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    disabled={running || Boolean(deletingId) || Boolean(editor)}
                    title="删除该卡片（需再次点击确认）"
                    onClick={() => void handleDelete(entry)}
                  >
                    <Trash2 size={11} strokeWidth={1.8} aria-hidden="true" />
                    {deletingId === entry.id
                      ? '删除中…'
                      : confirmDeleteId === entry.id
                        ? '确认删除'
                        : '删除'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </article>
    )
  }

  return (
    <div className={styles.page}>
      <div className={styles.topbar}>
        <div className={styles.searchBox}>
          <Search className={styles.searchIcon} size={14} strokeWidth={1.8} aria-hidden="true" />
          <input
            className={styles.searchInput}
            type="search"
            placeholder="搜索游戏、平台或路径"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className={styles.topMeta}>
          <span>{payload ? `${platforms.length} 个平台` : '读取中…'}</span>
          <span className={styles.metaDivider} aria-hidden="true" />
          <span>{payload ? `${games.length} 个独立游戏` : '—'}</span>
          <span className={styles.metaDivider} aria-hidden="true" />
          <span>
            默认加速器：{defaultAccelerator ? defaultAccelerator.name : '未设置'}
          </span>
        </div>
        <div className={styles.topActions}>
          <button
            type="button"
            className={styles.actionButton}
            disabled={loading}
            onClick={() => void refresh()}
          >
            <RefreshCw size={13} strokeWidth={1.8} aria-hidden="true" />{' '}
            {loading ? '刷新中…' : '刷新'}
          </button>
          <button
            type="button"
            className={`${styles.actionButton} ${styles.actionPrimary}`}
            disabled={Boolean(editor)}
            onClick={() => setEditor('new')}
          >
            <Plus size={14} strokeWidth={2} aria-hidden="true" /> 添加游戏
          </button>
        </div>
      </div>

      {error ? <InlineError>{error}</InlineError> : null}
      {bgError ? <InlineError>{bgError}</InlineError> : null}
      {notice ? <p className={styles.notice}>{notice}</p> : null}

      {editor ? (
        <EntryEditor
          initial={editor === 'new' ? null : editor}
          scope="game"
          saving={saving}
          error={editorError}
          platforms={platforms}
          onCreatePlatform={createCustomPlatform}
          onCancel={() => {
            setEditor(null)
            setEditorError(null)
          }}
          onSubmit={(input) => void saveEntry(input)}
        />
      ) : null}

      {lastChain ? (
        <div
          className={`${styles.chainResult} ${lastChain.ok ? '' : styles.chainResultError}`}
        >
          <strong>{lastChain.ok ? '启动完成' : '启动提示'}</strong>
          <span>{lastChain.message}</span>
          {lastChain.steps.map((step) => (
            <span key={`${step.entryId}-${step.role}`} className={styles.chainStep}>
              {ROLE_LABELS[step.role]} · {step.name} ·{' '}
              {step.skipped ? '已跳过' : step.ok ? '完成' : step.message}
            </span>
          ))}
        </div>
      ) : null}

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <div>
            <h2 className={styles.sectionTitle}>平台启动器</h2>
            <p className={styles.sectionSub}>先启动平台，再进入平台内的游戏。</p>
          </div>
          <span className={styles.sectionCount}>{filteredPlatforms.length} PLATFORMS</span>
        </div>
        {filteredPlatforms.length > 0 ? (
          <div className={styles.grid}>
            {filteredPlatforms.map((entry, index) => renderCard(entry, true, index))}
          </div>
        ) : (
          <div className={styles.empty}>没有匹配的平台。</div>
        )}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <div>
            <h2 className={styles.sectionTitle}>独立游戏</h2>
            <p className={styles.sectionSub}>悬停卡片可倾斜查看、启动、编辑或删除。</p>
          </div>
          <span className={styles.sectionCount}>{filteredGames.length} GAMES</span>
        </div>
        {filteredGames.length > 0 ? (
          <div className={styles.grid}>
            {filteredGames.map((entry, index) => renderCard(entry, false, index))}
          </div>
        ) : (
          <div className={styles.empty}>
            {needle ? '没有匹配的游戏。' : '游戏库为空。'}
            {!needle ? (
              <div>
                <button
                  type="button"
                  className={styles.emptyAction}
                  onClick={() => setEditor('new')}
                >
                  添加第一个游戏
                </button>
              </div>
            ) : null}
          </div>
        )}
      </section>

      <div className={styles.extraSection}>
        <GameFolders />
      </div>

      <div className={styles.extraSection}>
        <NetworkControlPanel />
      </div>

      {cropEntry && picked ? (
        <CropDialog
          entryName={cropEntry.name}
          imageWidth={picked.width}
          imageHeight={picked.height}
          previewDataUrl={picked.previewDataUrl}
          busy={bgBusy}
          error={bgError}
          onCancel={() => {
            setCropEntry(null)
            setPicked(null)
            setBgError(null)
          }}
          onApply={(rect) => void applyCrop(rect)}
        />
      ) : null}
    </div>
  )
}
