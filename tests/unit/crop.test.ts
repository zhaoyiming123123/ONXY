import { describe, expect, it } from 'vitest'
import {
  clampOffset,
  coverSize,
  normalizeCrop,
  zoomAroundCenter
} from '../../src/renderer/src/lib/crop'

const frame = { width: 288, height: 384 }

describe('固定比例裁切计算', () => {
  it('宽图按高度铺满并横向溢出', () => {
    const size = coverSize(frame, 2, 1)
    expect(size.width).toBe(768)
    expect(size.height).toBe(384)
  })

  it('高图按宽度铺满并纵向溢出', () => {
    const size = coverSize(frame, 0.5, 1)
    expect(size.width).toBe(288)
    expect(size.height).toBe(576)
  })

  it('偏移被限制在覆盖范围内', () => {
    const image = { width: 576, height: 384 }
    expect(clampOffset({ x: 100, y: 0 }, frame, image)).toEqual({ x: 0, y: 0 })
    expect(clampOffset({ x: -1000, y: 0 }, frame, image)).toEqual({ x: -288, y: 0 })
  })

  it('归一化区域始终在 0–1 内且比例为 3:4', () => {
    const image = { width: 576, height: 384 }
    const offset = clampOffset({ x: -144, y: 0 }, frame, image)
    const rect = normalizeCrop(offset, frame, image)
    expect(rect.x).toBeCloseTo(0.25)
    expect(rect.width).toBeCloseTo(0.5)
    expect(rect.height).toBeCloseTo(1)
    expect(rect.x).toBeGreaterThanOrEqual(0)
    expect(rect.x + rect.width).toBeLessThanOrEqual(1)
  })

  it('中心缩放保持焦点不跳变', () => {
    const oldImage = { width: 576, height: 384 }
    const newImage = { width: 864, height: 576 }
    const offset = { x: -144, y: 0 }
    const next = zoomAroundCenter(offset, frame, oldImage, newImage)
    const rect = normalizeCrop(next, frame, newImage)
    expect(rect.x).toBeCloseTo(1 / 3)
    expect(rect.x + rect.width / 2).toBeCloseTo(0.5)
  })
})
