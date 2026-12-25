import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const electronMocks = vi.hoisted(() => ({
  openPath: vi.fn(async () => '')
}))

vi.mock('electron', () => ({
  dialog: { showOpenDialog: vi.fn() },
  shell: { openPath: electronMocks.openPath }
}))

import {
  createGameFolder,
  initGameFolders,
  listGameFolders,
  openGameFolder,
  removeGameFolder,
  updateGameFolder
} from '../../src/main/modules/games/folders'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nenux-game-folders-'))
const storePath = path.join(root, 'game-folders.json')

function makeFolder(name: string): string {
  const target = path.join(root, name)
  fs.mkdirSync(target, { recursive: true })
  return target
}

beforeEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
  fs.mkdirSync(root, { recursive: true })
  electronMocks.openPath.mockClear()
  initGameFolders({ filePath: storePath })
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('游戏文件夹入口', () => {
  it('创建、读取并持久化', () => {
    const target = makeFolder('maps')
    const created = createGameFolder({ name: '测试地图', path: target })
    expect(created.name).toBe('测试地图')
    expect(created.exists).toBe(true)
    expect(listGameFolders()).toHaveLength(1)

    initGameFolders({ filePath: storePath })
    expect(listGameFolders()[0].path).toBe(target)
  })

  it('拒绝重复路径、非目录和不存在的路径', () => {
    const target = makeFolder('mods')
    createGameFolder({ name: 'MOD', path: target })
    expect(() => createGameFolder({ name: '另一个', path: target })).toThrow('已添加')
    expect(() => createGameFolder({ name: '文件', path: storePath })).toThrow('不是文件夹')
    expect(() => createGameFolder({ name: '不存在', path: path.join(root, 'missing') })).toThrow(
      '不存在'
    )
  })

  it('编辑名称和路径，且不删除真实文件夹', () => {
    const first = makeFolder('first')
    const second = makeFolder('second')
    const created = createGameFolder({ name: '旧名称', path: first })
    const updated = updateGameFolder(created.id, { name: '新名称', path: second })
    expect(updated.name).toBe('新名称')
    expect(updated.path).toBe(second)

    removeGameFolder(created.id)
    expect(listGameFolders()).toHaveLength(0)
    expect(fs.existsSync(second)).toBe(true)
  })

  it('打开真实目录，路径消失时给出提示', async () => {
    const target = makeFolder('open-me')
    const created = createGameFolder({ name: '打开', path: target })
    const result = await openGameFolder(created.id)
    expect(result.ok).toBe(true)
    expect(electronMocks.openPath).toHaveBeenCalledWith(target)

    fs.rmSync(target, { recursive: true, force: true })
    const view = listGameFolders()[0]
    expect(view.exists).toBe(false)
    expect(view.error).toBe('路径不存在')
    const failed = await openGameFolder(created.id)
    expect(failed.ok).toBe(false)
  })
})
