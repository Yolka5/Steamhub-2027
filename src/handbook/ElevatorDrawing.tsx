import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { reducedMotion } from '../lib/motion'
import { LIFT, elevator, partsAt, pullAt, type Rig } from './elevator'
import { Scene, type V3 } from './scene'

const TAUT = 210 // spring, per s²
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const ease = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3
const REST_YAW = -0.56

/** The elevator drawing: draws itself, fills in, then lifts when you drag it. */
export function ElevatorDrawing({ rig }: { rig: Rig }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const grip = useRef<HTMLDivElement>(null)
  const dims = useRef<SVGSVGElement>(null)
  const liftText = useRef<HTMLSpanElement>(null)
  const pullText = useRef<HTMLSpanElement>(null)
  const [failed, setFailed] = useState(false)
  const s = useRef({ rig, shown: 1, want: 0, lift: 0, v: 0, stage: 0, yaw: REST_YAW, yawV: 0, held: false, touched: false, start: 0, perPx: 3, wake: () => {} })

  useEffect(() => {
    const c = canvas.current!
    const scene = Scene.on(c)
    if (!scene) return setFailed(true)
    const model = elevator(scene)
    const st = s.current
    const still = reducedMotion()
    let raf = 0
    let last = 0
    let onScreen = true
    st.start = 0

    const color = () => {
      // A canvas pixel turns any CSS colour into numbers
      const p = document.createElement('canvas').getContext('2d')!
      p.fillStyle = getComputedStyle(c).getPropertyValue('--paper').trim() || getComputedStyle(document.body).backgroundColor
      p.fillRect(0, 0, 1, 1)
      const [r, g, b] = p.getImageData(0, 0, 1, 1).data
      return { paper: [r / 255, g / 255, b / 255] as V3, dark: r + g + b < 380 }
    }
    let look = color()

    const frame = (now: number) => {
      raf = 0
      if (!st.start) {
        st.start = now
        last = now
      }
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      const t = still ? 99 : (now - st.start) / 1000
      // Ink, then metal from the floor up, then one lift to show what it does
      const drawn = clamp(t / 1.9, 0, 1)
      const filled = t > 3.3 ? 4000 : 2150 * clamp((t - 1.55) / 1.7, 0, 1) ** 1.25 - 20
      if (!st.touched) st.want = still ? LIFT * 0.55 : t < 2.7 ? 0 : LIFT * 0.62
      for (let k = 0; k < 4; k++) {
        const h = dt / 4
        const stiff = st.held ? TAUT * 4 : st.touched ? TAUT : 26
        st.v += (stiff * (st.want - st.lift) - 2 * Math.sqrt(stiff) * st.v) * h
        st.lift += st.v * h
      }
      if (still) st.lift = st.want
      st.lift = clamp(st.lift, 0, LIFT)
      // Between the two riggings the middle stage slides to where the other one would hold it
      const to = partsAt(st.rig, st.lift).stage
      const gap = to - st.stage
      st.stage = Math.abs(gap) < 0.4 || still || st.shown >= 1 ? to : st.stage + gap * Math.min(1, dt * 9)
      if (st.shown < 1) st.shown = still ? 1 : Math.min(1, st.shown + dt / 1.15)
      if (!st.held) {
        st.yaw += st.yawV
        st.yawV *= 0.93
        if (Math.abs(st.yaw) > 1.05) st.yaw += (Math.sign(st.yaw) * 1.05 - st.yaw) * 0.2
      }
      const turn = still ? 0 : 0.5 * (1 - ease((t - 0.1) / 3.4))
      const beltIn = still ? 1 : ease((t - 2.1) / 1.1)
      const belts = model.pose(st.rig, st.stage, st.lift - st.stage, Math.min(beltIn, st.shown >= 1 ? 1 : ease(st.shown)))
      const wide = c.clientWidth / (c.clientHeight || 1)
      const tall = Math.max(2130, 1290 / wide)
      scene.draw({ drawn, filled, yaw: st.yaw - turn, pitch: 0.21, look: [0, tall / 2 - 235, 0], tall, belts, ...look })
      st.perPx = tall / c.clientHeight

      // The words and lines on the drawing follow the parts
      const on = String(still ? 1 : ease((t - 3) / 0.7))
      const y0 = 105
      const y1 = 105 + st.lift
      const x = -430
      const g = dims.current!
      const [a, b] = [scene.spot([x, y0, 0]), scene.spot([x, y1, 0])]
      const [a2, b2] = [scene.spot([-200, y0, 0]), scene.spot([-200, y1, 0])]
      const line = (id: string, p: number[], q: number[]) => {
        const l = g.querySelector<SVGLineElement>(`[data-l=${id}]`)!
        l.setAttribute('x1', p[0].toFixed(1))
        l.setAttribute('y1', p[1].toFixed(1))
        l.setAttribute('x2', q[0].toFixed(1))
        l.setAttribute('y2', q[1].toFixed(1))
      }
      line('main', a, b)
      line('low', a, [a2[0] - 70 / st.perPx, a2[1]])
      line('high', b, [b2[0] - 70 / st.perPx, b2[1]])
      const motor = scene.spot([285, 125, 44])
      const out = scene.spot([430, 330, 44])
      line('pull', motor, out)
      line('pull2', out, [Math.min(out[0] + 14, c.clientWidth - pullText.current!.offsetWidth), out[1]])
      g.style.opacity = on
      const lt = liftText.current!
      lt.style.opacity = on
      lt.style.transform = `translate(${Math.max(b[0] + 16, lt.offsetWidth)}px, ${b[1]}px) translate(-100%, -50%)`
      lt.querySelector('b')!.textContent = String(Math.round(st.lift / 5) * 5)
      const pt = pullText.current!
      pt.style.opacity = on
      pt.style.transform = `translate(${Math.min(out[0] + 14, c.clientWidth - pt.offsetWidth)}px, ${out[1]}px) translateY(-50%)`
      const force = pullAt(st.rig, st.lift)
      pt.querySelector('b')!.textContent = String(Math.round(force))
      const h = grip.current!
      const mid2 = scene.spot([0, y1 + 100, 40])
      h.style.transform = `translate(${mid2[0]}px, ${mid2[1]}px) translate(-50%, -50%)`
      h.style.setProperty('--size', `${460 / st.perPx}px`)
      h.setAttribute('aria-valuenow', String(Math.round(st.lift)))

      const busy = t < 6.5 || st.held || st.shown < 1 || Math.abs(st.v) > 0.5 || Math.abs(st.want - st.lift) > 0.5 || Math.abs(st.yawV) > 0.0004 || Math.abs(st.yaw) > 1.051
      if (busy && onScreen) raf = requestAnimationFrame(frame)
    }
    const wake = () => {
      if (raf) return
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
    st.wake = wake
    const fit = () => {
      const d = clamp((devicePixelRatio || 1) * 1.5, 1.5, 2.5)
      c.width = Math.round(c.clientWidth * d)
      c.height = Math.round(c.clientHeight * d)
      wake()
    }
    const ro = new ResizeObserver(fit)
    ro.observe(c)
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting
      if (onScreen) wake()
    })
    io.observe(c)
    const theme = new MutationObserver(() => {
      look = color()
      wake()
    })
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] })
    return () => {
      ro.disconnect()
      io.disconnect()
      theme.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [])

  useEffect(() => {
    const st = s.current
    if (st.rig === rig) return
    st.rig = rig
    st.shown = 0.001
    st.wake()
  }, [rig])

  const drag = useRef<{ x: number; y: number; from: number; lift: boolean } | null>(null)
  const down = (lift: boolean) => (e: PointerEvent) => {
    const st = s.current
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, from: lift ? st.lift : st.yaw, lift }
    st.held = true
    if (lift) {
      st.touched = true
      st.want = st.lift
      grip.current!.dataset.held = ''
      liftText.current!.dataset.held = ''
    }
    st.yawV = 0
    st.wake()
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    const st = s.current
    if (!d) return
    if (d.lift) st.want = clamp(d.from - (e.clientY - d.y) * st.perPx, 0, LIFT)
    else {
      const next = clamp(d.from - (e.clientX - d.x) * 0.006, -1.2, 1.2)
      st.yawV = next - st.yaw
      st.yaw = next
    }
    st.wake()
  }
  const up = () => {
    drag.current = null
    s.current.held = false
    delete grip.current!.dataset.held
    delete liftText.current!.dataset.held
    s.current.wake()
  }
  const key = (e: KeyboardEvent) => {
    const by = { ArrowUp: 100, ArrowDown: -100, PageUp: 350, PageDown: -350, Home: -LIFT, End: LIFT }[e.key]
    if (!by) return
    e.preventDefault()
    const st = s.current
    st.touched = true
    st.want = clamp(st.want + by, 0, LIFT)
    st.wake()
  }

  if (failed) return <p className="hbx-draw__none">This browser can't show the 3D drawing.</p>
  return (
    <div className="hbx-draw" dir="ltr">
      <canvas ref={canvas} className="hbx-draw__canvas" onPointerDown={down(false)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <svg ref={dims} className="hbx-draw__dims" aria-hidden="true">
        <defs>
          <marker id="hbx-tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M0 1.6 L10 5 L0 8.4 Z" />
          </marker>
        </defs>
        <line data-l="low" />
        <line data-l="high" />
        <line data-l="main" markerStart="url(#hbx-tip)" />
        <line data-l="pull" />
        <line data-l="pull2" />
      </svg>
      <span ref={pullText} className="hbx-draw__label">Motors pull<br /><b /> N</span>
      <div ref={grip} className="hbx-draw__grip" role="slider" tabIndex={0} aria-label="Carriage height" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={LIFT} onPointerDown={down(true)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
      </div>
      <span ref={liftText} className="hbx-draw__knob" onPointerDown={down(true)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9l5-5 5 5M7 15l5 5 5-5" /></svg>
        <span><b /> mm</span>
      </span>
    </div>
  )
}
