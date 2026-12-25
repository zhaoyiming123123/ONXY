import fs from 'node:fs'
import type {
  AiChatEvent,
  AiChatRequest,
  AiInfo,
  AiModel,
  AiSnapshot
} from '@shared/types/ai'
import type { SnapshotIssue } from '@shared/types/common'
import { launchProcess, run } from '../../core/exec'
import { readGpuMemory } from '../hardware/service'
import {
  chatStream,
  getModels,
  getRunningModels,
  getVersion,
  preloadModel,
  unloadModel
} from './ollama'
import { deleteConversation, listConversations, saveConversation } from './conversations'

const CACHE_TTL_MS = 3000

interface AiRuntimeConfig {
  model: string
  ollamaPath: string
}

const DEFAULT_RUNTIME_CONFIG: AiRuntimeConfig = {
  model: 'qwen2.5:0.5b',
  ollamaPath: ''
}

let readConfig: () => AiRuntimeConfig = () => DEFAULT_RUNTIME_CONFIG

let cache: AiSnapshot | null = null
let cacheAt = 0
let inFlight: Promise<AiSnapshot> | null = null
let loadedModel: string | null = null
let loadMs: number | null = null
const chats = new Map<string, AbortController>()

export function configureAiService(getConfig: () => AiRuntimeConfig): void {
  readConfig = getConfig
}

function invalidate(): void {
  cache = null
  cacheAt = 0
}

export function resolveOllamaPath(): string | null {
  const config = readConfig()
  if (config.ollamaPath && fs.existsSync(config.ollamaPath)) {
    return config.ollamaPath
  }
  return null
}

async function resolveFromPathEnv(): Promise<string | null> {
  const result = await run('where.exe', ['ollama'], { timeoutMs: 4000, encoding: 'utf8' })
  if (result.code !== 0) return null
  const first = result.stdout
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
  return first && fs.existsSync(first) ? first : null
}

export function getLoadedModel(): string | null {
  return loadedModel
}

async function ensureService(): Promise<boolean> {
  if (await getVersion()) return true

  const executable = resolveOllamaPath() ?? (await resolveFromPathEnv())
  if (!executable) throw new Error('未找到 ollama.exe')

  await launchProcess(executable, ['serve'])

  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await getVersion()) return true
    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  return false
}

async function readGpu(): Promise<{ usedMb: number | null; totalMb: number | null } | null> {
  try {
    return await readGpuMemory()
  } catch {
    return null
  }
}

async function loadSnapshot(): Promise<AiSnapshot> {
  const started = Date.now()
  const issues: SnapshotIssue[] = []
  const executable = resolveOllamaPath() ?? (await resolveFromPathEnv())

  const version = await getVersion()
  let models: AiModel[] = []
  let state: AiInfo['state'] = 'not-running'

  if (!executable) {
    state = 'not-installed'
  } else if (!version) {
    state = 'not-running'
  } else {
    try {
      models = await getModels()
      state = models.length > 0 ? 'ready' : 'no-models'
    } catch (error) {
      issues.push({
        source: 'ollama /api/tags',
        code: 'probe-failed',
        message: error instanceof Error ? error.message : String(error)
      })
      state = 'no-models'
    }
  }

  let modelVramMb: number | null = null
  if (state === 'ready') {
    try {
      const running = await getRunningModels()
      if (running.length > 0) {
        loadedModel = running[0].name
        const bytes = running[0].sizeVramBytes
        modelVramMb = bytes ? Math.round(bytes / (1024 * 1024)) : null
      } else {
        loadedModel = null
        modelVramMb = null
      }
    } catch {
      // /api/ps 失败时保留内存中的加载状态。
    }
  }

  const gpu = await readGpu()
  const info: AiInfo = {
    state,
    version,
    models,
    ollamaPath: executable,
    gpu,
    loadedModel,
    modelVramMb,
    loadMs
  }

  return {
    fetchedAt: new Date().toISOString(),
    data: info,
    issues,
    durationMs: Date.now() - started
  }
}

export function getAiSnapshot(force = false): Promise<AiSnapshot> {
  const current = Date.now()
  if (!force && cache && current - cacheAt < CACHE_TTL_MS) {
    return Promise.resolve(cache)
  }
  if (inFlight) return inFlight

  inFlight = loadSnapshot()
    .then((snapshot) => {
      cache = snapshot
      cacheAt = Date.now()
      return snapshot
    })
    .finally(() => {
      inFlight = null
    })

  return inFlight
}

export async function startAi(force = false): Promise<AiSnapshot> {
  const snapshot = await getAiSnapshot(true)
  if (snapshot.data.state === 'not-installed') {
    throw new Error('未找到 ollama.exe，请先安装 Ollama')
  }

  if (!(await getVersion())) {
    const ok = await ensureService()
    if (!ok) throw new Error('Ollama 服务在 20 秒内没有启动')
  }

  const latest = await getAiSnapshot(true)
  const models = latest.data.models
  if (models.length === 0) {
    throw new Error('没有可用模型，请先在 Ollama 中拉取模型')
  }

  const preferred = readConfig().model
  const model = models.some((item) => item.name === preferred)
    ? preferred
    : models[0].name

  if (loadedModel !== model || force) {
    const startedAt = Date.now()
    await preloadModel(model)
    loadMs = Date.now() - startedAt
    loadedModel = model
  }

  invalidate()
  return getAiSnapshot(true)
}

export async function stopModel(): Promise<AiSnapshot> {
  if (loadedModel) {
    await unloadModel(loadedModel)
    loadedModel = null
    loadMs = null
  }
  invalidate()
  return getAiSnapshot(true)
}

export function cancelChat(requestId: string): boolean {
  const controller = chats.get(requestId)
  if (!controller) return false
  controller.abort()
  return true
}

export async function startChat(
  request: AiChatRequest,
  send: (event: AiChatEvent) => void
): Promise<void> {
  const { requestId, model, messages } = request

  if (chats.has(requestId)) {
    send({ requestId, type: 'error', error: '该请求已在执行' })
    return
  }

  if (!(await getVersion())) {
    try {
      await ensureService()
    } catch (error) {
      send({
        requestId,
        type: 'error',
        error: error instanceof Error ? error.message : String(error)
      })
      return
    }
  }

  const controller = new AbortController()
  chats.set(requestId, controller)
  loadedModel = model

  try {
    await chatStream(
      model,
      messages,
      {
        onDelta: (delta) => send({ requestId, type: 'chunk', delta }),
        onDone: (stats) =>
          send({
            requestId,
            type: 'done',
            tokensPerSecond: stats.tokensPerSecond,
            evalCount: stats.evalCount
          }),
        onError: (message) => send({ requestId, type: 'error', error: message }),
        onCancelled: () => send({ requestId, type: 'cancelled' })
      },
      controller.signal
    )
  } finally {
    chats.delete(requestId)
    invalidate()
  }
}

export const aiService = {
  get: (force = false) => getAiSnapshot(force),
  start: (force = false) => startAi(force),
  stopModel: () => stopModel(),
  chat: (request: AiChatRequest, send: (event: AiChatEvent) => void) =>
    startChat(request, send),
  cancel: (requestId: string) => cancelChat(requestId),
  conversations: () => listConversations(),
  saveConversation: (raw: unknown) => saveConversation(raw),
  deleteConversation: (id: unknown) => deleteConversation(id)
}
