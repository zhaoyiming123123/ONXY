export interface Size {
  width: number
  height: number
}

export interface Offset {
  x: number
  y: number
}

/**
 * 图片在固定裁切框内按 cover 方式铺满后的显示尺寸（含用户缩放）。
 * ratio = 图片宽 / 图片高。
 */
export function coverSize(frame: Size, ratio: number, zoom: number): Size {
  if (frame.width <= 0 || frame.height <= 0 || ratio <= 0) {
    return { width: 0, height: 0 }
  }

  let width = frame.width
  let height = frame.width / ratio
  if (height < frame.height) {
    height = frame.height
    width = frame.height * ratio
  }

  return { width: width * zoom, height: height * zoom }
}

/** 保证图片始终覆盖裁切框，不露出黑边。 */
export function clampOffset(offset: Offset, frame: Size, image: Size): Offset {
  const minX = Math.min(0, frame.width - image.width)
  const minY = Math.min(0, frame.height - image.height)
  return {
    x: Math.min(0, Math.max(minX, offset.x)),
    y: Math.min(0, Math.max(minY, offset.y))
  }
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/** 把裁切框位置换算成原图的归一化区域（0–1）。 */
export function normalizeCrop(
  offset: Offset,
  frame: Size,
  image: Size
): { x: number; y: number; width: number; height: number } {
  if (image.width <= 0 || image.height <= 0) {
    return { x: 0, y: 0, width: 1, height: 1 }
  }

  return {
    x: clamp01(-offset.x / image.width),
    y: clamp01(-offset.y / image.height),
    width: clamp01(frame.width / image.width),
    height: clamp01(frame.height / image.height)
  }
}

/** 以裁切框中心为锚点缩放，返回新的偏移。 */
export function zoomAroundCenter(
  offset: Offset,
  frame: Size,
  oldImage: Size,
  newImage: Size
): Offset {
  if (oldImage.width <= 0 || oldImage.height <= 0) {
    return clampOffset(offset, frame, newImage)
  }

  const centerX = frame.width / 2
  const centerY = frame.height / 2
  const relX = (centerX - offset.x) / oldImage.width
  const relY = (centerY - offset.y) / oldImage.height

  return clampOffset(
    {
      x: centerX - relX * newImage.width,
      y: centerY - relY * newImage.height
    },
    frame,
    newImage
  )
}
