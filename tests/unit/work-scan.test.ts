import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { LaunchEntryView } from '../../src/shared/types/entries'
import { scanWorkTools } from '../../src/main/modules/entries/workScan'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nenux-work-scan-'))

function write(relative: string, content = 'x'): string {
  const target = path.join(root, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, content)
  return target
}

beforeEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
  fs.mkdirSync(root, { recursive: true })
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('工作目录工具扫描', () => {
  it('识别可执行文件与项目配置，忽略普通资源目录', () => {
    const exe = write('ToolA/bin/tool.exe')
    write('ToolA/package.json', '{}')
    write('ToolB/assets/image.png')
    write('ToolB/readme.txt')
    write('ToolC/uninstall.exe')
    write('ToolD/start.bat')

    const result = scanWorkTools([], root)
    const names = result.candidates.map((item) => item.name)
    expect(names).toContain('ToolA')
    expect(names).toContain('ToolD')
    expect(names).not.toContain('ToolB')
    expect(names).not.toContain('ToolC')

    const toolA = result.candidates.find((item) => item.name === 'ToolA')
    expect(toolA?.target).toBe(exe)
    expect(toolA?.kind).toBe('exe')
    expect(toolA?.evidence.some((item) => item.endsWith('tool.exe'))).toBe(true)
    expect(toolA?.evidence.some((item) => item === 'package.json')).toBe(true)
  })

  it('与现有条目按目标路径或 cwd 去重', () => {
    const exe = write('ToolA/tool.exe')
    const existing = [
      {
        id: 'tool-a',
        name: '已有工具',
        target: exe,
        cwd: null
      }
    ] as LaunchEntryView[]

    const result = scanWorkTools(existing, root)
    const toolA = result.candidates.find((item) => item.name === 'ToolA')
    expect(toolA?.existing).toBe(true)
    expect(toolA?.existingName).toBe('已有工具')
  })

  it('扫描根不存在时明确报错', () => {
    expect(() => scanWorkTools([], path.join(root, 'missing'))).toThrow('扫描目录不存在')
  })
})
