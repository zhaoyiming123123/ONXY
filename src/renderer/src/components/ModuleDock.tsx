/*! Lucian UX/UI Prompt #208 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#208 */
import { useEffect, useRef, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import styles from './moduleDock.module.css'

export interface DockModule {
  id: string
  label: string
  icon: LucideIcon
}

interface ModuleDockProps {
  modules: DockModule[]
  active: string
  onSelect: (id: string) => void
  onPrefetch: (id: string) => void
}

const BASE = 36
const MAX = 56
const SPREAD = 68
const GAP = 4

/**
 * Cursor-magnified module dock adapted from Lucian #208.
 * Geometry is cached and the tooltip is updated directly through DOM refs,
 * so animation frames never trigger React re-renders or layout reads.
 */
export function ModuleDock({ modules, active, onSelect, onPrefetch }: ModuleDockProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const barRef = useRef<HTMLDivElement | null>(null)
  const tipRef = useRef<HTMLSpanElement | null>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const sizesRef = useRef<number[]>(modules.map(() => BASE))
  const mouseXRef = useRef<number | null>(null)
  const focusRef = useRef(-1)
  const rafRef = useRef(0)
  const tipIdRef = useRef('')
  const runRef = useRef<() => void>(() => undefined)
  const geometryRef = useRef({ rootLeft: 0, rootTop: 0, rootWidth: 0, rootHeight: 0, barBottom: 0 })
  const [hoppingId, setHoppingId] = useState<string | null>(null)

  useEffect(() => {
    const root = rootRef.current
    const bar = barRef.current
    if (!root || !bar) return
    if (sizesRef.current.length !== modules.length) {
      sizesRef.current = modules.map(() => BASE)
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const count = modules.length

    function measure(): void {
      if (!root || !bar) return
      const rootRect = root.getBoundingClientRect()
      const barRect = bar.getBoundingClientRect()
      geometryRef.current = {
        rootLeft: rootRect.left,
        rootTop: rootRect.top,
        rootWidth: rootRect.width,
        rootHeight: rootRect.height,
        barBottom: barRect.bottom - rootRect.top
      }
    }

    function updateTip(id: string, left: number, bottom: number, show: boolean): void {
      const tip = tipRef.current
      if (!tip) return
      if (!show) {
        tip.classList.remove(styles.tipOn)
        tipIdRef.current = ''
        return
      }
      if (tipIdRef.current !== id) {
        tip.textContent = modules.find((item) => item.id === id)?.label ?? ''
        tipIdRef.current = id
      }
      tip.style.left = `${left.toFixed(1)}px`
      tip.style.bottom = `${bottom.toFixed(1)}px`
      tip.classList.add(styles.tipOn)
    }

    function frame(): void {
      rafRef.current = 0
      if (!root || !root.isConnected) return
      let busy = false
      let best = -1
      let bestSize = 0
      let bestLift = 0
      let totalWidth = GAP * Math.max(0, count - 1)

      for (let index = 0; index < count; index += 1) {
        totalWidth += sizesRef.current[index] ?? BASE
      }
      let offset = 0

      for (let index = 0; index < count; index += 1) {
        const item = itemRefs.current[index]
        if (!item) continue
        const center = offset + (sizesRef.current[index] ?? BASE) / 2 - totalWidth / 2
        let target = BASE
        if (mouseXRef.current !== null) {
          const distance = (mouseXRef.current - center) / SPREAD
          target = BASE + (MAX - BASE) * Math.exp(-distance * distance * 1.6)
        } else if (focusRef.current === index) {
          target = MAX * 0.8
        }
        let size = sizesRef.current[index] ?? BASE
        size += (target - size) * (reduce ? 1 : 0.28)
        if (Math.abs(target - size) > 0.1) busy = true
        else size = target
        sizesRef.current[index] = size
        const lift = (size - BASE) * 0.25
        item.style.setProperty('--s', `${size.toFixed(2)}px`)
        item.style.setProperty('--lift', `${lift.toFixed(2)}px`)
        if (size > bestSize) {
          bestSize = size
          best = index
          bestLift = lift
        }
        offset += size + GAP
      }

      if ((mouseXRef.current !== null || focusRef.current >= 0) && bestSize > BASE + 8 && best >= 0) {
        let before = 0
        for (let index = 0; index < best; index += 1) {
          before += (sizesRef.current[index] ?? BASE) + GAP
        }
        const left = geometryRef.current.rootWidth / 2 + (before + bestSize / 2 - totalWidth / 2)
        const bottom =
          geometryRef.current.rootHeight -
          (geometryRef.current.barBottom - bestSize - bestLift) +
          10
        updateTip(modules[best].id, left, bottom, true)
      } else {
        updateTip('', 0, 0, false)
      }
      if (busy) rafRef.current = requestAnimationFrame(frame)
    }

    function run(): void {
      if (!rafRef.current) rafRef.current = requestAnimationFrame(frame)
    }

    function onPointerMove(event: PointerEvent): void {
      const geo = geometryRef.current
      const distanceY = event.clientY - (geo.rootTop + geo.barBottom)
      mouseXRef.current =
        distanceY > -150 && distanceY < 20
          ? event.clientX - geo.rootLeft - geo.rootWidth / 2
          : null
      run()
    }

    function onPointerLeave(): void {
      mouseXRef.current = null
      run()
    }

    function onFocusIn(): void {
      measure()
    }

    runRef.current = run
    measure()
    const observer = new ResizeObserver(() => measure())
    observer.observe(root)
    root.addEventListener('pointermove', onPointerMove)
    root.addEventListener('pointerleave', onPointerLeave)
    root.addEventListener('focusin', onFocusIn)
    window.addEventListener('resize', measure)

    return () => {
      observer.disconnect()
      root.removeEventListener('pointermove', onPointerMove)
      root.removeEventListener('pointerleave', onPointerLeave)
      root.removeEventListener('focusin', onFocusIn)
      window.removeEventListener('resize', measure)
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
      runRef.current = () => undefined
    }
  }, [modules])

  useEffect(() => {
    if (!hoppingId) return
    const timer = window.setTimeout(() => setHoppingId(null), 1900)
    return () => window.clearTimeout(timer)
  }, [hoppingId])

  function handleClick(id: string): void {
    setHoppingId(id)
    onSelect(id)
  }

  return (
    <nav className={styles.dock} aria-label="模块导航" ref={rootRef}>
      <div className={styles.bar} ref={barRef} role="toolbar" aria-label="模块快捷入口">
        {modules.map((module, index) => {
          const Icon = module.icon
          const isActive = module.id === active
          return (
            <button
              key={module.id}
              ref={(element) => {
                itemRefs.current[index] = element
              }}
              type="button"
              className={[
                styles.item,
                isActive ? styles.active : '',
                hoppingId === module.id ? styles.hop : ''
              ]
                .filter(Boolean)
                .join(' ')}
              aria-label={module.label}
              aria-current={isActive ? 'page' : undefined}
              data-running={isActive ? 'true' : undefined}
              onPointerEnter={() => onPrefetch(module.id)}
              onFocus={() => {
                focusRef.current = index
                mouseXRef.current = null
                onPrefetch(module.id)
                runRef.current()
              }}
              onBlur={() => {
                focusRef.current = -1
                runRef.current()
              }}
              onClick={() => handleClick(module.id)}
            >
              <span className={styles.icon}>
                <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
              </span>
            </button>
          )
        })}
      </div>
      <span className={styles.tip} ref={tipRef} aria-hidden="true" />
    </nav>
  )
}
