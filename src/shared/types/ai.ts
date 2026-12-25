import type { Snapshot } from './common'

export type OllamaState = 'not-installed' | 'not-running' | 'no-models' | 'ready'

export interface AiModel {
  name: string
  sizeBytes: number
  modifiedAt: string
  parameterSize: string | null
  quantization: string | null
}

export interface AiGpuInfo {
  usedMb: number | null
  totalMb: number | null
}

export interface AiInfo {
  state: OllamaState
  version: string | null
  models: AiModel[]
  ollamaPath: string | null
  gpu: AiGpuInfo | null
  loadedModel: string | null
  /** Ollama /api/ps 报告的模型显存（权重 + KV），MB。 */
  modelVramMb: number | null
  loadMs: number | null
}

export type AiSnapshot = Snapshot<AiInfo>

export type ChatRole = 'user' | 'assistant' | 'system'

export interface ChatMessage {
  role: ChatRole
  content: string
}

export interface AiChatRequest {
  requestId: string
  model: string
  messages: ChatMessage[]
}

export type AiChatEventType = 'chunk' | 'done' | 'error' | 'cancelled'

export interface AiChatEvent {
  requestId: string
  type: AiChatEventType
  delta?: string
  tokensPerSecond?: number | null
  evalCount?: number | null
  error?: string
}

export interface SavedConversation {
  id: string
  title: string
  model: string
  createdAt: string
  updatedAt: string
  messages: ChatMessage[]
}

export interface AiAttachedFile {
  name: string
  chars: number
  content: string
}

/** 联网能力预留：本期不实现任何外部请求。 */
export interface AiCapabilities {
  web: false
}

export interface WebSearchSource {
  title: string
  url: string
  snippet: string
  publishedAt: string | null
}

export interface WebSearchResult {
  query: string
  effectiveQuery: string
  intent: string
  sources: WebSearchSource[]
  error: string | null
  searchedAt: string
}
