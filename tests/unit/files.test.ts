import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const electronMocks = vi.hoisted(() => ({
  openPath: vi.fn(async () => ''),
  showItemInFolder: vi.fn(),
  getFileIcon: vi.fn(),
  createThumbnail: vi.fn()
}))

vi.mock('electron', () => ({
  dialog: { showOpenDialog: vi.fn() },
  app: { getFileIcon: electronMocks.getFileIcon },
  nativeImage: { createThumbnailFromPath: electronMocks.createThumbnail },
  shell: {
    openPath: electronMocks.openPath,
    showItemInFolder: electronMocks.showItemInFolder
  }
}))

import {
  addDirectory,
  addLibraryEntries,
  getFilesState,
  initFilesService,
  openFile,
  previewFile,
  removeDirectory,
  removeLibraryEntry,
  revealFile,
  scanFiles
} from '../../src/main/modules/files/service'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nenux-files-test-'))
const sourcesPath = path.join(root, 'file-sources.json')
const cachePath = path.join(root, 'file-cache.json')
const dirA = path.join(root, 'a')

function fakeImage(width: number, height: number) {
  return {
    isEmpty: () => false,
    getSize: () => ({ width, height }),
    toDataURL: () => `data:image/png;base64,${width}x${height}`
  }
}

const emptyImage = {
  isEmpty: () => true,
  getSize: () => ({ width: 0, height: 0 }),
  toDataURL: () => ''
}

function write(filePath: string, content = 'x'): string {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, content)
  return filePath
}

beforeEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
  fs.mkdirSync(dirA, { recursive: true })
  electronMocks.getFileIcon.mockReset()
  electronMocks.getFileIcon.mockResolvedValue(emptyImage)
  electronMocks.createThumbnail.mockReset()
  electronMocks.createThumbnail.mockResolvedValue(emptyImage)
  electronMocks.openPath.mockClear()
  electronMocks.showItemInFolder.mockClear()
  initFilesService({ sourcesPath, cachePath })
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('文件目录配置', () => {
  it('添加目录并持久化', async () => {
    const state = await addDirectory(dirA)
    expect(state.directories).toHaveLength(1)
    expect(state.directories[0].readable).toBe(true)

    const saved = JSON.parse(fs.readFileSync(sourcesPath, 'utf8')) as { directories: string[] }
    expect(saved.directories).toHaveLength(1)
    expect(saved.directories[0]).toBe(path.resolve(dirA))

    initFilesService({ sourcesPath, cachePath })
    expect((await getFilesState()).directories).toHaveLength(1)
  })

  it('拒绝重复与重叠目录', async () => {
    await addDirectory(dirA)
    await expect(addDirectory(dirA)).rejects.toThrow('已配置')
    await expect(addDirectory(dirA.toUpperCase())).rejects.toThrow()

    const nested = path.join(dirA, 'nested')
    fs.mkdirSync(nested)
    await expect(addDirectory(nested)).rejects.toThrow('重叠')
  })

  it('拒绝不存在的目录', async () => {
    await expect(addDirectory(path.join(root, 'missing'))).rejects.toThrow('目录不存在')
  })

  it('移除目录并持久化', async () => {
    await addDirectory(dirA)
    const state = await removeDirectory(dirA)
    expect(state.directories).toHaveLength(0)

    const saved = JSON.parse(fs.readFileSync(sourcesPath, 'utf8')) as { directories: string[] }
    expect(saved.directories).toHaveLength(0)
  })
})

