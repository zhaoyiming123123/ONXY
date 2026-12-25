import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'
import type { CropRect } from '@shared/types/entries'
import { Button, InlineError } from '../components/ui'
import {
  clampOffset,
  coverSize,
  normalizeCrop,
  zoomAroundCenter,
  type Offset
} from '../lib/crop'

interface CropDialogProps {
  entryName: string
  imageWidth: number
  imageHeight: number
  previewDataUrl: string
  busy: boolean
  error: string | null
  onCancel: () => void
  onApply: (rect: CropRect) => void
}

const MIN_ZOOM = 1
const MAX_ZOOM = 4

export function CropDialog({
  entryName,
  imageWidth,
  imageHeight,
  previewDataUrl,
  busy,
  error,
  onCancel,
  onApply
}: CropDialogProps) {
  const frameRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)
  const centeredRef = useRef(false)

  const [frame, setFrame] = useState({ width: 0, height: 0 })
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 })

  const ratio = imageWidth > 0 && imageHeight > 0 ? imageWidth / imageHeight : 1

  useLayoutEffect(() => {
    const element = frameRef.current
    if (!element) return

    const measure = (): void => {
      const rect = element.getBoundingClientRect()
      setFrame({ width: rect.width, height: rect.height })
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const imageSize = useMemo(
    () => coverSize(frame, ratio, zoom),
    [frame, ratio, zoom]
  )

  useEffect(() => {
    if (centeredRef.current) return
    if (frame.width <= 0 || imageSize.width <= 0) return
    centeredRef.current = true
    setOffset(
      clampOffset(
        {
          x: (frame.width - imageSize.width) / 2,
          y: (frame.height - imageSize.height) / 2
        },
        frame,
        imageSize
      )
    )
  }, [frame, imageSize])

  function changeZoom(nextValue: number): void {
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextValue))
    const nextSize = coverSize(frame, ratio, next)
    setOffset((current) => zoomAroundCenter(current, frame, imageSize, nextSize))
    setZoom(next)
  }

  function reset(): void {
    const baseSize = coverSize(frame, ratio, 1)
    setZoom(1)
    setOffset(
      clampOffset(
        {
          x: (frame.width - baseSize.width) / 2,
          y: (frame.height - baseSize.height) / 2
        },
        frame,
        baseSize
      )
    )
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current
    if (!drag) return
    setOffset(
      clampOffset(
        {
          x: drag.originX + (event.clientX - drag.startX),
          y: drag.originY + (event.clientY - drag.startY)
        },
        frame,
        imageSize
      )
    )
  }

  function onPointerUp(): void {
    dragRef.current = null
  }

  function apply(): void {
    if (frame.width <= 0 || imageSize.width <= 0) return
    onApply(normalizeCrop(offset, frame, imageSize))
  }

  return (
    <div className="modalOverlay" role="dialog" aria-modal="true" aria-label="设置卡片背景">
      <div className="modalPanel">
        <div className="modalTitle">设置背景：{entryName}</div>
        <p className="hintText">
          裁切框固定 3:4（与卡片比例一致）。拖动图片调整位置，滑杆缩放；不会出现比例失调。
        </p>

        {error ? <InlineError>{error}</InlineError> : null}

        <div
          ref={frameRef}
          className="cropFrame"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <img
            className="cropFrameImage"
            src={previewDataUrl}
            alt="待裁切的图片"
            draggable={false}
            style={{
              width: imageSize.width,
              height: imageSize.height,
              left: offset.x,
              top: offset.y
            }}
          />
          <div className="cropFrameGrid" aria-hidden="true" />
        </div>

        <div className="cropControls">
          <span className="hintText">缩放</span>
          <input
            className="cropSlider"
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.05}
            value={zoom}
            onChange={(event) => changeZoom(Number(event.target.value))}
            aria-label="缩放图片"
          />
          <Button size="sm" variant="ghost" onClick={reset}>
            重置
          </Button>
        </div>

        <div className="modalActions">
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            取消
          </Button>
          <Button disabled={busy} onClick={apply}>
            {busy ? '保存中…' : '应用背景'}
          </Button>
        </div>
      </div>
    </div>
  )
}
