import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Square,
  Trash2
} from 'lucide-react'
import type {
  AiSnapshot,
  OllamaState,
  SavedConversation,
  WebSearchSource
} from '@shared/types/ai'
import {
  ACCEPTED_ATTACHMENT_EXTENSIONS,
  MAX_ATTACHMENTS,
  buildAttachmentContext,
  decodeTextAttachment,
  validateAttachmentMeta,
  type PreparedAttachment
} from '@shared/aiFiles'
import { AiFace, type AiFaceState } from '../components/AiFace'
import { AiMarkdown } from '../components/AiMarkdown'
import { InlineError } from '../components/ui'
import { Switch } from '../components/Switch'
import { formatBytes, formatDateTime } from '../lib/format'
import { useAutoRefresh } from '../lib/refreshMode'
import styles from './ai.module.css'

interface ChatItem {
  id: string
  role: 'user' | 'assistant'
  content: string
  attachments?: Array<{ name: string; chars: number }>
  sources?: WebSearchSource[]
  error?: string
  stats?: { tokensPerSecond: number | null; evalCount: number | null }
}

const STATE_META: Record<OllamaState, { label: string; tone: 'ok' | 'warn' | 'error' | 'muted' }> = {
  'not-installed': { label: '未安装', tone: 'error' },
  'not-running': { label: '未运行', tone: 'warn' },
  'no-models': { label: '无模型', tone: 'warn' },
  ready: { label: '就绪', tone: 'ok' }
}

const ACCEPT = ACCEPTED_ATTACHMENT_EXTENSIONS.map((ext) => `.${ext}`).join(',')

function hashText(text: string): string {
  let hash = 5381
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0
  }
  return Math.abs(hash).toString(36)
}

function conversationSignature(items: ChatItem[], model: string | null): string {
  const body = items
    .filter((item) => item.content.length > 0)
    .map((item) => `${item.role}:${hashText(item.content)}`)
    .join(',')
  return `${model ?? ''}|${body}`
}

