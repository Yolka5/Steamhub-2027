import { useEffect, useRef } from 'react'
import { labOn, OUT } from './state'

// The gears from the team's logo, really meshed: every gear turns by its tooth count. They're the
// clockwork behind the countdown: they spin up when Home opens, then go one tooth a second.
// Moving the pointer over them, or scrolling, turns them too.

const M = 9 // module: tooth size, the same for all, or they wouldn't mesh
interface Gear { z: number; x: number; y: number; from?: number; hub: 'hex' | 'spokes' | 'holes'; hot?: boolean }
const place = (list: { z: number; from?: number; at?: number; hub: Gear['hub']; hot?: boolean }[]): Gear[] => {
  const out: Gear[] = []
  for (const g of list) {
    if (g.from == null) out.push({ ...g, x: 0, y: 0 })
    else {
      const p = out[g.from], d = (M * (p.z + g.z)) / 2, a = (g.at! * Math.PI) / 180
      out.push({ ...g, x: p.x + d * Math.cos(a), y: p.y + d * Math.sin(a) })
    }
  }
  return out
}
const GEARS = place([
  { z: 40, hub: 'spokes' },
  { z: 18, from: 0, at: -152, hub: 'hex', hot: true },
  { z: 28, from: 1, at: 172, hub: 'holes' },
  { z: 13, from: 0, at: 128, hub: 'hex' },
  { z: 22, from: 3, at: 168, hub: 'holes' },
])

const P = (r: number, a: number) => `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`
/** Teeth with sloping flanks: tooth 0 points along +x. */
// eslint-disable-next-line react-refresh/only-export-components
export function teeth(z: number) {
  const rp = (M * z) / 2, ro = rp + M * 0.92, rr = rp - M * 1.12, step = (2 * Math.PI) / z
  let d = ''
  for (let i = 0; i < z; i++) {
    const a = i * step
    d += `${i ? 'L' : 'M'}${P(rr, a - step * 0.33)}L${P(rp, a - step * 0.24)}L${P(ro, a - step * 0.12)}A${ro} ${ro} 0 0 1 ${P(ro, a + step * 0.12)}L${P(rp, a + step * 0.24)}L${P(rr, a + step * 0.33)}A${rr} ${rr} 0 0 1 ${P(rr, a + step * 0.67)}`
  }
  return `${d}Z`
}
const hex = (r: number) => `M${Array.from({ length: 6 }, (_, i) => P(r, (i * Math.PI) / 3)).join('L')}Z`
const ring = (r: number) => `M${r} 0A${r} ${r} 0 1 1 ${-r} 0A${r} ${r} 0 1 1 ${r} 0Z`

function Body({ g }: { g: Gear }) {
  const rp = (M * g.z) / 2
  const holes = g.hub === 'spokes' ? 6 : 5
  const inner = rp * 0.3, outer = rp - M * 2.6, gap = 0.2
  return (
    <>
      <path d={teeth(g.z)} />
      {g.hub === 'spokes' &&
        Array.from({ length: holes }, (_, i) => {
          const a = (i * 2 * Math.PI) / holes + gap, b = ((i + 1) * 2 * Math.PI) / holes - gap
          return <path key={i} d={`M${P(inner, a + 0.12)}L${P(outer, a)}A${outer} ${outer} 0 0 1 ${P(outer, b)}L${P(inner, b - 0.12)}A${inner} ${inner} 0 0 0 ${P(inner, a + 0.12)}Z`} />
        })}
      {g.hub === 'holes' && Array.from({ length: holes }, (_, i) => <path key={i} d={ring(rp * 0.17)} transform={`rotate(${(i * 360) / holes}) translate(${rp * 0.55} 0)`} />)}
      <path d={ring(M * 1.7)} />
      <path d={hex(M * 0.85)} />
    </>
  )
}

