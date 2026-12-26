import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { reducedMotion } from '../lib/motion'
import { Scene, type Belt, type V3 } from './scene'

// What every drawing in the Handbook shares: it draws itself in ink, fills in as metal, can be
// turned by hand, sleeps when nothing moves or it's off the screen, and follows the theme.

export interface Model {
  /** What must fit, mm: the height above the floor, and the width. */
  high: number
  wide: number
  middle?: number
  /** For something deep: how far to look down, so its front isn't cut off, mm. */
  down?: number
  /** Where its shadow has faded out, mm from the middle. */
  reach?: number
  yaw: number
  pitch: number
  /** Seconds into the intro when the parts may start moving are up to the model. */
  step: (dt: number, t: number, still: boolean) => { belts: Belt[]; busy: boolean }
  /** Words and lines that follow the parts. `on` goes from 0 to 1 as they arrive. */
  after?: (scene: Scene, on: number, perPx: number) => void
  /** On a card: somebody's pointer is on it. */
  play?: (on: boolean) => void
}

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const ease = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3
/** When the metal has filled in and the first move may start. */
export const READY = 2.7

/** A spring that never overshoots by itself. */
export function spring(s: { x: number; v: number }, want: number, stiff: number, dt: number) {
  for (let k = 0; k < 4; k++) {
    const h = dt / 4
    s.v += (stiff * (want - s.x) - 2 * Math.sqrt(stiff) * s.v) * h
    s.x += s.v * h
  }
  if (Math.abs(want - s.x) < 1e-3 && Math.abs(s.v) < 1e-2) {
    s.x = want
    s.v = 0
  }
}

export interface Handle {
  wake: () => void
  perPx: number
  model: Model | null
}

export function useDrawing(canvas: RefObject<HTMLCanvasElement | null>, make: (scene: Scene) => Model, { ready = false, turns = true }: { ready?: boolean; turns?: boolean } = {}) {
  const [failed, setFailed] = useState(false)
  const handle = useRef<Handle>({ wake: () => {}, perPx: 3, model: null })
  const s = useRef({ yaw: 0, v: 0, held: false })
  const first = useRef({ make, ready })

  useEffect(() => {
    const c = canvas.current!
    const scene = Scene.on(c)
    if (!scene) return setFailed(true)
    const m = first.current.make(scene)
    const st = s.current
    const still = reducedMotion()
    let raf = 0
    let last = 0
    let t = first.current.ready || still ? 99 : 0
    let onScreen = false
    const h = handle.current
    h.model = m

    const color = () => {
      // A canvas pixel turns any CSS colour into numbers
      const p = document.createElement('canvas').getContext('2d')!
      p.fillStyle = getComputedStyle(c).getPropertyValue('--paper').trim() || '#fff'
      p.fillRect(0, 0, 1, 1)
      const [r, g, b] = p.getImageData(0, 0, 1, 1).data
      return { paper: [r / 255, g / 255, b / 255] as V3, dark: r + g + b < 380 }
    }
    let look = color()

    const frame = (now: number) => {
      raf = 0
      // Folded away or not laid out yet: nothing to draw on, and it wakes when it's seen again
      if (!c.clientWidth || !c.clientHeight) return
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      t += dt
      const { belts, busy } = m.step(dt, t, still)
      if (!st.held) {
        st.yaw += st.v
        st.v *= 0.93
        const over = Math.abs(st.yaw) - 0.9
        if (over > 0) st.yaw -= Math.sign(st.yaw) * over * 0.2
      }
      const turn = still ? 0 : 0.5 * (1 - ease((t - 0.1) / 3.4))
      const ratio = c.clientWidth / (c.clientHeight || 1)
      const tall = Math.max(m.high * 1.2, m.wide / ratio)
      h.perPx = tall / (c.clientHeight || 1)
      scene.draw({
        drawn: clamp(t / 1.9, 0, 1),
        filled: t > 3.3 ? 4000 : m.high * 1.02 * clamp((t - 1.55) / 1.7, 0, 1) ** 1.25 - 20,
        yaw: m.yaw + st.yaw - turn,
        pitch: m.pitch,
        // A card has its name right under the drawing, so there it stands a little higher
        look: [m.middle ?? 0, m.high / 2 + Math.max(0, tall / 2 - m.high * 0.6) * 0.3 - (turns ? 0 : tall * 0.06) - (m.down ?? 0), 0],
        tall,
        reach: m.reach,
        belts,
        ...look,
      })
      m.after?.(scene, still ? 1 : ease((t - 3) / 0.7), h.perPx)
      if (onScreen && (t < 4 || busy || st.held || Math.abs(st.v) > 0.0004 || Math.abs(st.yaw) > 0.901)) raf = requestAnimationFrame(frame)
    }
    h.wake = () => {
      if (raf || !onScreen) return
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
    const fit = () => {
      const d = clamp((devicePixelRatio || 1) * 1.5, 1.5, 2.5)
      const [W, H] = [Math.round(c.clientWidth * d), Math.round(c.clientHeight * d)]
      if (!W || !H || (c.width === W && c.height === H)) return
      c.width = W
      c.height = H
      // Resizing empties the canvas: draw at once, or it would blink
      cancelAnimationFrame(raf)
      last = performance.now()
      frame(last)
    }
    const ro = new ResizeObserver(fit)
    ro.observe(c)
    fit()
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting
      h.wake()
    })
    io.observe(c)
    const theme = new MutationObserver(() => {
      look = color()
      h.wake()
    })
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] })
    return () => {
      ro.disconnect()
      io.disconnect()
      theme.disconnect()
      cancelAnimationFrame(raf)
      h.wake = () => {}
      scene.close()
    }
  }, [canvas])

  const from = useRef<{ x: number; yaw: number } | null>(null)
  const end = () => {
    from.current = null
    s.current.held = false
    handle.current.wake()
  }
  const turning = turns
    ? {
        onPointerDown: (e: PointerEvent) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          from.current = { x: e.clientX, yaw: s.current.yaw }
          s.current.held = true
          s.current.v = 0
          handle.current.wake()
        },
        onPointerMove: (e: PointerEvent) => {
          if (!from.current) return
          const next = clamp(from.current.yaw - (e.clientX - from.current.x) * 0.006, -1.1, 1.1)
          s.current.v = next - s.current.yaw
          s.current.yaw = next
          handle.current.wake()
        },
        onPointerUp: end,
        onPointerCancel: end,
      }
    : {}
  return { failed, handle: handle.current, turning }
}
