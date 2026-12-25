export const MAX_ATTACHMENT_BYTES = 200 * 1024
export const MAX_ATTACHMENTS = 3

export const ACCEPTED_ATTACHMENT_EXTENSIONS = [
  'txt',
  'md',
  'markdown',
  'json',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'py',
  'java',
  'c',
  'h',
  'cpp',
  'hpp',
  'cs',
  'go',
  'rs',
  'log',
  'csv',
  'yaml',
  'yml',
  'toml',
  'ini',
  'cfg',
  'sql',
  'sh',
  'css',
  'html',
  'xml'
] as const

export interface PreparedAttachment {
  name: string
  chars: number
  content: string
}

export function extensionOf(name: string): string {
  const index = name.lastIndexOf('.')
  return index >= 0 ? name.slice(index + 1).toLowerCase() : ''
}

export function validateAttachmentMeta(
  name: string,
  size: number
): { ok: true } | { ok: false; reason: string } {
  if (!ACCEPTED_ATTACHMENT_EXTENSIONS.includes(extensionOf(name) as never)) {
    return { ok: false, reason: `不支持的文件类型：${name}` }
  }
  if (size > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      reason: `${name} 超过 ${Math.round(MAX_ATTACHMENT_BYTES / 1024)} KB 限制`
    }
  }
  return { ok: true }
}

export function decodeTextAttachment(
  bytes: Uint8Array
): { ok: true; text: string } | { ok: false; reason: string } {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (text.includes('\u0000')) {
      return { ok: false, reason: '文件看起来是二进制内容' }
    }
    return { ok: true, text }
  } catch {
    return { ok: false, reason: '文件不是有效的 UTF-8 文本' }
  }
}

/** 把附件拼到用户消息前面，明确标注是本地文件、未上传。 */
export function buildAttachmentContext(files: PreparedAttachment[]): string {
  if (files.length === 0) return ''

  const blocks = files.map(
    (file) =>
      `--- 文件：${file.name}（${file.chars} 字符）---\n${file.content}\n--- 文件结束 ---`
  )

  return [
    '以下是用户提供的本地文件，仅作为本次对话的上下文，未上传到任何服务器：',
    ...blocks
  ].join('\n\n')
}
