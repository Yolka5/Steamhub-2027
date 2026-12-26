import earcut from 'earcut'
import type { Vec3 } from '../step/engine'
import type { Tint } from './draw'
import type { Mesh } from './mesh'

// Solids built from a few numbers instead of a STEP file: outlines pushed out along z, and
// profiles spun around z. Each can have its own colour and stand anywhere, tilted any way.

export type P2 = [number, number]
export interface Paint {
  tint: Tint
  shine: number
}
/** Where a piece stands: its middle, and where its own x, y and z point. */
export interface Place {
  o: Vec3
  x: Vec3
  y: Vec3
  z: Vec3
}
interface Slab {
  /** Counter-clockwise outside, clockwise holes, in mm around the centre. */
  outer: P2[]
  holes: P2[][]
  from: number
  to: number
  /** Fine teeth: no line along each one, or they'd turn it black. */
  fine?: boolean
  /** No lines at all on the outside: it's one side of something, drawn with `edges`. */
  bare?: boolean
}

export const TAU = Math.PI * 2
/** Drawn as one smooth surface when neighbouring sides turn less than this. */
const SMOOTH = Math.cos(0.3)

const norm2 = (a: number, b: number): P2 => {
  const l = Math.hypot(a, b) || 1
  return [a / l, b / l]
}

export class Shape {
  private pos: Vec3[] = []
  private nrm: Vec3[] = []
  private lines: Vec3[] = []
  private paint: { count: number; tint: Tint; shine: number }[] = []

  private frame(place?: Place) {
    if (!place) return { p: (a: number, b: number, c: number): Vec3 => [a, b, c], d: (a: number, b: number, c: number): Vec3 => [a, b, c] }
    const { o, x, y, z } = place
    const d = (a: number, b: number, c: number): Vec3 => [0, 1, 2].map((i) => x[i] * a + y[i] * b + z[i] * c) as Vec3
    return { d, p: (a: number, b: number, c: number): Vec3 => d(a, b, c).map((v, i) => v + o[i]) as Vec3 }
  }
  private put(p: Vec3, n: Vec3) {
    this.pos.push(p)
    this.nrm.push(n)
  }
  private painted(before: number, paint?: Paint) {
    if (paint) this.paint.push({ count: this.pos.length - before, ...paint })
  }

  slab({ outer, holes, from, to, fine, bare }: Slab, paint?: Paint, place?: Place) {
    const before = this.pos.length
    const { p: at, d: dir } = this.frame(place)
    for (const loop of [outer, ...holes]) {
      const N = loop.length
      const n = loop.map((a, i) => norm2(loop[(i + 1) % N][1] - a[1], a[0] - loop[(i + 1) % N][0]))
      const soft = n.map((m, i) => m[0] * n[(i + N - 1) % N][0] + m[1] * n[(i + N - 1) % N][1] > SMOOTH)
      const mean = (a: P2, b: P2) => norm2(a[0] + b[0], a[1] + b[1])
      for (let i = 0; i < N; i++) {
        const a = loop[i]
        const j = (i + 1) % N
        const b = loop[j]
        const na = soft[i] ? mean(n[(i + N - 1) % N], n[i]) : n[i]
        const nb = soft[j] ? mean(n[i], n[j]) : n[i]
        const [A, B, C, D] = [at(...a, from), at(...b, from), at(...b, to), at(...a, to)]
        const [Na, Nb] = [dir(...na, 0), dir(...nb, 0)]
        this.put(A, Na)
        this.put(B, Nb)
        this.put(C, Nb)
        this.put(A, Na)
        this.put(C, Nb)
        this.put(D, Na)
        if (bare && loop === outer) continue
        this.lines.push(A, B, D, C)
        if (!soft[i] && !fine) this.lines.push(A, D)
      }
    }
    const pts = [outer, ...holes].flat()
    let count = outer.length
    const starts = holes.map((h) => {
      const s = count
      count += h.length
      return s
    })
    const tri = earcut(pts.flat(), starts)
    for (const [w, n] of [[from, dir(0, 0, -1)], [to, dir(0, 0, 1)]] as const) for (const i of tri) this.put(at(...pts[i], w), n)
    this.painted(before, paint)
    return this
  }

