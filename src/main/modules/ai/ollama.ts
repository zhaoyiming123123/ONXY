import type { AiModel, ChatMessage } from '@shared/types/ai'
import { parseOllamaChatLine, splitNdjson, tokensPerSecond } from './ndjson'

export const OLLAMA_BASE_URL = 'http://127.0.0.1:11434'

interface RawModel {
  name?: unknown
  size?: unknown
  modified_at?: unknown
  details?: {
    parameter_size?: unknown
    quantization_level?: unknown
  }
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 3000
): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(`${OLLAMA_BASE_URL}${path}`, {
      ...init,
      signal: controller.signal
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    return (await response.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

export async function getVersion(): Promise<string | null> {
  try {
    const data = await requestJson<{ version?: unknown }>('/api/version', {}, 1500)
    return typeof data.version === 'string' ? data.version : null
  } catch {
    return null
  }
}

export async function getModels(): Promise<AiModel[]> {
  const data = await requestJson<{ models?: RawModel[] }>('/api/tags', {}, 5000)
  const models = Array.isArray(data.models) ? data.models : []

  return models.map((raw) => ({
    name: typeof raw.name === 'string' ? raw.name : '未知模型',
    sizeBytes: typeof raw.size === 'number' ? raw.size : 0,
    modifiedAt: typeof raw.modified_at === 'string' ? raw.modified_at : '',
    parameterSize:
      typeof raw.details?.parameter_size === 'string' ? raw.details.parameter_size : null,
    quantization:
      typeof raw.details?.quantization_level === 'string'
        ? raw.details.quantization_level
        : null
  }))
}

export interface RunningModel {
  name: string
  sizeVramBytes: number | null
}

export async function getRunningModels(): Promise<RunningModel[]> {
  const data = await requestJson<{ models?: Array<Record<string, unknown>> }>(
    '/api/ps',
    {},
    3000
  )
  const models = Array.isArray(data.models) ? data.models : []

  return models.map((raw) => ({
    name: typeof raw.name === 'string' ? raw.name : '未知模型',
    sizeVramBytes: typeof raw.size_vram === 'number' ? raw.size_vram : null
  }))
}

/** 预加载模型；空 prompt 被拒时回退成 1 token 的对话请求。 */
export async function preloadModel(model: string): Promise<void> {
  try {
    await requestJson(
      '/api/generate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, keep_alive: '30m', stream: false })
      },
      120000
    )
    return
  } catch {
    await requestJson(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          keep_alive: '30m',
          stream: false,
          messages: [{ role: 'user', content: 'hi' }],
          options: { num_predict: 1 }
        })
      },
      120000
    )
  }
}

export async function unloadModel(model: string): Promise<void> {
  try {
    await requestJson(
      '/api/generate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, keep_alive: 0, stream: false })
      },
      10000
    )
  } catch {
    // 卸载失败不阻断开关状态。
  }
}

export interface ChatCallbacks {
  onDelta: (delta: string) => void
  onDone: (stats: { tokensPerSecond: number | null; evalCount: number | null }) => void
  onError: (message: string) => void
  onCancelled: () => void
}

export async function chatStream(
  model: string,
  messages: ChatMessage[],
  callbacks: ChatCallbacks,
  signal: AbortSignal
): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: true }),
      signal
    })
  } catch (error) {
    if (signal.aborted) {
      callbacks.onCancelled()
      return
    }
    callbacks.onError(error instanceof Error ? error.message : String(error))
    return
  }

  if (!response.ok || !response.body) {
    callbacks.onError(`Ollama 返回 HTTP ${response.status}`)
    return
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const split = splitNdjson(buffer)
      buffer = split.rest

      for (const line of split.lines) {
        const chunk = parseOllamaChatLine(line)
        if (!chunk) continue
        if (chunk.error) {
          callbacks.onError(chunk.error)
          return
        }
        if (chunk.content) {
          callbacks.onDelta(chunk.content)
        }
        if (chunk.done) {
          callbacks.onDone({
            tokensPerSecond: tokensPerSecond(chunk.evalCount, chunk.evalDurationNs),
            evalCount: chunk.evalCount
          })
          return
        }
      }
    }

    if (signal.aborted) {
      callbacks.onCancelled()
      return
    }
    callbacks.onDone({ tokensPerSecond: null, evalCount: null })
  } catch (error) {
    if (signal.aborted) {
      callbacks.onCancelled()
      return
    }
    callbacks.onError(error instanceof Error ? error.message : String(error))
  } finally {
    reader.releaseLock()
  }
}