/** Every gear's angle follows the first one's: angle = c + k * turn, from its tooth count. */
const TURN = (() => {
  const out: { c: number; k: number }[] = []
  GEARS.forEach((g, i) => {
    if (g.from == null) return void (out[i] = { c: 0, k: 1 })
    const p = GEARS[g.from], phi = Math.atan2(g.y - p.y, g.x - p.x), q = p.z / g.z
    out[i] = { c: phi + Math.PI + Math.PI / g.z + (phi - out[g.from].c) * q, k: -out[g.from].k * q }
  })
  return out
})()
const TOOTH = (2 * Math.PI) / GEARS[0].z
const VIEW = { x: -440, y: -150, w: 640, h: 330 }

// Each gear is its own picture that the graphics card turns, so nothing is redrawn while it moves.
export function GearTrain() {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el || !labOn()) return
    const parts = [...el.querySelectorAll<SVGSVGElement>('svg')]
    let turn = -24 * TOOTH, clock = 0, seen = true
    const to = (next: number, duration: number, easing: string) => {
      parts.forEach((p, i) => {
        const at = (x: number) => `rotate(${TURN[i].c + TURN[i].k * x}rad)`
        p.style.transform = at(next)
        p.animate({ transform: [at(turn), at(next)] }, { duration, easing })
      })
      turn = next
    }
    const beat = () => {
      if (seen && !document.hidden) to(turn + TOOTH, 300, 'cubic-bezier(0.3, 1.5, 0.5, 1)')
      clock = window.setTimeout(beat, 1000 - (Date.now() % 1000))
    }
    // The pointer and the scroll push the gears too, on their own property (`rotate`), so a push adds
    // to the clock's turn. A heavy spring that runs only while something is pushing.
    let push = 0, goal = 0, v = 0, raf = 0, before = 0, px = NaN, y = scrollY
    const spin = (now: number) => {
      const dt = Math.min(0.032, (now - before) / 1000)
      before = now
      v += ((goal - push) * 130 - v * 13) * dt
      push += v * dt
      const still = Math.abs(v) + Math.abs(goal - push) < 0.0006
      if (still) push = goal
      parts.forEach((p, i) => (p.style.rotate = `${TURN[i].k * push}rad`))
      raf = still ? 0 : requestAnimationFrame(spin)
    }
    const nudge = (by: number) => {
      goal += by
      if (raf || !seen) return
      v = 0
      before = performance.now()
      raf = requestAnimationFrame(spin)
    }
    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - px
      px = e.clientX
      if (!seen || !dx || !(Math.abs(dx) <= 120)) return
      const r = el.getBoundingClientRect()
      if (e.clientY < r.bottom && e.clientX > r.left - 80) nudge(dx * 0.0016)
    }
    const onScroll = () => {
      nudge((scrollY - y) * 0.0022)
      y = scrollY
    }
    addEventListener('pointermove', onMove, { passive: true })
    addEventListener('scroll', onScroll, { passive: true })
    to(0, 1500, OUT)
    clock = window.setTimeout(beat, 2000 - (Date.now() % 1000))
    const io = new IntersectionObserver(([e]) => (seen = e.isIntersecting))
    io.observe(el)
    const ro = new ResizeObserver(([e]) => el.style.setProperty('--s', `${Math.max(e.contentRect.width / VIEW.w, e.contentRect.height / VIEW.h)}px`))
    ro.observe(el)
    return () => {
      clearTimeout(clock)
      cancelAnimationFrame(raf)
      removeEventListener('pointermove', onMove)
      removeEventListener('scroll', onScroll)
      io.disconnect()
      ro.disconnect()
    }
  }, [])
  return (
    <div ref={box} className="lab-gears" aria-hidden="true">
      {GEARS.map((g, i) => {
        const r = (M * g.z) / 2 + M * 1.2
        const at = (v: number, half: number) => `calc(50% + var(--s) * ${v - half - r})`
        return (
          <svg
            key={i}
            viewBox={`${-r} ${-r} ${2 * r} ${2 * r}`}
            data-hot={g.hot || undefined}
            style={{ left: at(g.x, VIEW.x + VIEW.w / 2), top: at(g.y, VIEW.y + VIEW.h / 2), width: `calc(var(--s) * ${2 * r})`, height: `calc(var(--s) * ${2 * r})` }}
          >
            <Body g={g} />
          </svg>
        )
      })}
    </div>
  )
}
