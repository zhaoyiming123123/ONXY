import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  deleteConversation,
  initConversations,
  listConversations,
  saveConversation
} from '../../src/main/modules/ai/conversations'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nenux-ai-'))
const file = path.join(dir, 'conversations.json')

function conversation(id: string, title = '测试对话') {
  return {
    id,
    title,
    model: 'qwen2.5:0.5b',
    createdAt: '2026-11-15T00:00:00.000Z',
    updatedAt: '2026-11-15T00:00:00.000Z',
    messages: [
      { role: 'user', content: '你好' },
      { role: 'assistant', content: '你好，有什么可以帮你？' }
    ]
  }
}

beforeEach(() => {
  fs.rmSync(file, { force: true })
  initConversations(file)
})

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('AI 会话存储', () => {
  it('保存、列出并保持最新在前', () => {
    saveConversation(conversation('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', '第一个'))
    saveConversation(conversation('11111111-2222-3333-4444-555555555555', '第二个'))
    const list = listConversations()
    expect(list).toHaveLength(2)
    expect(list[0].title).toBe('第二个')
  })

  it('重复 id 更新而不是重复插入', () => {
    const id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
    saveConversation(conversation(id, '旧标题'))
    saveConversation(conversation(id, '新标题'))
    const list = listConversations()
    expect(list).toHaveLength(1)
    expect(list[0].title).toBe('新标题')
  })

  it('删除会话', () => {
    const id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
    saveConversation(conversation(id))
    deleteConversation(id)
    expect(listConversations()).toHaveLength(0)
  })

  it('拒绝无效内容', () => {
    expect(() => saveConversation({ id: 'bad', messages: [] })).toThrow()
  })
})
