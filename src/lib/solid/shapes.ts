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

  slab({ outer, holes, from, to, fine }: Slab, paint?: Paint, place?: Place) {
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

  /** A profile of [radius, height] points, spun around z. `closed` joins its ends, for a ring. */
  spin(profile: P2[], paint?: Paint, { place, closed = false, sides = 56 }: { place?: Place; closed?: boolean; sides?: number } = {}) {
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
        if (pa < 0 && a[0] > 0) this.lines.push(A, B)
      }
    }
    this.painted(before, paint)
    return this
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