  /** Only the lines of an outline pushed out along z, without its sides. */
  edges(loop: P2[], from: number, to: number) {
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length]
      this.lines.push([...a, from], [...b, from], [...a, to], [...b, to], [...a, from], [...a, to])
    })
    return this
  }

  /** A profile of [radius, height] points, spun around z. `closed` joins its ends, for a ring. */
  spin(profile: P2[], paint?: Paint, { place, closed = false, sides = 56, bare = false }: { place?: Place; closed?: boolean; sides?: number; bare?: boolean } = {}) {
    const before = this.pos.length
    const { p: at, d: dir } = this.frame(place)
    const N = profile.length
    const last = closed ? N : N - 1
    const n = Array.from({ length: last }, (_, i) => norm2(profile[(i + 1) % N][1] - profile[i][1], profile[i][0] - profile[(i + 1) % N][0]))
    const soft = (i: number) => {
      const p = closed ? (i + N - 1) % N : i - 1
      return p >= 0 && i < last && n[p][0] * n[i][0] + n[p][1] * n[i][1] > 0.8 ? p : -1
    }
    const cs = Array.from({ length: sides + 1 }, (_, k): P2 => [Math.cos((k / sides) * TAU), Math.sin((k / sides) * TAU)])
    for (let i = 0; i < last; i++) {
      const a = profile[i]
      const j = (i + 1) % N
      const b = profile[j]
      const pa = soft(i)
      const na = pa >= 0 ? norm2(n[pa][0] + n[i][0], n[pa][1] + n[i][1]) : n[i]
      const nb = (closed || j < last) && soft(j) === i ? norm2(n[j][0] + n[i][0], n[j][1] + n[i][1]) : n[i]
      for (let k = 0; k < sides; k++) {
        const [c, s] = cs[k]
        const [c2, s2] = cs[k + 1]
        const [A, B, C, D] = [at(a[0] * c, a[0] * s, a[1]), at(a[0] * c2, a[0] * s2, a[1]), at(b[0] * c2, b[0] * s2, b[1]), at(b[0] * c, b[0] * s, b[1])]
        const [NA, NB, NC, ND] = [dir(na[0] * c, na[0] * s, na[1]), dir(na[0] * c2, na[0] * s2, na[1]), dir(nb[0] * c2, nb[0] * s2, nb[1]), dir(nb[0] * c, nb[0] * s, nb[1])]
        if (a[0] > 0) {
          this.put(A, NA)
          this.put(B, NB)
          this.put(C, NC)
        }
        if (b[0] > 0) {
          this.put(A, NA)
          this.put(C, NC)
          this.put(D, ND)
        }
        // An edge line only where the profile turns sharply
        if (!bare && pa < 0 && a[0] > 0) this.lines.push(A, B)
      }
    }
    this.painted(before, paint)
    return this
  }

  /** Every corner, normal, edge and colour where it was put, not centred or turned: for a scene of moving pieces. */
  raw() {
    return { pos: this.pos, nrm: this.nrm, lines: this.lines, paint: this.paint }
  }

  /** The mesh, centred. The longest side runs across the screen and the thinnest faces you, like every part's own frame. `turnedAround`: its far end first. */
  mesh(turnedAround = false): Mesh {
    const box = [0, 1, 2].map((k) => {
      let lo = Infinity
      let hi = -Infinity
      for (const p of this.pos) {
        lo = Math.min(lo, p[k])
        hi = Math.max(hi, p[k])
      }
      return [lo, hi]
    })
    // Rounded, or a circle's own two sides would swap on the last decimal
    const size = box.map(([lo, hi]) => Math.round((hi - lo) * 100) / 100)
    const order = [0, 1, 2].sort((a, b) => size[b] - size[a])
    const flat = (list: Vec3[], move: boolean) => {
      const out = new Float32Array(list.length * 3)
      list.forEach((v, i) => order.forEach((k, j) => (out[i * 3 + j] = (v[k] - (move ? (box[k][0] + box[k][1]) / 2 : 0)) * (turnedAround && !j ? -1 : 1))))
      return out
    }
    return { pos: flat(this.pos, true), nrm: flat(this.nrm, false), lines: flat(this.lines, true), size: order.map((k) => size[k]) as Vec3, under: false, paint: this.paint.length ? this.paint : undefined }
  }
}

