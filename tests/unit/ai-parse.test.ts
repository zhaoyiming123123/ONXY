import { describe, expect, it } from 'vitest'
import {
  parseOllamaChatLine,
  splitNdjson,
  tokensPerSecond
} from '../../src/main/modules/ai/ndjson'
import {
  buildAttachmentContext,
  decodeTextAttachment,
  validateAttachmentMeta
} from '../../src/shared/aiFiles'

describe('NDJSON 分片', () => {
  it('保留未完成的半行', () => {
    expect(splitNdjson('a\nb\nc')).toEqual({ lines: ['a', 'b'], rest: 'c' })
  })

  it('跳过空行', () => {
    expect(splitNdjson('\n{}\n\n')).toEqual({ lines: ['{}'], rest: '' })
  })
})

describe('Ollama 聊天行解析', () => {
  it('解析内容与结束统计', () => {
    const chunk = parseOllamaChatLine(
      JSON.stringify({
        message: { role: 'assistant', content: '你好' },
        done: false
      })
    )
    expect(chunk?.content).toBe('你好')
    expect(chunk?.done).toBe(false)
  })

  it('解析 eval 统计', () => {
    const chunk = parseOllamaChatLine(
      JSON.stringify({ done: true, eval_count: 128, eval_duration: 2_500_000_000 })
    )
    expect(chunk?.done).toBe(true)
    expect(chunk?.evalCount).toBe(128)
    expect(chunk?.evalDurationNs).toBe(2_500_000_000)
  })

  it('错误行与坏 JSON', () => {
    expect(parseOllamaChatLine('{"error":"model not found"}')?.error).toBe('model not found')
    expect(parseOllamaChatLine('not json')).toBeNull()
  })
})

describe('token 速度', () => {
  it('eval_count / eval_duration（纳秒）', () => {
    expect(tokensPerSecond(128, 2_500_000_000)).toBe(51.2)
  })

  it('无效输入返回 null', () => {
    expect(tokensPerSecond(null, 1e9)).toBeNull()
    expect(tokensPerSecond(10, 0)).toBeNull()
  })
})

describe('附件规则', () => {
  it('只接受白名单扩展名与大小限制', () => {
    expect(validateAttachmentMeta('a.md', 1024).ok).toBe(true)
    expect(validateAttachmentMeta('a.png', 1024).ok).toBe(false)
    expect(validateAttachmentMeta('a.log', 300 * 1024).ok).toBe(false)
  })

  it('拒绝二进制与非法 UTF-8', () => {
    expect(decodeTextAttachment(new Uint8Array([0, 1, 2])).ok).toBe(false)
    expect(decodeTextAttachment(new Uint8Array([0xff, 0xfe, 0xfd])).ok).toBe(false)
  })

  it('上下文标注本地文件', () => {
    const text = buildAttachmentContext([{ name: 'a.md', chars: 3, content: 'abc' }])
    expect(text).toContain('未上传')
    expect(text).toContain('a.md（3 字符）')
    expect(text).toContain('abc')
  })
})