describe('音乐 / 书架发现', () => {
  it('添加音乐文件夹后递归发现内部音乐文件，忽略目录与非音乐文件', async () => {
    const musicDir = path.join(dirA, 'music')
    write(path.join(musicDir, 'song.mp3'))
    write(path.join(musicDir, 'nested', 'live.flac'))
    write(path.join(musicDir, 'nested', 'deeper', 'voice.m4a'))
    write(path.join(musicDir, 'notes.txt'))
    write(path.join(musicDir, 'cover.png'))
    write(path.join(musicDir, 'movie.mp4'))

    const state = await addLibraryEntries('music', [musicDir])

    expect(state.music).toHaveLength(1)
    expect(state.music[0].isDirectory).toBe(true)
    expect(state.musicFiles.map((file) => file.name).sort()).toEqual([
      'live.flac',
      'song.mp3',
      'voice.m4a'
    ])
    expect(state.musicFiles.every((file) => file.kind === 'audio')).toBe(true)
    expect(state.musicFiles.every((file) => fs.statSync(file.path).isFile())).toBe(true)
  })

  it('添加书籍文件夹后递归发现电子书，忽略图片/音频/压缩包', async () => {
    const booksDir = path.join(dirA, 'books')
    write(path.join(booksDir, 'novel.epub'))
    write(path.join(booksDir, 'manual.pdf'))
    write(path.join(booksDir, 'notes.txt'))
    write(path.join(booksDir, 'nested', 'kindle.azw3'))
    write(path.join(booksDir, 'nested', 'old.mobi'))
    write(path.join(booksDir, 'cover.jpg'))
    write(path.join(booksDir, 'sound.mp3'))
    write(path.join(booksDir, 'bundle.zip'))

    const state = await addLibraryEntries('bookshelf', [booksDir])

    expect(state.bookshelf).toHaveLength(1)
    expect(state.bookshelfFiles.map((file) => file.name).sort()).toEqual([
      'kindle.azw3',
      'manual.pdf',
      'notes.txt',
      'novel.epub',
      'old.mobi'
    ])
    expect(state.bookshelfFiles.some((file) => file.name === 'cover.jpg')).toBe(false)
    expect(state.bookshelfFiles.some((file) => file.name === 'bundle.zip')).toBe(false)
  })

  it('单独添加音乐文件或电子书文件时直接展示', async () => {
    const song = write(path.join(dirA, 'single.mp3'))
    const book = write(path.join(dirA, 'single.epub'))

    const music = await addLibraryEntries('music', [song])
    expect(music.musicFiles).toHaveLength(1)
    expect(music.musicFiles[0].path).toBe(song)
    expect(music.musicFiles[0].sourcePath).toBe(song)

    const bookshelf = await addLibraryEntries('bookshelf', [book])
    expect(bookshelf.bookshelfFiles).toHaveLength(1)
    expect(bookshelf.bookshelfFiles[0].path).toBe(book)
  })

  it('拒绝把不支持的文件格式加入音乐或书架', async () => {
    const zip = write(path.join(dirA, 'archive.zip'))
    const image = write(path.join(dirA, 'cover.png'))

    await expect(addLibraryEntries('music', [zip])).rejects.toThrow('不支持的音频格式')
    await expect(addLibraryEntries('bookshelf', [image])).rejects.toThrow(
      '不支持的电子书格式'
    )
  })

  it('文件夹与单独文件重叠时同一文件只出现一次', async () => {
    const musicDir = path.join(dirA, 'music')
    const song = write(path.join(musicDir, 'song.mp3'))
    write(path.join(musicDir, 'nested', 'other.flac'))

    const state = await addLibraryEntries('music', [musicDir, song])
    expect(state.musicFiles).toHaveLength(2)
    expect(state.musicFiles.filter((file) => file.path === song)).toHaveLength(1)
  })

  it('重叠的文件夹来源不会重复展示同一文件', async () => {
    const musicDir = path.join(dirA, 'music')
    const nested = path.join(musicDir, 'nested')
    write(path.join(musicDir, 'a.mp3'))
    write(path.join(nested, 'b.mp3'))

    const state = await addLibraryEntries('music', [musicDir, nested])
    expect(state.musicFiles.map((file) => file.name).sort()).toEqual(['a.mp3', 'b.mp3'])
  })

  it('移除来源后其内部文件不再展示', async () => {
    const first = path.join(dirA, 'first')
    const second = path.join(dirA, 'second')
    write(path.join(first, 'one.mp3'))
    write(path.join(second, 'two.mp3'))

    let state = await addLibraryEntries('music', [first, second])
    expect(state.musicFiles).toHaveLength(2)

    state = await removeLibraryEntry('music', first)
    expect(state.music).toHaveLength(1)
    expect(state.musicFiles.map((file) => file.name)).toEqual(['two.mp3'])
  })

  it('来源目录消失时给出提示且不再展示其内容', async () => {
    const musicDir = path.join(dirA, 'gone')
    write(path.join(musicDir, 'song.mp3'))
    await addLibraryEntries('music', [musicDir])
    fs.rmSync(musicDir, { recursive: true, force: true })

    const state = await getFilesState()
    expect(state.music[0].exists).toBe(false)
    expect(state.musicFiles).toHaveLength(0)
    expect(state.libraryIssues.some((issue) => issue.code === 'missing-path')).toBe(true)
  })

  it('无权限目录的读取失败会出现在提示中', async () => {
    const musicDir = path.join(dirA, 'denied')
    write(path.join(musicDir, 'song.mp3'))
    await addLibraryEntries('music', [musicDir])

    const spy = vi
      .spyOn(fs.promises, 'readdir')
      .mockRejectedValueOnce(Object.assign(new Error('permission denied'), { code: 'EACCES' }))
    try {
      const state = await getFilesState()
      expect(state.musicFiles).toHaveLength(0)
      expect(state.libraryIssues.some((issue) => issue.code === 'read-failed')).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })

  it('符号链接/junction 不会越权扫描到外部目录', async () => {
    const outside = path.join(root, 'outside')
    write(path.join(outside, 'secret.mp3'))
    const musicDir = path.join(dirA, 'linked')
    fs.mkdirSync(musicDir, { recursive: true })

    try {
      fs.symlinkSync(outside, path.join(musicDir, 'jump'), 'junction')
    } catch {
      return
    }

    const state = await addLibraryEntries('music', [musicDir])
    expect(state.musicFiles).toHaveLength(0)
  })
})

describe('文档识别', () => {
  it('全局最近文件中的常见文档格式被识别为 document', async () => {
    const documents = [
      'a.pdf',
      'b.doc',
      'c.docx',
      'd.xls',
      'e.xlsx',
      'f.ppt',
      'g.pptx',
      'h.md'
    ]
    const base = Date.parse('2026-04-01T00:00:00Z')
    documents.forEach((name, index) => {
      const file = write(path.join(dirA, name))
      const time = new Date(base + index * 60_000)
      fs.utimesSync(file, time, time)
    })
    await addDirectory(dirA)

    const state = await scanFiles()
    expect(state.lastScan?.files).toHaveLength(8)
    expect(state.lastScan?.files.every((file) => file.kind === 'document')).toBe(true)
  })

  it('电子书单独归类，不混入文档', async () => {
    const book = write(path.join(dirA, 'book.epub'))
    await addDirectory(dirA)

    const state = await scanFiles()
    expect(state.lastScan?.files).toHaveLength(1)
    expect(state.lastScan?.files[0].path).toBe(book)
    expect(state.lastScan?.files[0].kind).toBe('ebook')
  })
})

describe('打开与定位的路径校验', () => {
  it('拒绝配置范围外的路径', async () => {
    const outside = path.join(root, 'outside.txt')
    fs.writeFileSync(outside, 'x')
    await addDirectory(dirA)

    const openResult = await openFile(outside)
    expect(openResult.ok).toBe(false)
    expect(openResult.message).toContain('允许范围')

    const revealResult = await revealFile(outside)
    expect(revealResult.ok).toBe(false)
    expect(revealResult.message).toContain('允许范围')
  })

  it('允许打开和定位配置目录内的文件', async () => {
    const file = path.join(dirA, 'open.txt')
    fs.writeFileSync(file, 'x')
    await addDirectory(dirA)

    const openResult = await openFile(file)
    expect(openResult.ok).toBe(true)
    expect(electronMocks.openPath).toHaveBeenCalledWith(file)

    const revealResult = await revealFile(file)
    expect(revealResult.ok).toBe(true)
    expect(electronMocks.showItemInFolder).toHaveBeenCalledWith(file)
  })

  it('允许打开音乐文件夹内发现的实际文件', async () => {
    const musicDir = path.join(dirA, 'music')
    const song = write(path.join(musicDir, 'song.mp3'))
    const state = await addLibraryEntries('music', [musicDir])
    expect(state.musicFiles[0].path).toBe(song)

    const result = await openFile(state.musicFiles[0].path)
    expect(result.ok).toBe(true)
    expect(electronMocks.openPath).toHaveBeenCalledWith(song)
  })

  it('目录内不存在的文件给出明确错误', async () => {
    await addDirectory(dirA)
    const result = await openFile(path.join(dirA, 'missing.txt'))
    expect(result.ok).toBe(false)
    expect(result.message).toContain('不存在')
  })
})

describe('缩略图 / 文件类型图标', () => {
  it('图片缩略图请求 512px 并返回实际尺寸', async () => {
    const image = write(path.join(dirA, 'photo.jpg'))
    await addDirectory(dirA)
    electronMocks.createThumbnail.mockResolvedValue(fakeImage(512, 320))

    const result = await previewFile(image)

    expect(electronMocks.createThumbnail).toHaveBeenCalledWith(image, {
      width: 512,
      height: 512
    })
    expect(result.kind).toBe('image')
    expect(result.width).toBe(512)
    expect(result.height).toBe(320)
    expect(result.dataUrl).toContain('data:image/png')
  })

  it('32×32 系统图标不返回可放大的 data URL', async () => {
    const song = write(path.join(dirA, 'song.mp3'))
    await addDirectory(dirA)
    electronMocks.getFileIcon.mockResolvedValue(fakeImage(32, 32))

    const result = await previewFile(song)

    expect(result.kind).toBe('icon')
    expect(result.lowRes).toBe(true)
    expect(result.dataUrl).toBeNull()
    expect(result.width).toBe(32)
  })

  it('高分辨率系统图标正常返回', async () => {
    const song = write(path.join(dirA, 'song2.mp3'))
    await addDirectory(dirA)
    electronMocks.getFileIcon.mockResolvedValue(fakeImage(256, 256))

    const result = await previewFile(song)

    expect(result.kind).toBe('icon')
    expect(result.lowRes).toBe(false)
    expect(result.dataUrl).toContain('data:image/png')
    expect(result.width).toBe(256)
  })

  it('相同文件重复预览命中缓存，不重复生成', async () => {
    const image = write(path.join(dirA, 'cached.jpg'))
    await addDirectory(dirA)
    electronMocks.createThumbnail.mockResolvedValue(fakeImage(512, 512))

    await previewFile(image)
    await previewFile(image)

    expect(electronMocks.createThumbnail).toHaveBeenCalledTimes(1)
  })
})

describe('文件扫描', () => {
  it('只扫描配置目录并缓存结果', async () => {
    fs.writeFileSync(path.join(dirA, 'a.txt'), 'x')
    fs.writeFileSync(path.join(dirA, 'b.png'), 'xx')
    await addDirectory(dirA)

    const first = await scanFiles()
    expect(first.lastScan?.files).toHaveLength(2)
    expect(first.lastScan?.files.every((file) => file.sourceDir === path.resolve(dirA))).toBe(
      true
    )

    initFilesService({ sourcesPath, cachePath })
    expect((await getFilesState()).lastScan?.files).toHaveLength(2)
  })

  it('并发扫描共享同一次执行', async () => {
    fs.writeFileSync(path.join(dirA, 'c.txt'), 'x')
    await addDirectory(dirA)

    const [left, right] = await Promise.all([scanFiles(), scanFiles()])
    expect(left.lastScan?.scannedAt).toBe(right.lastScan?.scannedAt)
  })

  it('最近数量配置可超过 8，扫描缓存按配置显示', async () => {
    for (let index = 0; index < 12; index += 1) {
      fs.writeFileSync(path.join(dirA, `limit-${index}.txt`), 'x')
    }
    await addDirectory(dirA)
    initFilesService({ sourcesPath, cachePath, getRecentLimit: () => 20 })
    const state = await scanFiles()
    expect(state.lastScan?.files).toHaveLength(12)
  })

  it('多目录合并后只保留全局最新的 8 个', async () => {
    const dirB = path.join(root, 'b')
    fs.mkdirSync(dirB)
    await addDirectory(dirA)
    await addDirectory(dirB)

    const base = Date.parse('2026-01-01T00:00:00Z')
    for (let index = 0; index < 10; index += 1) {
      const file = path.join(dirA, `a-${index}.txt`)
      fs.writeFileSync(file, 'x')
      const time = new Date(base + index * 60_000)
      fs.utimesSync(file, time, time)
    }
    for (let index = 0; index < 3; index += 1) {
      const file = path.join(dirB, `b-${index}.txt`)
      fs.writeFileSync(file, 'x')
      const time = new Date(base + (100 + index) * 60_000)
      fs.utimesSync(file, time, time)
    }

    const result = await scanFiles()
    const files = result.lastScan?.files ?? []

    expect(files).toHaveLength(8)
    expect(files.map((file) => file.name)).toEqual([
      'b-2.txt',
      'b-1.txt',
      'b-0.txt',
      'a-9.txt',
      'a-8.txt',
      'a-7.txt',
      'a-6.txt',
      'a-5.txt'
    ])
    // 不是每个目录各取 8 个：B 目录只有 3 个文件全部入选。
    expect(files.filter((file) => file.sourceDir === path.resolve(dirB))).toHaveLength(3)
  })

  it('修改时间相同时按路径稳定排序', async () => {
    const first = path.join(dirA, 'a.txt')
    const second = path.join(dirA, 'z.txt')
    fs.writeFileSync(first, 'x')
    fs.writeFileSync(second, 'x')
    const time = new Date('2026-02-01T00:00:00Z')
    fs.utimesSync(first, time, time)
    fs.utimesSync(second, time, time)
    await addDirectory(dirA)

    const result = await scanFiles()
    expect(result.lastScan?.files.map((file) => file.name)).toEqual(['a.txt', 'z.txt'])
  })

  it('修改文件时间后重新扫描结果变化', async () => {
    const older = path.join(dirA, 'older.txt')
    const newer = path.join(dirA, 'newer.txt')
    fs.writeFileSync(older, 'x')
    fs.writeFileSync(newer, 'x')
    const base = new Date('2026-03-01T00:00:00Z')
    fs.utimesSync(older, base, base)
    fs.utimesSync(newer, new Date(base.getTime() + 60_000), new Date(base.getTime() + 60_000))
    await addDirectory(dirA)

    const first = await scanFiles()
    expect(first.lastScan?.files[0].name).toBe('newer.txt')

    const bumped = new Date(base.getTime() + 10 * 60_000)
    fs.utimesSync(older, bumped, bumped)
    const second = await scanFiles()
    expect(second.lastScan?.files[0].name).toBe('older.txt')
  })

  it('没有可读取目录时失败且保留旧结果', async () => {
    fs.writeFileSync(path.join(dirA, 'd.txt'), 'x')
    await addDirectory(dirA)
    await scanFiles()
    const before = (await getFilesState()).lastScan?.scannedAt

    fs.writeFileSync(
      sourcesPath,
      JSON.stringify({ schemaVersion: 1, directories: [path.join(root, 'missing')] })
    )
    initFilesService({ sourcesPath, cachePath })

    await expect(scanFiles()).rejects.toThrow()
    expect((await getFilesState()).lastScan?.scannedAt).toBe(before)
  })
})
