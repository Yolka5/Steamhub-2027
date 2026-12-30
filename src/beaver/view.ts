// Which part of the board is on screen, and how arrows run between cards.
import type { Point } from './store'

export const MIN = 0.15
export const MAX = 2.5
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export class View {
  x = 0
  y = 0
  z = 1
  /** The board's own element, for turning screen places into board places. */
  el: HTMLElement | null = null
  private subs = new Set<() => void>()
  private trip = 0
  private saved = 0
  readonly key: string
  /** False the first time a board is opened here. */
  known = false
  constructor(board: string) {
    this.key = `beaverboard.view.${board}`
    try {
      const v = JSON.parse(localStorage.getItem(this.key) ?? 'null')
      if (v && [v.x, v.y, v.z].every(Number.isFinite)) {
        Object.assign(this, { x: v.x, y: v.y, z: Math.min(MAX, Math.max(MIN, v.z)) })
        this.known = true
      }
    } catch {
      /* private mode */
    }
  }
  on(fn: () => void) {
    this.subs.add(fn)
    return () => void this.subs.delete(fn)
  }
  set(x: number, y: number, z = this.z, own = true) {
    if (own) this.trip++
    this.x = x
    this.y = y
    this.z = z
    this.subs.forEach((fn) => fn())
    clearTimeout(this.saved)
    this.saved = window.setTimeout(() => {
      try {
        localStorage.setItem(this.key, JSON.stringify({ x: this.x, y: this.y, z: this.z }))
      } catch {
        /* private mode */
      }
    }, 300)
  }
  /** Zooms with this place on screen staying put. */
  zoom(z: number, cx: number, cy: number) {
    const to = Math.min(MAX, Math.max(MIN, z))
    const r = this.el!.getBoundingClientRect()
    const px = cx - r.left
    const py = cy - r.top
    this.set(px - ((px - this.x) / this.z) * to, py - ((py - this.y) / this.z) * to, to)
  }
  world(cx: number, cy: number): Point {
    const r = this.el!.getBoundingClientRect()
    return [(cx - r.left - this.x) / this.z, (cy - r.top - this.y) / this.z]
  }
  /** Glides over; any touch of the board on the way stops it. */
  go(x: number, y: number, z = this.z) {
    const from = [this.x, this.y, this.z]
    const n = ++this.trip
    const t0 = performance.now()
    const run = (now: number) => {
      if (n !== this.trip) return
      const k = reduced() ? 1 : Math.min(1, Math.max(0, now - t0) / 420)
      const e = 1 - (1 - k) ** 4
      this.set(from[0] + (x - from[0]) * e, from[1] + (y - from[1]) * e, from[2] + (z - from[2]) * e, false)
      if (k < 1) requestAnimationFrame(run)
    }
    requestAnimationFrame(run)
  }
  center(x: number, y: number, z = this.z) {
    const r = this.el!.getBoundingClientRect()
    this.go(r.width / 2 - x * z, r.height / 2 - y * z, z)
  }
  /** Everything on screen, between the bars. */
  fit(boxes: Box[]) {
    const r = this.el!.getBoundingClientRect()
    if (!boxes.length) return this.go(r.width / 2, r.height / 2, 1)
    const x0 = Math.min(...boxes.map((b) => b.x))
    const y0 = Math.min(...boxes.map((b) => b.y))
    const x1 = Math.max(...boxes.map((b) => b.x + b.w))
    const y1 = Math.max(...boxes.map((b) => b.y + b.h))
    const side = r.width < 700 ? 16 : 56
    const z = Math.min(1.1, Math.max(MIN, Math.min((r.width - side * 2) / (x1 - x0), (r.height - 190) / (y1 - y0))))
    this.go(r.width / 2 - ((x0 + x1) / 2) * z, (r.height - 20) / 2 - ((y0 + y1) / 2) * z, z)
  }
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export type Shape = 'curve' | 'line' | 'elbow'

/** Where an arrow runs, its two ends, and the middle you can pull. */
export interface Run {
  d: string
  a: Point
  b: Point
  m: Point
}

/**
 * An arrow from one card (or place) to another, leaving and landing on the sides that face. `bend` is
 * how far its middle was pulled from halfway, so it keeps its shape when the cards move.
 */
export function route(a: Box, b: Box, shape: Shape, bend: Point | null = null): Run {
  const gap = 9
  const ca: Point = [a.x + a.w / 2, a.y + a.h / 2]
  const cb: Point = [b.x + b.w / 2, b.y + b.h / 2]
  const dx = cb[0] - ca[0]
  const dy = cb[1] - ca[1]
  const flat = Math.abs(dx) - (a.w + b.w) / 2 >= Math.abs(dy) - (a.h + b.h) / 2
  const pull: Point = bend ? [(ca[0] + cb[0]) / 2 + bend[0], (ca[1] + cb[1]) / 2 + bend[1]] : [0, 0]
  const side = (q: Box, x: number, y: number, across: boolean): Point =>
    across
      ? [q.x + q.w / 2 + (Math.sign(x) || 1) * (q.w ? q.w / 2 + gap : 0), q.y + q.h / 2]
      : [q.x + q.w / 2, q.y + q.h / 2 + (Math.sign(y) || 1) * (q.h ? q.h / 2 + gap : 0)]
  /** A pulled curve leaves each card on the side facing the pull. */
  const facing = (q: Box, c: Point) => {
    const [x, y] = [pull[0] - c[0], pull[1] - c[1]]
    return side(q, x, y, Math.abs(x) - q.w / 2 >= Math.abs(y) - q.h / 2)
  }
  const arc = bend && shape !== 'elbow'
  const [x1, y1] = arc ? facing(a, ca) : side(a, dx, dy, flat)
  const [x2, y2] = arc ? facing(b, cb) : side(b, -dx, -dy, flat)
  let m: Point = [(x1 + x2) / 2, (y1 + y2) / 2]
  let turn = flat ? (x2 >= x1 ? 0 : Math.PI) : y2 >= y1 ? Math.PI / 2 : -Math.PI / 2
  let line: string
  if (arc) {
    m = pull
    const q: Point = [2 * m[0] - (x1 + x2) / 2, 2 * m[1] - (y1 + y2) / 2]
    line = `Q${q[0]} ${q[1]} ${x2} ${y2}`
    turn = Math.atan2(y2 - q[1], x2 - q[0])
  } else if (shape === 'line') {
    line = `L${x2} ${y2}`
    turn = Math.atan2(y2 - y1, x2 - x1)
  } else if (shape === 'elbow') {
    // Only its middle leg moves, and only sideways to itself
    if (bend) m = flat ? [pull[0], m[1]] : [m[0], pull[1]]
    line = flat ? `H${m[0]}V${y2}H${x2}` : `V${m[1]}H${x2}V${y2}`
    if (bend) turn = flat ? (x2 >= m[0] ? 0 : Math.PI) : y2 >= m[1] ? Math.PI / 2 : -Math.PI / 2
  } else line = flat ? `C${m[0]} ${y1} ${m[0]} ${y2} ${x2} ${y2}` : `C${x1} ${m[1]} ${x2} ${m[1]} ${x2} ${y2}`
  const tip = (o: number) => `${(x2 - 10 * Math.cos(turn + o)).toFixed(1)} ${(y2 - 10 * Math.sin(turn + o)).toFixed(1)}`
  return { d: `M${x1} ${y1}${line}M${tip(0.6)}L${x2} ${y2}L${tip(-0.6)}`, a: [x1, y1], b: [x2, y2], m }
}