export const build = (slabs: Slab[]) => slabs.reduce((s, x) => s.slab(x), new Shape()).mesh()

export const ring = (r: number, n = 72): P2[] => Array.from({ length: n }, (_, i) => [r * Math.cos((i / n) * TAU), r * Math.sin((i / n) * TAU)])
export const hex = (across: number): P2[] => Array.from({ length: 6 }, (_, i) => [(across / Math.sqrt(3)) * Math.cos((i / 6) * TAU), (across / Math.sqrt(3)) * Math.sin((i / 6) * TAU)])
export const hole = (L: P2[]) => L.slice().reverse()

// ---------- Colours of the real things ----------

export const METAL: Paint = { tint: [0.83, 0.845, 0.86], shine: 1 }
export const STEEL: Paint = { tint: [0.66, 0.68, 0.7], shine: 1 }
/** Black anodised aluminium and black oxide steel. Not pure black, so its edges show in dark mode too. */
export const BLACK: Paint = { tint: [0.24, 0.245, 0.26], shine: 0.7 }
export const DARK: Paint = { tint: [0.33, 0.34, 0.36], shine: 0.7 }
export const PLASTIC: Paint = { tint: [0.27, 0.275, 0.285], shine: 0.25 }
export const RUBBER: Paint = { tint: [0.25, 0.25, 0.26], shine: 0.1 }
export const WHITE: Paint = { tint: [0.93, 0.93, 0.91], shine: 0.2 }
export const COPPER: Paint = { tint: [0.8, 0.5, 0.3], shine: 0.8 }
export const BRASS: Paint = { tint: [0.85, 0.7, 0.42], shine: 0.9 }
export const COLOR: Record<string, Tint> = {
  green: [0.38, 0.75, 0.24],
  orange: [0.95, 0.4, 0.2],
  blue: [0.2, 0.36, 0.85],
  red: [0.83, 0.2, 0.2],
  purple: [0.47, 0.32, 0.74],
  white: [0.93, 0.93, 0.91],
  yellow: [0.95, 0.79, 0.2],
  pink: [0.93, 0.5, 0.68],
  gold: [0.85, 0.66, 0.3],
  grey: [0.6, 0.61, 0.63],
  black: [0.25, 0.25, 0.26],
}

// ---------- Outlines ----------

export const polar = (r: number, a: number): P2 => [r * Math.cos(a), r * Math.sin(a)]
export const rect = (x0: number, y0: number, x1: number, y1: number): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
export const shift = (loop: P2[], x: number, y: number): P2[] => loop.map((p) => [p[0] + x, p[1] + y])
export const turn = (loop: P2[], a: number): P2[] => loop.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)])
/** `n` round holes on a circle, ready to cut. */
export const holesOn = (n: number, at: number, r: number, from = 0): P2[][] => Array.from({ length: n }, (_, i) => hole(shift(ring(r, 16), ...polar(at, from + (i / n) * TAU))))
/** How far a hexagon's edge is at this angle. Rounded hex is cut by a circle. */
export const hexAt = (across: number, a: number, rounded = false) => {
  const k = ((a % (TAU / 6)) + TAU / 6) % (TAU / 6)
  const r = across / 2 / Math.cos(k - TAU / 12)
  return rounded ? Math.min(r, across * 0.541) : r
}
export const roundedHex = (across: number): P2[] => Array.from({ length: 72 }, (_, i) => polar(hexAt(across, (i / 72) * TAU, true), (i / 72) * TAU))
/** SplineXS and Kraken: 15 small teeth. */
export const spline = (d: number, teeth = 15): P2[] => Array.from({ length: teeth * 4 }, (_, i) => polar((d / 2) * (i % 4 < 2 ? 1 : 0.86), (i / (teeth * 4)) * TAU))
/** MAXSpline and SplineXL: round, with six wide teeth pointing in. */
export const lobed = (r: number): P2[] =>
  Array.from({ length: 6 }, (_, i) => [[0, 1], [0.14, 1], [0.28, 1], [0.42, 1], [0.56, 1], [0.6, 0.86], [0.78, 0.83], [0.96, 0.86]].map(([k, h]) => polar(r * h, ((i + k) / 6) * TAU))).flat()

