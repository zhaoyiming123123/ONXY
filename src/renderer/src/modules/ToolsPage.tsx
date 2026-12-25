import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, ScanSearch } from 'lucide-react'
import type {
  EntriesPayload,
  EntryCategory,
  LaunchEntryInput,
  LaunchEntryView
} from '@shared/types/entries'
import type { WorkScanResult } from '@shared/types/workScan'
import { Badge, Button, Card, EmptyState, InlineError, PageHeader } from '../components/ui'
import { ToolIcon } from '../components/ToolIcon'
import { CATEGORY_LABELS, CATEGORY_ORDER } from '../lib/entryMeta'
import { useAutoRefresh } from '../lib/refreshMode'
import { EntryEditor } from './EntryEditor'
import styles from './toolScan.module.css'

type EditorState = LaunchEntryView | 'new' | null

const EXPANDED_KEY = 'nenux.tools.expanded.v1'

function readExpanded(): Set<EntryCategory> {
  try {
    const raw = localStorage.getItem(EXPANDED_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return new Set()
    return new Set(
      parsed.filter(
        (item): item is EntryCategory =>
          typeof item === 'string' && (CATEGORY_ORDER as readonly string[]).includes(item)
      )
    )
  } catch {
    return new Set()
  }
}

export function ToolsPage() {
  const [payload, setPayload] = useState<EntriesPayload | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editor, setEditor] = useState<EditorState>(null)
  const [saving, setSaving] = useState(false)
  const [editorError, setEditorError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Set<EntryCategory>>(() => readExpanded())
  const [query, setQuery] = useState('')
  const [scan, setScan] = useState<WorkScanResult | null>(null)
  const [scanning, setScanning] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)
  const [editorDraft, setEditorDraft] = useState<Partial<LaunchEntryInput> | null>(null)

  async function load(): Promise<void> {
    setLoading(true)
    setError(null)
    try {
      const next = await window.nenux.entries.get()
      setPayload(next)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  useAutoRefresh('tools', load)

  useEffect(() => {
    try {
      localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expanded]))
    } catch {
      // 持久化失败不影响折叠功能。
    }
  }, [expanded])

  async function scanWork(mode: 'new' | 'all' | 'dir' = 'new', target?: string): Promise<void> {
    setScanning(true)
    setScanError(null)
    try {
      setScan(await window.nenux.entries.scanWork(mode, target))
    } catch (cause) {
      setScanError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setScanning(false)
    }
  }

  function addCandidate(
    candidate: WorkScanResult['candidates'][number],
    alternate?: { path: string; name: string }
  ): void {
    setEditorError(null)
    setEditorDraft({
      name: alternate ? alternate.name.replace(/\.[^.]+$/, '') : candidate.name,
      scope: 'tool',
      kind: candidate.kind,
      target: alternate?.path ?? candidate.target,
      cwd: candidate.folderPath,
      category: 'other',
      note: `来自工作目录扫描：${candidate.evidence.join('、')}`
    })
    setEditor('new')
  }

  const tools = useMemo(
    () => (payload?.entries ?? []).filter((entry) => entry.scope === 'tool'),
    [payload]
  )

  const groups = useMemo(
    () =>
      CATEGORY_ORDER.map((category) => ({
        category,
        items: tools.filter((entry) => entry.category === category)
      })).filter((group) => group.items.length > 0),
    [tools]
  )

  const unavailable = tools.filter((entry) => entry.availability !== 'ok').length

  const needle = query.trim().toLowerCase()
  const searchResults = needle
    ? tools.filter(
        (entry) =>
          entry.name.toLowerCase().includes(needle) ||
          entry.description.toLowerCase().includes(needle)
      )
    : []

  function toggleCategory(category: EntryCategory): void {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(category)) {
        next.delete(category)
      } else {
        next.add(category)
      }
      return next
    })
  }

  async function launch(entry: LaunchEntryView): Promise<void> {
    setBusyId(entry.id)
    setNotice(null)
    setError(null)
    try {
      const result = await window.nenux.entries.launch(entry.id)
      setNotice(result.ok ? `已启动：${entry.name}` : `启动失败：${result.message}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusyId(null)
    }
  }

  async function save(input: LaunchEntryInput): Promise<void> {
    setSaving(true)
    setEditorError(null)
    try {
      if (editor === 'new') {
        await window.nenux.entries.create(input)
      } else if (editor) {
        await window.nenux.entries.update(editor.id, input)
      }
      setEditor(null)
      setEditorDraft(null)
      if (editorDraft) setScan(null)
      await load()
      setNotice('已保存')
    } catch (cause) {
      setEditorError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setSaving(false)
    }
  }

  function renderTool(entry: LaunchEntryView): ReactNode {
    const ok = entry.availability === 'ok'
    return (
      <div key={entry.id} className="toolCard">
        <div className="toolCardHead">
          <div className="toolCardName">
            <ToolIcon id={entry.id} name={entry.name} size={18} />
            <span>{entry.name}</span>
            {entry.source === 'user' ? <Badge tone="accent">自定义</Badge> : null}
            {!ok ? (
              <Badge tone={entry.availability === 'missing' ? 'warn' : 'error'}>
                {entry.availabilityDetail ?? entry.availability}
              </Badge>
            ) : null}
          </div>
          <span
            className={[
              'toolCardDesc',
              entry.description ? '' : 'toolCardDescMuted'
            ].join(' ')}
          >
            {entry.description || '暂无描述'}
          </span>
          <span className="toolCardPath" title={entry.target}>
            {entry.target}
            {entry.args.length > 0 ? ` ${entry.args.join(' ')}` : ''}
          </span>
        </div>
        <div className="toolCardActions">
          <Button
            size="sm"
            variant="secondary"
            disabled={!ok || busyId === entry.id}
            onClick={() => void launch(entry)}
          >
            {busyId === entry.id ? '启动中…' : '启动'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={Boolean(editor)}
            onClick={() => {
              setEditorError(null)
              setEditor(entry)
            }}
          >
            编辑
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busyId === entry.id}
            onClick={() => void remove(entry)}
          >
            {confirmId === entry.id ? '确认删除' : '删除'}
          </Button>
        </div>
      </div>
    )
  }

  async function remove(entry: LaunchEntryView): Promise<void> {
    if (confirmId !== entry.id) {
      setConfirmId(entry.id)
      window.setTimeout(() => {
        setConfirmId((current) => (current === entry.id ? null : current))
      }, 3000)
      return
    }

    setConfirmId(null)
    setBusyId(entry.id)
    try {
      await window.nenux.entries.remove(entry.id)
      await load()
      setNotice(`已删除：${entry.name}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="homeSections">
      <PageHeader
        eyebrow="模块 / 工具"
        title="工具"
        actions={
          <>
            <Button size="sm" variant="ghost" disabled={loading} onClick={() => void load()}>
              {loading ? '读取中…' : '重新读取'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={scanning || Boolean(editor)}
              onClick={() => void scanWork()}
              icon={<ScanSearch size={14} strokeWidth={1.75} aria-hidden="true" />}
            >
              {scanning ? '扫描中…' : '扫描新工具'}
            </Button>
            <Button
              size="sm"
              disabled={Boolean(editor)}
              onClick={() => {
                setEditorDraft(null)
                setEditor('new')
              }}
            >
              新增工具
            </Button>
            <Badge tone={unavailable > 0 ? 'warn' : 'ok'}>
              {payload ? `${tools.length} 个条目` : '读取中'}
            </Badge>
          </>
        }
      />

      {error ? <InlineError>{error}</InlineError> : null}
      {payload && payload.issues.length > 0 ? (
        <InlineError>{payload.issues[0].message}</InlineError>
      ) : null}
      {notice ? <p className="hintText">{notice}</p> : null}

      {editor ? (
        <EntryEditor
          initial={editor === 'new' ? null : editor}
          draft={editor === 'new' ? editorDraft : null}
          scope="tool"
          saving={saving}
          error={editorError}
          onCancel={() => {
            setEditor(null)
            setEditorDraft(null)
            setEditorError(null)
          }}
          onSubmit={(input) => void save(input)}
        />
      ) : null}

      <div className="toolbar">
        <input
          className="searchInput"
          type="search"
          placeholder="搜索工具名称"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <span className="hintText">
          {needle ? `找到 ${searchResults.length} 个工具` : `共 ${tools.length} 个工具`}
        </span>
      </div>

      {scan || scanning || scanError ? (
        <section className={styles.section}>
          <div className={styles.head}>
            <div>
              <h2 className={styles.title}>工作目录手动扫描</h2>
              <p className={styles.sub}>
                {scan?.root ?? '扫描目录'}：只扫描该目录的子文件夹；候选必须确认后才会进入新增流程。
              </p>
            </div>
            <div className={styles.actions}>
              {scan ? (
                <span className={styles.sub}>
                  本次扫描 {scan.scannedFolders} 个 · 跳过 {scan.skippedFolders} 个 ·{' '}
                  {scan.candidates.length} 个候选
                </span>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                disabled={scanning || Boolean(editor)}
                onClick={() => void scanWork('all')}
              >
                强制重扫全部
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={scanning}
                onClick={() =>
                  void window.nenux.entries.clearScanHistory().then((items) => {
                    setScan(null)
                    setNotice(`已清除扫描记录（${items.length} 条）`)
                  })
                }
              >
                清除扫描记录
              </Button>
            </div>
          </div>

          {scanning ? <p className={styles.empty}>正在扫描工作目录…</p> : null}
          {scanError ? <p className={styles.error}>扫描失败：{scanError}</p> : null}

          {scan ? (
            scan.candidates.length > 0 ? (
              <>
                <div className={styles.list}>
                  {scan.candidates.map((candidate) => (
                    <div key={candidate.folderPath} className={styles.row}>
                      <div className={styles.info}>
                        <div className={styles.nameRow}>
                          <span className={styles.name}>{candidate.name}</span>
                          {candidate.existing ? (
                            <Badge tone="muted">
                              已存在{candidate.existingName ? `：${candidate.existingName}` : ''}
                            </Badge>
                          ) : (
                            <Badge tone="accent">新候选</Badge>
                          )}
                          <Badge
                            tone={
                              candidate.confidence === 'high'
                                ? 'ok'
                                : candidate.confidence === 'low'
                                  ? 'warn'
                                  : 'muted'
                            }
                          >
                            {candidate.confidence === 'high'
                              ? '高置信'
                              : candidate.confidence === 'low'
                                ? '仅安装包/低置信'
                                : '待确认'}
                          </Badge>
                        </div>
                        <div className={styles.path} title={candidate.target}>
                          主程序：{candidate.target}
                        </div>
                        <div className={styles.evidence}>
                          {candidate.evidence.map((item) => (
                            <span key={item} className={styles.chip}>
                              {item}
                            </span>
                          ))}
                        </div>
                        {candidate.alternates.length > 0 ? (
                          <details className={styles.alternates}>
                            <summary>其他候选（{candidate.alternates.length}）</summary>
                            <div className={styles.alternateList}>
                              {candidate.alternates.map((alternate) => (
                                <button
                                  key={alternate.path}
                                  type="button"
                                  className={styles.alternateItem}
                                  title={alternate.path}
                                  onClick={() => addCandidate(candidate, alternate)}
                                >
                                  {alternate.name}
                                </button>
                              ))}
                            </div>
                          </details>
                        ) : null}
                      </div>
                      <div className={styles.actions}>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={scanning || Boolean(editor)}
                          onClick={() => void scanWork('dir', candidate.folderPath)}
                        >
                          重扫
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={candidate.existing || Boolean(editor)}
                          onClick={() => addCandidate(candidate)}
                        >
                          {candidate.existing ? '已存在' : '添加'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                {scan.issues.length > 0 ? (
                  <p className={styles.issues}>部分目录无法读取：{scan.issues[0]}</p>
                ) : null}
                {scan.truncated ? (
                  <p className={styles.issues}>扫描达到数量上限，结果可能不完整。</p>
                ) : null}
                {scan.history.length > 0 ? (
                  <details className={styles.alternates}>
                    <summary>扫描历史（{scan.history.length} 个目录）</summary>
                    <div className={styles.alternateList}>
                      {scan.history.map((item) => (
                        <span key={item.path} className={styles.alternateItem} title={item.path}>
                          {item.folderName} · {item.status === 'success' ? '成功' : '失败'} ·{' '}
                          {item.scannedAt.slice(5, 16).replace('T', ' ')}
                          <button
                            type="button"
                            className={styles.alternateItem}
                            onClick={() => void scanWork('dir', item.path)}
                          >
                            重扫
                          </button>
                        </span>
                      ))}
                    </div>
                  </details>
                ) : null}
              </>
            ) : (
              <p className={styles.empty}>没有发现新的工具候选。</p>
            )
          ) : null}
        </section>
      ) : null}

      {needle ? (
        searchResults.length > 0 ? (
          <div className="toolGrid">{searchResults.map((entry) => renderTool(entry))}</div>
        ) : (
          <Card>
            <EmptyState
              title="没有匹配的工具"
              description="换个关键词试试。"
              badge={<Badge tone="muted">0 个</Badge>}
            />
          </Card>
        )
      ) : groups.length > 0 ? (
        <div className="categoryList">
          {groups.map(({ category, items }) => {
            const open = expanded.has(category)
            return (
              <section key={category} className="categorySection">
                <button
                  type="button"
                  className="categoryHeader"
                  aria-expanded={open}
                  onClick={() => toggleCategory(category)}
                >
                  <ChevronDown
                    size={16}
                    strokeWidth={2}
                    aria-hidden="true"
                    className={[
                      'categoryChevron',
                      open ? '' : 'categoryChevronCollapsed'
                    ].join(' ')}
                  />
                  <span className="categoryTitle">{CATEGORY_LABELS[category]}</span>
                  <span className="categoryCount">{items.length}</span>
                </button>

                {open ? (
                  <div className="toolGrid">{items.map((entry) => renderTool(entry))}</div>
                ) : null}
              </section>
            )
          })}
        </div>
      ) : (
        <Card>
          <EmptyState
            title="还没有工具条目"
            description="点击「新增工具」添加第一个条目；内置条目会在首次启动时自动写入。"
            badge={<Badge tone="muted">0 个</Badge>}
          />
        </Card>
      )}
    </div>
  )
}
