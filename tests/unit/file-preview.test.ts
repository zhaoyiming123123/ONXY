import { describe, expect, it } from 'vitest'
import { iconCssSize, shouldUseSystemIcon } from '../../src/shared/filePreview'

describe('文件图标尺寸策略', () => {
  it('32×32 系统图标不作为可放大图标使用', () => {
    expect(shouldUseSystemIcon(32, 32)).toBe(false)
    expect(shouldUseSystemIcon(48, 48)).toBe(false)
    expect(shouldUseSystemIcon(64, 64)).toBe(true)
    expect(shouldUseSystemIcon(256, 224)).toBe(true)
  })

  it('高 DPI 下按源像素计算 CSS 尺寸，不放大低分辨率图标', () => {
    expect(iconCssSize(256, 224, 1)).toBe(80)
    expect(iconCssSize(256, 224, 2)).toBe(80)
    expect(iconCssSize(256, 224, 3)).toBe(74)
    expect(iconCssSize(48, 48, 2)).toBe(24)
    expect(iconCssSize(48, 48, 3)).toBe(16)
  })

  it('未知尺寸退回稳定的矢量图标尺寸', () => {
    expect(iconCssSize(0, 0, 2)).toBe(28)
    expect(iconCssSize(Number.NaN, 100, 2)).toBe(28)
  })
})