/** Rounds the sharp corners of an outline, starting `t` mm before each one. */
export function soften(loop: P2[], t: number): P2[] {
  const N = loop.length
  const step = loop.map((a, i): P2 => [loop[(i + 1) % N][0] - a[0], loop[(i + 1) % N][1] - a[1]])
  const at = [0]
  step.forEach(([x, y], i) => at.push(at[i] + Math.hypot(x, y)))
  const total = at[N]
  const dir = step.map(([x, y]) => norm2(x, y))
  const sharp = (i: number) => dir[i][0] * dir[(i + N - 1) % N][0] + dir[i][1] * dir[(i + N - 1) % N][1] < 0.85
  const corners = at.slice(0, N).filter((_, i) => sharp(i))
  /** The point this far along the outline. */
  const point = (far: number): P2 => {
    const d = (far + total) % total
    let i = 0
    while (i < N - 1 && at[i + 1] <= d) i++
    return [loop[i][0] + dir[i][0] * (d - at[i]), loop[i][1] + dir[i][1] * (d - at[i])]
  }
  // Two roundings may meet halfway, never cross
  const cut = Math.min(t, ...corners.map((c, k) => (k ? c - corners[k - 1] : c + total - corners[corners.length - 1]) * 0.48))
  return loop.flatMap((p, i): P2[] => {
    if (sharp(i)) {
      const [a, b] = [point(at[i] - cut), point(at[i] + cut)]
      return [0, 0.2, 0.4, 0.6, 0.8, 1].map((u): P2 => [0, 1].map((k) => (1 - u) ** 2 * a[k] + 2 * u * (1 - u) * p[k] + u * u * b[k]) as P2)
    }
    const near = Math.min(...corners.map((c) => Math.min(Math.abs(c - at[i]), total - Math.abs(c - at[i]))))
    return near > cut * 1.01 ? [p] : []
  })
}

/** The openings between `n` spokes, from radius a to b. `lean`: how far a spoke swings on its way out. */
export function windows(n: number, a: number, b: number, thick: number, { lean = 0, soft = 0, turned = 0 } = {}): P2[][] {
  const steps = 10
  const side = (i: number, r: number, k: number) => turned + (i / n) * TAU + lean * ((r - a) / (b - a)) + Math.asin(Math.min(0.99, thick / 2 / r)) * k
  // Where the spokes meet before radius a, the opening starts further out
  a = Math.max(a, (thick * n) / TAU / 0.82)
  if (b - a < 1.5) return []
  const mix = (x: number, y: number, k: number) => x + (y - x) * (k / steps)
  return Array.from({ length: n }, (_, i) => {
    const out: P2[] = []
    for (let k = 0; k <= steps; k++) out.push(polar(a, mix(side(i, a, 1), side(i + 1, a, -1), k)))
    for (let k = 1; k <= steps; k++) out.push(polar(mix(a, b, k), side(i + 1, mix(a, b, k), -1)))
    for (let k = 1; k <= steps; k++) out.push(polar(b, mix(side(i + 1, b, -1), side(i, b, 1), k)))
    for (let k = 1; k < steps; k++) out.push(polar(mix(b, a, k), side(i, mix(b, a, k), 1)))
    return soft ? soften(out, soft) : out
  })
}
/** An open ring from one angle to another, its inside any shape. */
export const openRing = (R: number, inside: (a: number) => number, from: number, to: number): P2[] => {
  const n = 64
  const a = (k: number) => from + ((to - from) * k) / n
  return [...Array.from({ length: n + 1 }, (_, k) => polar(R, a(k))), ...Array.from({ length: n + 1 }, (_, k) => polar(inside(a(n - k)), a(n - k)))]
}
/** Long things are drawn shorter than they are, like in the stock drawings. */
export const shown = (long: number, across: number) => Math.min(long, (2.5 + 2.2 * Math.log(1 + long / across)) * across)
