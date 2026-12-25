/** 系统文件类型图标低于该边长时视为低分辨率，不再放大展示。 */
export const MIN_ICON_EDGE = 64

/**
 * 系统图标是否足够清晰，可以直接作为磁贴图标显示。
 * Windows `app.getFileIcon` 通常只返回 32×32，不满足条件。
 */
export function shouldUseSystemIcon(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return false
  return Math.min(width, height) >= MIN_ICON_EDGE
}

/**
 * 按设备像素比计算文件类型图标的 CSS 展示尺寸：
 * 1 个 CSS 像素至少对应 1 个源像素，避免把低分辨率图标放大；
 * 同时限制最大边长，避免图标占满整个磁贴。
 */
export function iconCssSize(width: number, height: number, devicePixelRatio: number): number {
  const edge = Math.min(width, height)
  if (!Number.isFinite(edge) || edge <= 0) return 28
  const ratio =
    Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  return Math.max(16, Math.min(80, Math.floor(edge / ratio)))
}
