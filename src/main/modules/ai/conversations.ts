import type { ChatMessage, SavedConversation } from '@shared/types/ai'
import { readJson, writeJsonAtomic } from '../../core/store'

interface ConversationsFile {
  schemaVersion: 1
  items: SavedConversation[]
}

const MAX_CONVERSATIONS = 30
const MAX_MESSAGES = 100
const MAX_MESSAGE_CHARS = 32000
const MAX_TOTAL_CHARS = 200000

let filePath = ''
let cache: ConversationsFile | null = null

export function initConversations(path: string): void {
  filePath = path
  cache = null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeMessage(raw: unknown): ChatMessage | null {
  if (!isRecord(raw)) return null
  if (raw.role !== 'user' && raw.role !== 'assistant') return null
  if (typeof raw.content !== 'string') return null
  const content = raw.content
  if (content.length === 0 || content.length > MAX_MESSAGE_CHARS) return null
  return { role: raw.role, content }
}

function normalizeConversation(raw: unknown): SavedConversation | null {
  if (!isRecord(raw)) return null
  if (typeof raw.id !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(raw.id)) return null
  if (typeof raw.model !== 'string' || raw.model.length === 0 || raw.model.length > 120) {
    return null
  }
  if (!Array.isArray(raw.messages)) return null

  let total = 0
  const messages: ChatMessage[] = []
  for (const item of raw.messages.slice(0, MAX_MESSAGES)) {
    const message = normalizeMessage(item)
    if (!message) continue
    total += message.content.length
    if (total > MAX_TOTAL_CHARS) break
    messages.push(message)
  }
  if (messages.length === 0) return null

  const title =
    typeof raw.title === 'string' && raw.title.trim()
      ? raw.title.trim().slice(0, 80)
      : '未命名对话'
  const now = new Date().toISOString()

  return {
    id: raw.id,
    title,
    model: raw.model,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    messages
  }
}

function load(): ConversationsFile {
  if (cache) return cache

  const raw = readJson<unknown>(filePath, null)
  const items: SavedConversation[] = []
  if (isRecord(raw) && Array.isArray(raw.items)) {
    for (const item of raw.items.slice(0, MAX_CONVERSATIONS)) {
      const conversation = normalizeConversation(item)
      if (conversation) items.push(conversation)
    }
  }

  items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  cache = { schemaVersion: 1, items }
  return cache
}

function persist(): void {
  if (!cache) return
  writeJsonAtomic(filePath, cache)
}

export function listConversations(): SavedConversation[] {
  return load().items.map((item) => ({
    ...item,
    messages: item.messages.map((message) => ({ ...message }))
  }))
}

export function saveConversation(raw: unknown): SavedConversation {
  const conversation = normalizeConversation(raw)
  if (!conversation) throw new Error('对话内容无效')

  const file = load()
  const now = new Date().toISOString()
  const existing = file.items.find((item) => item.id === conversation.id)

  // 内容完全一致时不做任何写入，避免切换会话导致列表时间/顺序变化。
  if (
    existing &&
    existing.model === conversation.model &&
    existing.title === conversation.title &&
    existing.messages.length === conversation.messages.length &&
    existing.messages.every(
      (message, index) =>
        message.role === conversation.messages[index].role &&
        message.content === conversation.messages[index].content
    )
  ) {
    return { ...existing, messages: existing.messages.map((message) => ({ ...message })) }
  }

  const saved: SavedConversation = {
    ...conversation,
    createdAt: existing?.createdAt ?? conversation.createdAt,
    updatedAt: now
  }

  file.items = [saved, ...file.items.filter((item) => item.id !== saved.id)].slice(
    0,
    MAX_CONVERSATIONS
  )
  persist()
  return saved
}

export function deleteConversation(id: unknown): void {
  if (typeof id !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
    throw new Error('无效的对话 ID')
  }
  const file = load()
  const next = file.items.filter((item) => item.id !== id)
  if (next.length !== file.items.length) {
    file.items = next
    persist()
  }
}