export function AiPage() {
  const [snapshot, setSnapshot] = useState<AiSnapshot | null>(null)
  const [model, setModel] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [activating, setActivating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatItem[]>([])
  const [input, setInput] = useState('')
  const [attachments, setAttachments] = useState<PreparedAttachment[]>([])
  const [streaming, setStreaming] = useState(false)
  const [stats, setStats] = useState<{ tokensPerSecond: number | null; evalCount: number | null } | null>(null)
  const [conversations, setConversations] = useState<SavedConversation[]>([])
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [historyQuery, setHistoryQuery] = useState('')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [webSearch, setWebSearch] = useState(false)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)

  const activeRequest = useRef<string | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const messagesRef = useRef<ChatItem[]>([])
  const modelRef = useRef<string | null>(null)
  const activeIdRef = useRef<string | null>(null)
  const saveTimer = useRef<number | null>(null)
  const conversationsRef = useRef<SavedConversation[]>([])
  const lastSavedSignature = useRef<string>('')

  async function load(force: boolean): Promise<void> {
    setLoading(true)
    setError(null)
    try {
      const next = force ? await window.nenux.ai.refresh() : await window.nenux.ai.get()
      setSnapshot(next)
      if (!model) {
        setModel(next.data.models[0]?.name ?? null)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setLoading(false)
    }
  }

  useAutoRefresh('ai', () => load(false))

  useEffect(() => {
    let cancelled = false

    void (async () => {
      try {
        const [snap, saved] = await Promise.all([
          window.nenux.ai.get(),
          window.nenux.ai.conversations()
        ])
        if (cancelled) return
        setSnapshot(snap)
        setConversations(saved)

        const latest = saved[0] ?? null
        if (latest) {
          setActiveConversationId(latest.id)
          activeIdRef.current = latest.id
          const restored: ChatItem[] = latest.messages.map((message) => ({
            id: crypto.randomUUID(),
            role: message.role === 'user' ? 'user' : 'assistant',
            content: message.content
          }))
          setMessages(restored)
          lastSavedSignature.current = conversationSignature(restored, latest.model)
        }

        const selected = latest?.model ?? snap.data.models[0]?.name ?? null
        setModel(selected)

        if (latest && selected) {
          await window.nenux.config.patch({ ai: { model: selected } }).catch(() => undefined)
        }
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause))
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const unsubscribe = window.nenux.ai.onChatEvent((event) => {
      if (event.requestId !== activeRequest.current) return

      if (event.type === 'chunk') {
        const delta = event.delta ?? ''
        setMessages((current) => {
          const next = [...current]
          const last = next[next.length - 1]
          if (last && last.role === 'assistant') {
            next[next.length - 1] = { ...last, content: last.content + delta }
          }
          return next
        })
        return
      }

      if (event.type === 'done') {
        setStreaming(false)
        setStats({
          tokensPerSecond: event.tokensPerSecond ?? null,
          evalCount: event.evalCount ?? null
        })
        setMessages((current) => {
          const next = [...current]
          const last = next[next.length - 1]
          if (last && last.role === 'assistant') {
            next[next.length - 1] = {
              ...last,
              stats: {
                tokensPerSecond: event.tokensPerSecond ?? null,
                evalCount: event.evalCount ?? null
              }
            }
          }
          return next
        })
        scheduleSave()
        void window.nenux.ai
          .get(true)
          .then(setSnapshot)
          .catch(() => undefined)
        return
      }

      if (event.type === 'error') {
        setStreaming(false)
        setError(event.error ?? '生成失败')
        setMessages((current) => {
          const next = [...current]
          const last = next[next.length - 1]
          if (last && last.role === 'assistant') {
            next[next.length - 1] = { ...last, error: event.error ?? '生成失败' }
          }
          return next
        })
        scheduleSave()
        return
      }

      setStreaming(false)
      setMessages((current) => {
        const next = [...current]
        const last = next[next.length - 1]
        if (last && last.role === 'assistant' && !last.content) {
          next[next.length - 1] = { ...last, error: '已停止生成' }
        }
        return next
      })
      scheduleSave()
    })

    return unsubscribe
  }, [])

  useEffect(() => {
    const element = listRef.current
    if (!element) return
    element.scrollTop = element.scrollHeight
  }, [messages])

  useEffect(() => {
    const element = textareaRef.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(180, Math.max(24, element.scrollHeight))}px`
  }, [input])

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  useEffect(() => {
    modelRef.current = model
  }, [model])

  useEffect(() => {
    activeIdRef.current = activeConversationId
  }, [activeConversationId])

  useEffect(() => {
    conversationsRef.current = conversations
  }, [conversations])

  async function saveCurrent(force = false): Promise<void> {
    const items = messagesRef.current.filter((item) => item.content.trim().length > 0)
    const firstUser = items.find((item) => item.role === 'user')
    const currentModel = modelRef.current
    if (!firstUser || !currentModel) return

    const signature = conversationSignature(items, currentModel)
    if (!force && activeIdRef.current && signature === lastSavedSignature.current) {
      return
    }

    const id = activeIdRef.current ?? crypto.randomUUID()
    const existing = conversationsRef.current.find((item) => item.id === id)

    const conversation: SavedConversation = {
      id,
      title: existing?.title ?? firstUser.content.trim().slice(0, 30),
      model: currentModel,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: items.map((item) => ({ role: item.role, content: item.content }))
    }

    try {
      const saved = await window.nenux.ai.saveConversation(conversation)
      lastSavedSignature.current = signature
      activeIdRef.current = saved.id
      setActiveConversationId(saved.id)
      setConversations(await window.nenux.ai.conversations())
    } catch {
      // 保存失败不打断对话。
    }
  }

  function scheduleSave(): void {
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      void saveCurrent()
    }, 500)
  }

  async function newConversation(): Promise<void> {
    if (streaming) return
    await saveCurrent()
    setMessages([])
    setStats(null)
    setActiveConversationId(null)
    activeIdRef.current = null
    lastSavedSignature.current = ''
    setError(null)
  }

  async function openConversation(conversation: SavedConversation): Promise<void> {
    if (streaming || conversation.id === activeIdRef.current) return
    await saveCurrent()

    const restored: ChatItem[] = conversation.messages.map((message) => ({
      id: crypto.randomUUID(),
      role: message.role === 'user' ? 'user' : 'assistant',
      content: message.content
    }))

    setActiveConversationId(conversation.id)
    activeIdRef.current = conversation.id
    setMessages(restored)
    lastSavedSignature.current = conversationSignature(restored, conversation.model)
    setModel(conversation.model)
    setStats(null)
    setError(null)
    await window.nenux.config
      .patch({ ai: { model: conversation.model } })
      .catch(() => undefined)
  }

  async function removeConversation(conversation: SavedConversation): Promise<void> {
    try {
      await window.nenux.ai.deleteConversation(conversation.id)
      setConversations(await window.nenux.ai.conversations())
      if (activeIdRef.current === conversation.id) {
        setMessages([])
        setStats(null)
        setActiveConversationId(null)
        activeIdRef.current = null
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function toggle(next: boolean): Promise<void> {
    setError(null)
    setActivating(true)
    try {
      const updated = next ? await window.nenux.ai.start() : await window.nenux.ai.stopModel()
      setSnapshot(updated)
      if (next) setModel(updated.data.loadedModel ?? model)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setActivating(false)
    }
  }

  async function selectModel(name: string): Promise<void> {
    setModel(name)
    setError(null)
    try {
      await window.nenux.config.patch({ ai: { model: name } })
      setActivating(true)
      const updated = await window.nenux.ai.start(false)
      setSnapshot(updated)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setActivating(false)
    }
  }

  async function send(): Promise<void> {
    const text = input.trim()
    if (!text || streaming || searching || !model) return

    let sources: WebSearchSource[] = []
    let searchContext = ''
    if (webSearch) {
      setSearching(true)
      setSearchError(null)
      let failure: string | null = null
      try {
        const result = await window.nenux.ai.webSearch(text)
        if (result.error) {
          failure = result.error
        } else {
          sources = result.sources
          const today = new Date().toLocaleDateString('zh-CN')
          searchContext = [
            `[联网搜索结果] 当前日期：${today}；意图：${result.intent}；实际搜索词：${result.effectiveQuery}`,
            '请只依据下面的真实搜索结果回答；不要编造新闻、日期或来源。没有可靠信息时明确说明未找到。',
            ...result.sources.map(
              (source, index) =>
                `${index + 1}. ${source.title}\n发布时间：${source.publishedAt ?? '未标注'}\n${source.url}\n${source.snippet}`
            )
          ].join('\n')
        }
      } catch (cause) {
        failure = cause instanceof Error ? cause.message : String(cause)
      } finally {
        setSearching(false)
      }
      if (failure) {
        setSearchError(failure)
        return
      }
    }

    const requestId = crypto.randomUUID()
    activeRequest.current = requestId

    const attachmentContext = buildAttachmentContext(attachments)
    const context = [searchContext, attachmentContext].filter(Boolean).join('\n\n')
    const userContent = context ? `${context}\n\n${text}` : text

    const userItem: ChatItem = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      attachments: attachments.map((file) => ({ name: file.name, chars: file.chars })),
      sources
    }
    const assistantItem: ChatItem = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: ''
    }

    const history = messages
      .filter((item) => item.content.trim().length > 0)
      .map((item) => ({ role: item.role, content: item.content }))

    setMessages((current) => [...current, userItem, assistantItem])
    scheduleSave()
    setInput('')
    setAttachments([])
    setFileError(null)
    setStreaming(true)
    setError(null)
    setStats(null)

    try {
      await window.nenux.ai.chat({
        requestId,
        model,
        messages: [...history, { role: 'user', content: userContent }]
      })
    } catch (cause) {
      setStreaming(false)
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function stop(): Promise<void> {
    if (!activeRequest.current) return
    try {
      await window.nenux.ai.stopChat(activeRequest.current)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function handleFiles(list: FileList | null): Promise<void> {
    if (!list || list.length === 0) return
    setFileError(null)
    const next = [...attachments]

    for (const file of Array.from(list)) {
      if (next.length >= MAX_ATTACHMENTS) {
        setFileError(`一次最多附加 ${MAX_ATTACHMENTS} 个文件`)
        break
      }
      const meta = validateAttachmentMeta(file.name, file.size)
      if (!meta.ok) {
        setFileError(meta.reason)
        continue
      }

      const bytes = new Uint8Array(await file.arrayBuffer())
      const decoded = decodeTextAttachment(bytes)
      if (!decoded.ok) {
        setFileError(decoded.reason)
        continue
      }

      next.push({
        name: file.name,
        chars: decoded.text.length,
        content: decoded.text
      })
    }

    setAttachments(next)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const data = snapshot?.data
  const stateMeta = data ? STATE_META[data.state] : { label: '读取中', tone: 'muted' as const }
  const loaded = Boolean(data?.loadedModel)
  const currentModel = data?.loadedModel ?? model ?? null
  const gpu = data?.gpu
  const gpuPercent =
    gpu && gpu.usedMb !== null && gpu.totalMb ? Math.round((gpu.usedMb / gpu.totalMb) * 100) : null

  const tokenSpeed =
    stats?.tokensPerSecond ??
    [...messages].reverse().find((item) => item.role === 'assistant' && item.stats)?.stats
      ?.tokensPerSecond ??
    null

  const faceState: AiFaceState = streaming ? 'working' : loaded ? 'ready' : 'idle'
  const faceLabel = streaming ? '生成中' : loaded ? '待命' : '休眠'
  const generationLabel = streaming ? '生成中' : activating ? '加载中' : loaded ? '空闲' : '未启用'

  const filteredConversations = useMemo(() => {
    const needle = historyQuery.trim().toLowerCase()
    if (!needle) return conversations
    return conversations.filter(
      (conversation) =>
        conversation.title.toLowerCase().includes(needle) ||
        conversation.messages.some((message) => message.content.toLowerCase().includes(needle))
    )
  }, [conversations, historyQuery])

  return (
    <div className={`${styles.page} ${sidebarCollapsed ? styles.collapsed : ''}`}>
      <aside className={styles.sidebar}>
        <div className={styles.sideHead}>
          <div className={styles.sideBrand}>
            <span className={styles.brandDot} aria-hidden="true" />
            <span>ONXY AI</span>
          </div>
          <button
            type="button"
            className={styles.sideToggle}
            aria-label={sidebarCollapsed ? '展开侧边栏' : '折叠侧边栏'}
            aria-expanded={!sidebarCollapsed}
            onClick={() => setSidebarCollapsed((value) => !value)}
          >
            {sidebarCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>

        <button
          type="button"
          className={styles.newChat}
          disabled={streaming}
          onClick={() => void newConversation()}
        >
          <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
          <span className={styles.sideLabel}>新建对话</span>
        </button>

        <div className={styles.searchWrap}>
          <Search className={styles.searchIcon} size={13} strokeWidth={1.8} aria-hidden="true" />
          <input
            className={styles.searchInput}
            type="search"
            placeholder="搜索对话"
            value={historyQuery}
            onChange={(event) => setHistoryQuery(event.target.value)}
          />
        </div>

        <div className={styles.conversationList}>
          {filteredConversations.length > 0 ? (
            filteredConversations.map((conversation) => (
              <div
                key={conversation.id}
                className={[
                  styles.conversationRow,
                  conversation.id === activeConversationId ? styles.conversationRowActive : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <button
                  type="button"
                  className={styles.conversationOpen}
                  disabled={streaming}
                  onClick={() => void openConversation(conversation)}
                >
                  <span className={styles.conversationTitle}>{conversation.title}</span>
                  <span className={styles.conversationMeta}>
                    {formatDateTime(conversation.updatedAt)}
                  </span>
                </button>
                <button
                  type="button"
                  className={styles.conversationDelete}
                  aria-label="删除对话"
                  disabled={streaming}
                  onClick={() => void removeConversation(conversation)}
                >
                  <Trash2 size={12} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>
            ))
          ) : (
            <p className={styles.emptyHistory}>
              {historyQuery ? '没有匹配的对话。' : '暂无历史对话'}
            </p>
          )}
        </div>

        <div className={styles.modelPanel}>
          <div className={styles.modelHead}>
            <span className={styles.modelTitle}>本地模型</span>
            <Switch
              checked={loaded}
              disabled={activating || data?.state === 'not-installed'}
              label="启动本地模型"
              onChange={(next) => void toggle(next)}
            />
          </div>
          {data && data.models.length > 0 ? (
            <div className={styles.modelList}>
              {data.models.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  className={[
                    styles.modelRow,
                    model === item.name ? styles.modelRowActive : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-pressed={model === item.name}
                  disabled={activating || streaming}
                  onClick={() => void selectModel(item.name)}
                >
                  <span className={styles.modelName}>{item.name}</span>
                  <span className={styles.modelMeta}>
                    {activating && model === item.name ? '加载中…' : formatBytes(item.sizeBytes)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className={styles.modelEmpty}>
              {data?.state === 'not-installed'
                ? '未找到 ollama.exe，请先安装 Ollama。'
                : '没有可用模型，请先在 Ollama 拉取模型。'}
            </p>
          )}
        </div>
      </aside>

      <main className={styles.main}>
        <div className={styles.topline}>
          <div className={styles.topStatus}>
            <span className={styles.statusText}>{stateMeta.label}</span>
            <span className={styles.statusSep}>/</span>
            <span className={styles.statusText}>{currentModel ?? '未选择模型'}</span>
            <span className={styles.statusSep}>/</span>
            <span className={styles.statusText}>
              {gpu && gpu.usedMb !== null
                ? `显存 ${gpu.usedMb}/${gpu.totalMb ?? '—'} MB${gpuPercent !== null ? ` · ${gpuPercent}%` : ''}`
                : '显存未获取'}
            </span>
            <span className={styles.statusSep}>/</span>
            <span className={styles.statusText}>{tokenSpeed !== null ? `${tokenSpeed} t/s` : 't/s 未获取'}</span>
            <span className={styles.statusSep}>/</span>
            <span className={styles.statusText}>{generationLabel}</span>
          </div>
          <button
            type="button"
            className={styles.refreshButton}
            disabled={loading}
            aria-label="刷新模型与硬件状态"
            title="手动刷新模型与硬件状态"
            onClick={() => void load(true)}
          >
            <RefreshCw size={13} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        {error ? <InlineError>{error}</InlineError> : null}
        {snapshot && snapshot.issues.length > 0 ? (
          <InlineError>{snapshot.issues[0].message}</InlineError>
        ) : null}

        <div className={styles.chatScroll} ref={listRef} aria-live="polite">
          {messages.length === 0 ? (
            <div className={styles.hero}>
              <AiFace state={faceState} label={faceLabel} />
              <h1 className={styles.greeting}>你好，今天想聊什么？</h1>
              <p className={styles.greetingSub}>
                {loaded
                  ? '输入问题即可开始，支持 Markdown 与 LaTeX 公式。'
                  : '先在左侧选择并启动本地模型，随后即可对话。'}
              </p>
            </div>
          ) : (
            <div className={styles.messageList}>
              {messages.map((item) => {
                const isUser = item.role === 'user'
                const isStreamingItem = streaming && item.id === messages[messages.length - 1]?.id
                return (
                  <div
                    key={item.id}
                    className={[styles.messageRow, isUser ? styles.messageUser : '']
                      .filter(Boolean)
                      .join(' ')}
                  >
                    {!isUser ? <span className={styles.assistantMark} aria-hidden="true">N</span> : null}
                    <div className={styles.messageBody}>
                      <div className={styles.messageMeta}>
                        <span>{isUser ? '你' : currentModel ?? '本地模型'}</span>
                        {!isUser && item.stats?.tokensPerSecond != null ? (
                          <span>{item.stats.tokensPerSecond} t/s</span>
                        ) : null}
                      </div>
                      <div className={[styles.messageBubble, isUser ? styles.userBubble : ''].filter(Boolean).join(' ')}>
                        {isUser ? (
                          <p className={styles.messagePlain}>{item.content}</p>
                        ) : item.content ? (
                          <AiMarkdown text={item.content} />
                        ) : (
                          <p className={styles.messagePlain}>…</p>
                        )}
                        {isStreamingItem && !isUser ? (
                          <span className={styles.streamingCursor} aria-hidden="true" />
                        ) : null}
                        {item.attachments && item.attachments.length > 0 ? (
                          <div className={styles.attachmentList}>
                            {item.attachments.map((file) => (
                              <span key={file.name} className={styles.attachmentChip}>
                                {file.name} · {file.chars} 字符
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {item.sources && item.sources.length > 0 ? (
                          <details className={styles.sources}>
                            <summary>搜索来源 · {item.sources.length} 条</summary>
                            <div className={styles.sourceList}>
                              {item.sources.map((source, index) => (
                                <button
                                  key={source.url}
                                  type="button"
                                  className={styles.sourceItem}
                                  title={source.url}
                                  onClick={() => void window.nenux.ai.openUrl(source.url)}
                                >
                                  <span className={styles.sourceTitle}>
                                    [{index + 1}] {source.title}
                                  </span>
                                  <span className={styles.sourceMeta}>
                                    {source.publishedAt
                                      ? new Date(source.publishedAt).toLocaleString('zh-CN')
                                      : '发布时间未标注'}
                                  </span>
                                  <span className={styles.sourceSnippet}>{source.snippet}</span>
                                </button>
                              ))}
                            </div>
                          </details>
                        ) : null}
                        {item.error ? <div className={styles.messageError}>{item.error}</div> : null}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className={styles.composerWrap}>
          {attachments.length > 0 ? (
            <div className={styles.attachmentList}>
              {attachments.map((file, index) => (
                <button
                  key={`${file.name}-${index}`}
                  type="button"
                  className={`${styles.attachmentChip} ${styles.attachmentChipRemovable}`}
                  title="点击移除"
                  onClick={() => setAttachments((current) => current.filter((_, i) => i !== index))}
                >
                  {file.name} · {file.chars} 字符 ×
                </button>
              ))}
            </div>
          ) : null}

          {fileError ? <InlineError>{fileError}</InlineError> : null}
          {searchError ? <InlineError>{searchError}</InlineError> : null}

          <div className={[styles.promptBox, streaming || searching ? styles.generating : ''].filter(Boolean).join(' ')}>
            <textarea
              ref={textareaRef}
              className={styles.promptInput}
              value={input}
              rows={1}
              placeholder={
                loaded ? '输入消息，Enter 发送，Shift+Enter 换行；支持 $...$ / $$...$$ 公式' : '模型加载后可输入'
              }
              disabled={!loaded || !model}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  void send()
                }
              }}
            />
            <div className={styles.promptBar}>
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPT}
                multiple
                hidden
                onChange={(event) => void handleFiles(event.target.files)}
              />
              <button
                type="button"
                className={styles.promptIconButton}
                disabled={!loaded || streaming}
                aria-label="附加文件"
                title={`附加文本文件（最多 ${MAX_ATTACHMENTS} 个）`}
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={[styles.webToggle, webSearch ? styles.webToggleOn : ''].filter(Boolean).join(' ')}
                aria-pressed={webSearch}
                disabled={streaming || searching}
                title="开启后先通过 Bing RSS 搜索，再把真实结果作为上下文发送给模型"
                onClick={() => {
                  setSearchError(null)
                  setWebSearch((value) => !value)
                }}
              >
                {searching ? '搜索中…' : '联网'}
              </button>
              <select
                className={styles.modelSelect}
                value={model ?? ''}
                aria-label="选择模型"
                disabled={activating || streaming || !data || data.models.length === 0}
                onChange={(event) => void selectModel(event.target.value)}
              >
                {(data?.models ?? []).map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={[styles.sendButton, streaming ? styles.stopButton : ''].filter(Boolean).join(' ')}
                disabled={!streaming && (!loaded || !model || input.trim().length === 0)}
                aria-label={streaming ? '停止生成' : '发送'}
                onClick={() => (streaming ? void stop() : void send())}
              >
                {streaming ? (
                  <Square size={13} strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <Send size={15} strokeWidth={1.9} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
          <p className={styles.composerHint}>
            Enter 发送 · Shift+Enter 换行 · 联网搜索使用 Bing RSS（真实结果，失败会提示） · 文件只在本机读取
          </p>
        </div>
      </main>
    </div>
  )
}
