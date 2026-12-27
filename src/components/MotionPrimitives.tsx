import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { hapticSelection } from '../services/telegram'

/**
 * P26 (transitions.dev) — Rolling 3D digit drum counter (0-9 per digit)
 */
export function RollingNumber({
  value,
  className = '',
}: {
  value: string | number
  className?: string
}) {
  const str = String(value)
  return (
    <span className={`tabular ${className}`} style={{ display: 'inline-flex', alignItems: 'baseline' }} aria-label={str}>
      {str.split('').map((ch, idx) => {
        if (ch >= '0' && ch <= '9') {
          const digit = Number(ch)
          return (
            <span key={idx} className="td-drum-viewport" aria-hidden="true">
              <span
                className="td-drum-strip"
                style={{
                  transform: `translateY(-${digit * 10}%)`,
                  transitionDelay: `${Math.min(idx * 32, 160)}ms`,
                }}
              >
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => (
                  <span key={n} className="td-drum-digit">
                    {n}
                  </span>
                ))}
              </span>
            </span>
          )
        }
        return (
          <span key={idx} aria-hidden="true">
            {ch}
          </span>
        )
      })}
    </span>
  )
}

/**
 * P10 (transitions.dev) — Animated SVG stroke-draw checkmark
 */
export function AnimatedCheckmarkCircle({ color = '#E31E24' }: { color?: string }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill={color} />
      <path
        d="M7.2 12.4l3.1 3.2 6.6-6.9"
        stroke="#ffffff"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="td-check-path"
      />
    </svg>
  )
}

/**
 * P27 (transitions.dev) — Double-bounce spring toggle switch (Perm Red tint)
 */
export function BounceToggle({
  checked,
  disabled = false,
  onChange,
  label,
}: {
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <div className="ios-toggle-row">
      <span style={{ opacity: disabled ? 0.55 : 1 }}>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className="td-toggle-track"
        data-checked={checked}
        data-disabled={disabled}
        onClick={() => {
          if (disabled) return
          hapticSelection()
          onChange(!checked)
        }}
      >
        <span className="td-toggle-thumb" data-checked={checked} />
      </button>
    </div>
  )
}

/**
 * 1:1 port of EdemPerm's LiquidGlassPillBar (GlassSegmentedControl.swift)
 * + transitions.dev P16 sliding pill physics.
 * Supports BOTH click/tap AND interactive pointer-drag with magnified clear glass lens!
 */
