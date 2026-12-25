export interface NdjsonSplit {
  lines: string[]
  rest: string
}

/** 从缓冲中切出完整行，保留最后半行。 */
export function splitNdjson(buffer: string): NdjsonSplit {
  const parts = buffer.split('\n')
  const rest = parts.pop() ?? ''
  const lines = parts.map((line) => line.trim()).filter((line) => line.length > 0)
  return { lines, rest }
}

export interface OllamaChatChunk {
  content: string | null
  done: boolean
  evalCount: number | null
  evalDurationNs: number | null
  error: string | null
}

export function parseOllamaChatLine(line: string): OllamaChatChunk | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch {
    return null
  }

  if (!parsed || typeof parsed !== 'object') return null
  const raw = parsed as Record<string, unknown>

  if (typeof raw.error === 'string') {
    return {
      content: null,
      done: true,
      evalCount: null,
      evalDurationNs: null,
      error: raw.error
    }
  }

  const message = raw.message
  const content =
    message && typeof message === 'object' && typeof (message as { content?: unknown }).content === 'string'
      ? ((message as { content: string }).content as string)
      : null

  const evalCount = typeof raw.eval_count === 'number' ? raw.eval_count : null
  const evalDurationNs =
    typeof raw.eval_duration === 'number' ? raw.eval_duration : null

  return {
    content,
    done: raw.done === true,
    evalCount,
    evalDurationNs,
    error: null
  }
}

/** tokens/s：优先用 Ollama 的 eval_count / eval_duration（纳秒）。 */
export function tokensPerSecond(
  evalCount: number | null,
  evalDurationNs: number | null
): number | null {
  if (!evalCount || !evalDurationNs || evalDurationNs <= 0) return null
  return Math.round((evalCount / (evalDurationNs / 1e9)) * 10) / 10
}
