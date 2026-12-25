import { describe, expect, it } from 'vitest'
import type { LaunchEntry, LaunchEntryInput, LaunchPreferences } from '../../src/shared/types/entries'
import {
  assertEntryConsistent,
  sanitizeChainRequest,
  sanitizeEntryInput,
  sanitizePreferencesPatch
} from '../../src/main/modules/entries/validate'
import { resolveLaunchChain } from '../../src/main/modules/entries/chain'
import { SEED_ENTRIES } from '../../src/main/modules/entries/seed'

function input(overrides: Partial<LaunchEntryInput> = {}): LaunchEntryInput {
  return {
    name: '示例',
    scope: 'tool',
    kind: 'exe',
    target: 'C:/Tools/app.exe',
    args: [],
    cwd: null,
    category: 'other',
    platform: null,
    requiresAccelerator: false,
    enabled: true,
    note: '',
    description: '',
    ...overrides
  }
}

function entry(overrides: Partial<LaunchEntry> = {}): LaunchEntry {
  return {
    id: 'e1',
    ...input(),
    source: 'seed',
    createdAt: '2026-11-08T00:00:00.000Z',
    updatedAt: '2026-11-08T00:00:00.000Z',
    lastUsedAt: null,
    background: null,
    ...overrides
  }
}

const preferences: LaunchPreferences = {
  defaultAcceleratorId: 'acc',
  chainDelayMs: 3000
}

describe('条目校验', () => {
  it('拒绝相对路径的 exe', () => {
    expect(() => assertEntryConsistent(input({ target: 'app.exe' }))).toThrow()
  })

  it('拒绝脚本类型伪装成 exe', () => {
    expect(() => assertEntryConsistent(input({ target: 'C:/Tools/run.bat' }))).toThrow()
  })

  it('拒绝快捷方式携带参数', () => {
    expect(() =>
      assertEntryConsistent(
        input({ kind: 'shortcut', target: 'C:/Tools/app.lnk', args: ['--flag'] })
      )
    ).toThrow()
  })

  it('拒绝 javascript 协议', () => {
    expect(() =>
      assertEntryConsistent(input({ kind: 'protocol', target: 'javascript:alert(1)' }))
    ).toThrow()
  })

  const platformInput = (target: string): LaunchEntryInput =>
    input({
      scope: 'game',
      category: 'platform',
      platform: 'steam',
      kind: 'protocol',
      target,
      requiresAccelerator: true
    })

  it('拒绝 steam://rungameid', () => {
    expect(() => assertEntryConsistent(platformInput('steam://rungameid/730'))).toThrow()
  })

  it('允许 steam://open/main', () => {
    expect(() => assertEntryConsistent(platformInput('steam://open/main'))).not.toThrow()
  })

  it('参数超过 32 项时拒绝', () => {
    const args = Array.from({ length: 33 }, (_, index) => String(index))
    expect(() =>
      sanitizeEntryInput({ ...input(), args }, false)
    ).toThrow()
  })

  it('工作目录必须是绝对路径', () => {
    expect(() => sanitizeEntryInput({ ...input(), cwd: 'relative/dir' }, false)).toThrow()
  })

  it('链延迟被夹紧到 0–15000', () => {
    expect(sanitizeChainRequest({ gameEntryId: 'g1', delayMs: -5 }).delayMs).toBe(0)
    expect(sanitizeChainRequest({ gameEntryId: 'g1', delayMs: 99999 }).delayMs).toBe(15000)
  })

  it('偏好补丁校验默认加速器 ID', () => {
    expect(sanitizePreferencesPatch({ defaultAcceleratorId: null })).toEqual({
      defaultAcceleratorId: null
    })
    expect(() => sanitizePreferencesPatch({ defaultAcceleratorId: '../../etc' })).toThrow()
  })
})

describe('种子数据', () => {
  it('开源版不预置本机条目', () => {
    expect(SEED_ENTRIES).toEqual([])
  })
})

describe('启动链', () => {
  const accelerator = entry({
    id: 'acc',
    name: '加速器',
    category: 'accelerator',
    target: 'C:/Tools/acc.exe'
  })
  const steamPlatform = entry({
    id: 'platform-steam',
    name: 'Steam',
    scope: 'game',
    category: 'platform',
    platform: 'steam',
    requiresAccelerator: true,
    target: 'C:/Games/steam.exe'
  })
  const standalone = entry({
    id: 'game-1',
    name: '独立游戏',
    scope: 'game',
    category: 'game',
    platform: 'standalone',
    target: 'C:/Games/game.exe'
  })
  const entries = [accelerator, steamPlatform, standalone]

  it('Steam 平台：加速器 → 平台', () => {
    const result = resolveLaunchChain(entries, preferences, {
      gameEntryId: 'platform-steam'
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.steps.map((step) => step.role)).toEqual(['accelerator', 'platform'])
      expect(result.steps[0].delayAfterMs).toBe(3000)
      expect(result.steps[1].delayAfterMs).toBe(0)
    }
  })

  it('独立游戏不需要加速器时只有一步', () => {
    const result = resolveLaunchChain(entries, preferences, { gameEntryId: 'game-1' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.steps).toHaveLength(1)
      expect(result.steps[0].role).toBe('game')
    }
  })

  it('缺少默认加速器时返回明确错误', () => {
    const result = resolveLaunchChain(
      entries,
      { defaultAcceleratorId: null, chainDelayMs: 3000 },
      { gameEntryId: 'platform-steam' }
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.code).toBe('requires-accelerator')
  })

  it('平台条目缺失时返回 platform-missing', () => {
    const steamGame = entry({
      id: 'game-steam',
      scope: 'game',
      category: 'game',
      platform: 'steam',
      requiresAccelerator: true
    })
    const result = resolveLaunchChain([accelerator, steamGame], preferences, {
      gameEntryId: 'game-steam'
    })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.code).toBe('platform-missing')
  })

  it('请求里显式加速器优先于默认值', () => {
    const other = entry({
      id: 'acc2',
      name: '另一个加速器',
      category: 'accelerator',
      target: 'C:/Tools/acc2.exe'
    })
    const result = resolveLaunchChain([...entries, other], preferences, {
      gameEntryId: 'platform-steam',
      acceleratorId: 'acc2'
    })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.steps[0].entry.id).toBe('acc2')
  })
})