export function LiquidGlassPillBar<T>({
  items,
  selection,
  onChange,
  onSelect,
  height = 50,
  renderItem,
}: {
  items: T[]
  selection: T
  onChange: (item: T) => void
  onSelect?: (item: T) => void
  height?: number
  renderItem: (item: T, isSelected: boolean) => ReactNode
}) {
  const barRef = useRef<HTMLDivElement | null>(null)
  const [barWidth, setBarWidth] = useState(0)
  const [lensActive, setLensActive] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [dragCenterX, setDragCenterX] = useState<number | null>(null)

  const pointerStartRef = useRef<{ x: number; y: number } | null>(null)
  const lastDragIdxRef = useRef<number | null>(null)
  const settleTimerRef = useRef<number | null>(null)

  const inset = 5
  const count = Math.max(items.length, 1)
  const selectedIndex = Math.max(0, items.indexOf(selection))

  useEffect(() => {
    const el = barRef.current
    if (!el) return
    const update = () => setBarWidth(el.clientWidth)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [items.length])

  useEffect(() => {
    return () => {
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current)
    }
  }, [])

  const innerWidth = Math.max(barWidth - inset * 2, 1)
  const segmentWidth = innerWidth / count
  const pillHeight = Math.max(height - inset * 2, 10)

  const clampedCenterX = useCallback(
    (x: number) => {
      const minX = inset + segmentWidth * 0.5
      const maxX = Math.max(minX, barWidth - inset - segmentWidth * 0.5)
      return Math.min(Math.max(x, minX), maxX)
    },
    [barWidth, segmentWidth]
  )

  const indexForX = useCallback(
    (x: number) => {
      const raw = Math.floor((x - inset) / Math.max(segmentWidth, 1))
      return Math.min(Math.max(raw, 0), count - 1)
    },
    [count, segmentWidth]
  )

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = barRef.current?.getBoundingClientRect()
    if (!rect) return
    e.currentTarget.setPointerCapture(e.pointerId)
    if (settleTimerRef.current) {
      window.clearTimeout(settleTimerRef.current)
      settleTimerRef.current = null
    }
    pointerStartRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    setLensActive(true)
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current) return
    const rect = barRef.current?.getBoundingClientRect()
    if (!rect) return
    const localX = e.clientX - rect.left
    const localY = e.clientY - rect.top
    const dist = Math.hypot(
      localX - pointerStartRef.current.x,
      localY - pointerStartRef.current.y
    )
    if (dist > 6 || dragging) {
      setDragging(true)
      const cx = clampedCenterX(localX)
      setDragCenterX(cx)
      const idx = indexForX(cx)
      if (idx !== lastDragIdxRef.current) {
        lastDragIdxRef.current = idx
        hapticSelection()
      }
    }
  }

  const finishGesture = (clientX: number) => {
    const rect = barRef.current?.getBoundingClientRect()
    const start = pointerStartRef.current
    pointerStartRef.current = null
    if (!rect || !start) return

    const wasDragging = dragging
    const targetIdx =
      wasDragging && dragCenterX !== null
        ? indexForX(dragCenterX)
        : indexForX(clientX - rect.left)

    const alreadyTicked = wasDragging && lastDragIdxRef.current === targetIdx
    setDragging(false)
    lastDragIdxRef.current = null
    setDragCenterX(null)

    const targetItem = items[targetIdx]
    const changed = targetItem !== selection
    if (changed && !alreadyTicked) {
      hapticSelection()
    }
    if (changed) {
      onChange(targetItem)
      onSelect?.(targetItem)
    }

    settleTimerRef.current = window.setTimeout(() => {
      setLensActive(false)
    }, 200)
  }

  const defaultLeft = inset + segmentWidth * selectedIndex
  const lensLeft =
    dragCenterX !== null ? dragCenterX - segmentWidth * 0.5 : defaultLeft

  return (
    <div
      ref={barRef}
      className="lg-pill-bar lg-smoked-capsule"
      style={{ height }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={e => finishGesture(e.clientX)}
      onPointerCancel={e => finishGesture(e.clientX)}
    >
      {barWidth > 0 && (
        <div
          className={`lg-pill-lens${lensActive ? ' active-lens' : ''}${
            dragging ? ' dragging' : ''
          }`}
          style={{
            left: lensLeft,
            width: segmentWidth,
            height: pillHeight,
          }}
        />
      )}
      <div className="lg-pill-items">
        {items.map((item, idx) => (
          <div key={idx} className="lg-pill-item">
            {renderItem(item, idx === selectedIndex)}
          </div>
        ))}
      </div>
    </div>
  )
}

export function GlassSegmentedControl<T extends string>({
  options,
  selection,
  onChange,
  title,
}: {
  options: T[]
  selection: T
  onChange: (next: T) => void
  title: (opt: T) => string
}) {
  return (
    <LiquidGlassPillBar
      items={options}
      selection={selection}
      onChange={onChange}
      height={40}
      renderItem={(opt, isSelected) => (
        <span
          style={{
            fontSize: 13.5,
            fontWeight: isSelected ? 600 : 500,
            color: isSelected ? '#ffffff' : 'rgba(255,255,255,0.78)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            padding: '0 4px',
          }}
        >
          {title(opt)}
        </span>
      )}
    />
  )
}

/** 1:1 port of AppGlassBackground (drifting Perm red & blue ambient glows) */
export function AppGlassBackground() {
  return (
    <div className="app-glass-bg" aria-hidden="true">
      <div className="ambient-orb ambient-orb-red" />
      <div className="ambient-orb ambient-orb-blue" />
    </div>
  )
}
