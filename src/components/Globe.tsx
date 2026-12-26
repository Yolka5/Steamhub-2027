import { useEffect, useRef, type RefObject } from 'react'
import { landPoints } from '../lib/globeLand'
import { reducedMotion } from '../lib/motion'

export interface Place {
  lat: number
  lon: number
}

/** Turns the globe to a place. Done when it stands still there and the ring round the place has spread. */
export type Travel = (to: number) => Promise<void>

const RAD = Math.PI / 180
type V3 = [number, number, number]
const toVec = ({ lat, lon }: Place): V3 => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)]

let LAND: Float32Array | null = null

/**
 * The dotted globe in the language menu. It turns to bring `at` to the front, on a spring, and draws
 * a line there from `from`. It only draws while something moves.
 * `travel` gets a function that goes to a place and answers once the globe has stopped there.
 */
export function Globe({ places, at, from, travel, radius = 104 }: { places: Place[]; at: number; from: number; travel: RefObject<Travel>; radius?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const aim = useRef<(at: number, from: number) => void>(() => {})

  useEffect(() => {
    const canvas = ref.current
    const g = canvas?.getContext('2d')
    if (!canvas || !g) return
    const land = (LAND ??= landPoints())
    const spots = places.map(toVec)
    const still = reducedMotion()

    let w = 0
    let h = 0
    let dpr = 1
    let ink = '#888'
    let hot = '#fe6a00'
    let paper = '#fff'
    const measure = () => {
      const box = canvas.getBoundingClientRect()
      // The menu may still be growing in: its size without the scale
      w = canvas.offsetWidth || box.width
      h = canvas.offsetHeight || box.height
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      const css = getComputedStyle(canvas)
      ink = css.getPropertyValue('--globe-dot').trim() || ink
      hot = css.getPropertyValue('--main').trim() || hot
      paper = css.getPropertyValue('--globe-paper').trim() || paper
    }

    let now = at
    let origin = from
    const goal = { ...places[at] }
    // It comes in turning, from the ocean side
    const eye = still ? { ...goal } : { lat: goal.lat - 24, lon: goal.lon - 96 }
    let vLat = 0
    let vLon = 0
    let line = still ? 1 : 0
    let ring = still ? 1 : 0
    let frame = 0
    let last = 0
    let arrived: (() => void) | null = null
    const arrive = () => {
      arrived?.()
      arrived = null
    }

    const draw = () => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
      const cx = w / 2
      const cy = h / 2
      const sinA = Math.sin(eye.lat * RAD)
      const cosA = Math.cos(eye.lat * RAD)
      const sinO = Math.sin(eye.lon * RAD)
      const cosO = Math.cos(eye.lon * RAD)
      const see = (x: number, y: number, z: number): V3 => {
        const sx = x * cosO - z * sinO
        const d = x * sinO + z * cosO
        return [sx, y * cosA - d * sinA, y * sinA + d * cosA]
      }
      g.fillStyle = paper
      g.beginPath()
      g.arc(cx, cy, radius + 5, 0, 7)
      g.fill()

      // Land: dots shrink and fade towards the edge, so the flat canvas reads as a ball
      g.fillStyle = ink
      for (let i = 0; i < land.length; i += 3) {
        const [x, y, z] = see(land[i], land[i + 1], land[i + 2])
        if (z <= 0.02) continue
        g.globalAlpha = 0.18 + 0.72 * z
        const s = 0.7 + 0.75 * z
        g.beginPath()
        g.arc(cx + x * radius, cy - y * radius, s, 0, 7)
        g.fill()
      }

      // The other languages' places
      g.globalAlpha = 1
      spots.forEach((p, i) => {
        const [x, y, z] = see(...p)
        if (z <= 0 || i === now) return
        g.beginPath()
        g.arc(cx + x * radius, cy - y * radius, 2.6, 0, 7)
        g.fill()
      })

      // The way there: a line that lifts off the surface
      if (origin !== now && line > 0) {
        const a = spots[origin]
        const b = spots[now]
        const angle = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))
        g.strokeStyle = hot
        g.lineWidth = 1.75
        g.lineCap = 'round'
        g.beginPath()
        const steps = 36
        for (let i = 0; i <= Math.round(steps * line); i++) {
          const t = i / steps
          const lift = 1 + 0.45 * angle * Math.sin(Math.PI * t)
          const ka = Math.sin((1 - t) * angle) / Math.sin(angle)
          const kb = Math.sin(t * angle) / Math.sin(angle)
          const [x, flat] = see((a[0] * ka + b[0] * kb) * lift, (a[1] * ka + b[1] * kb) * lift, (a[2] * ka + b[2] * kb) * lift)
          // Seen from straight above, a lift alone looks flat: the line also bows north
          const y = flat + 0.3 * angle * Math.sin(Math.PI * t)
          if (i) g.lineTo(cx + x * radius, cy - y * radius)
          else g.moveTo(cx + x * radius, cy - y * radius)
        }
        g.stroke()
      }

      const [x, y, z] = see(...spots[now])
      if (z > 0) {
        const px = cx + x * radius
        const py = cy - y * radius
        if (ring > 0 && ring < 1) {
          g.globalAlpha = 0.55 * (1 - ring)
          g.strokeStyle = hot
          g.lineWidth = 1.5
          g.beginPath()
          g.arc(px, py, 5 + 17 * (1 - (1 - ring) ** 3), 0, 7)
          g.stroke()
          g.globalAlpha = 1
        }
        g.fillStyle = paper
        g.beginPath()
        g.arc(px, py, 6.5, 0, 7)
        g.fill()
        g.fillStyle = hot
        g.beginPath()
        g.arc(px, py, 4.5, 0, 7)
        g.fill()
      }
    }

    const tick = (time: number) => {
      const dt = Math.min(0.1, last ? (time - last) / 1000 : 0.016)
      last = time
      // A spring that settles in about half a second, with a hair of overshoot. In small steps, so a
      // phone that draws fewer frames gets there in the same time.
      const steps = Math.ceil(dt / 0.017)
      const d = dt / steps
      for (let i = 0; i < steps; i++) {
        vLon += ((goal.lon - eye.lon) * 95 - vLon * 16.5) * d
        vLat += ((goal.lat - eye.lat) * 95 - vLat * 16.5) * d
        eye.lon += vLon * d
        eye.lat += vLat * d
      }
      line = Math.min(1, line + dt / 0.38)
      const near = Math.abs(goal.lon - eye.lon) < 6
      if (near || ring > 0) ring = Math.min(1, ring + dt / 0.7)
      draw()
      const off = Math.abs(goal.lon - eye.lon) + Math.abs(goal.lat - eye.lat)
      const speed = Math.abs(vLon) + Math.abs(vLat)
      const moving = speed > 0.4 || off > 0.05 || line < 1 || ring < 1
      // By four fifths the ring has all but faded
      if (off < 0.5 && speed < 5 && line === 1 && ring > 0.8) arrive()
      frame = moving ? requestAnimationFrame(tick) : 0
    }
    const go = () => {
      if (still) return draw()
      if (!frame) {
        last = 0
        frame = requestAnimationFrame(tick)
      }
    }

    aim.current = (to, start) => {
      if (to === now && start === origin) return
      now = to
      origin = start
      Object.assign(goal, places[to])
      if (still) Object.assign(eye, goal)
      else {
        line = 0
        ring = 0
      }
      go()
    }

    travel.current = (to) =>
      new Promise((done) => {
        if (still) {
          aim.current(to, origin)
          return done()
        }
        // There already, from pointing at it: the ring still answers the press
        if (to === now) ring = 0
        aim.current(to, origin)
        arrived = done
        go()
      })

    measure()
    go()
    return () => {
      cancelAnimationFrame(frame)
      // The menu was closed on the way
      arrive()
    }
    // Built once; later moves go through aim.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => aim.current(at, from), [at, from])

  return <canvas ref={ref} className="globe" aria-hidden="true" />
}
