import earcut from 'earcut'
import type { Bearing } from '../bearings'
import type { ShelfKind, Specs } from '../shelf'
import type { Piece } from '../stock'
import { section, shownLength } from '../stockDraw'
import type { Vec3 } from '../step/engine'
import type { Mesh } from './mesh'

// Stock in 3D, built from the sizes that were typed in: a profile pushed out along its length.
// Bearings and toothed parts are a few of those, one inside the other.

type P2 = [number, number]
interface Slab {
  /** Counter-clockwise outside, clockwise holes, in mm around the centre. */
  outer: P2[]
  holes: P2[][]
  from: number
  to: number
}

const TAU = Math.PI * 2
/** Drawn as one smooth surface when neighbouring sides turn less than this. */
const SMOOTH = Math.cos(0.3)

function build(slabs: Slab[]): Mesh {
  const all = slabs.flatMap((s) => s.outer)
  const range = (v: number[]): P2 => [Math.min(...v), Math.max(...v)]
  const box = [range(all.map((p) => p[0])), range(all.map((p) => p[1])), range(slabs.flatMap((s) => [s.from, s.to]))]
  // The longest side runs across the screen and the thinnest faces you, like every part's own frame
  const order = [0, 1, 2].sort((a, b) => box[b][1] - box[b][0] - (box[a][1] - box[a][0]))
  const at = (u: number, v: number, w: number): Vec3 => order.map((k) => [u, v, w][k] - (box[k][0] + box[k][1]) / 2) as Vec3
  const dir = (u: number, v: number, w: number): Vec3 => order.map((k) => [u, v, w][k]) as Vec3

  const pos: number[] = []
  const nrm: number[] = []
  const lines: number[] = []
  const put = (p: Vec3, n: Vec3) => {
    pos.push(...p)
    nrm.push(...n)
  }
  for (const { outer, holes, from, to } of slabs) {
    for (const loop of [outer, ...holes]) {
      const N = loop.length
      const n = loop.map((a, i): P2 => {
        const b = loop[(i + 1) % N]
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]
      })
      const soft = n.map((m, i) => m[0] * n[(i + N - 1) % N][0] + m[1] * n[(i + N - 1) % N][1] > SMOOTH)
      const mean = (a: P2, b: P2): P2 => {
        const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1
        return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]
      }
      for (let i = 0; i < N; i++) {
        const a = loop[i]
        const j = (i + 1) % N
        const b = loop[j]
        const na = soft[i] ? mean(n[(i + N - 1) % N], n[i]) : n[i]
        const nb = soft[j] ? mean(n[i], n[j]) : n[i]
        const [A, B, C, D] = [at(...a, from), at(...b, from), at(...b, to), at(...a, to)]
        const [Na, Nb] = [dir(...na, 0), dir(...nb, 0)]
        put(A, Na)
        put(B, Nb)
        put(C, Nb)
        put(A, Na)
        put(C, Nb)
        put(D, Na)
        lines.push(...A, ...B, ...D, ...C)
        if (!soft[i]) lines.push(...A, ...D)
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
    for (const [w, n] of [[from, dir(0, 0, -1)], [to, dir(0, 0, 1)]] as const) for (const i of tri) put(at(...pts[i], w), n)
  }
  const size = order.map((k) => box[k][1] - box[k][0]) as Vec3
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), lines: new Float32Array(lines), size, under: false }
}

const ring = (r: number, n = 72): P2[] => Array.from({ length: n }, (_, i) => [r * Math.cos((i / n) * TAU), r * Math.sin((i / n) * TAU)])
const hex = (across: number): P2[] => Array.from({ length: 6 }, (_, i) => [(across / Math.sqrt(3)) * Math.cos((i / 6) * TAU), (across / Math.sqrt(3)) * Math.sin((i / 6) * TAU)])
const hole = (L: P2[]) => L.slice().reverse()

/** A bar, tube or plate. Long bars are shorter than true scale, like their drawing. */
export function pieceSolid(p: Piece): Mesh {
  const { outer, holes } = section(p)
  return build([{ outer, holes, from: 0, to: p.kind === 'flat' ? p.length : shownLength(p, outer) }])
}

type BearingSize = Pick<Bearing, 'bore' | 'od' | 'width' | 'flanged' | 'flange_od' | 'flange_width' | 'hex'>
export function bearingSolid(b: BearingSize): Mesh {
  const R = b.od / 2
  const r = b.bore / 2
  // Sizes nobody typed get typical ones, the same as in the drawing
  const w = b.width && b.width > 0 ? b.width : Math.max(b.od * 0.28, 3)
  const bore = b.hex ? hex(b.bore) : ring(r)
  const reach = b.hex ? b.bore / Math.sqrt(3) : r
  const inner = Math.max(r + (R - r) * 0.3, reach + (R - reach) * 0.15)
  const outer = Math.max(R - (R - r) * 0.3, inner + (R - inner) * 0.4)
  const slabs: Slab[] = [
    { outer: ring(R), holes: [hole(ring(outer))], from: 0, to: w },
    { outer: ring(outer), holes: [hole(ring(inner))], from: w * 0.08, to: w * 0.92 },
    { outer: ring(inner), holes: [hole(bore)], from: 0, to: w },
  ]
  if (b.flanged) {
    const F = Math.max(b.flange_od ?? b.od * 1.1, R * 2.04) / 2
    slabs.push({ outer: ring(F), holes: [hole(ring(R))], from: 0, to: Math.min(b.flange_width && b.flange_width > 0 ? b.flange_width : w * 0.2, w * 0.6) })
  }
  return build(slabs)
}

/** Millimetres in "9mm", "15 mm", `1/2"`, `1"` or "0.875 in". */
function mm(text: string | undefined): number | null {
  const m = text?.match(/(?:(\d+)[ -])?(\d+)\/(\d+)|(\d*\.?\d+)/)
  if (!m) return null
  const n = m[3] ? Number(m[1] ?? 0) + Number(m[2]) / Number(m[3]) : Number(m[4])
  return n > 0 ? (/mm/i.test(text!) ? n : n * 25.4) : null
}

/** How far apart the teeth are, along the pitch circle. */
const PITCH: [RegExp, number][] = [
  [/35/, 9.525],
  [/25/, 6.35],
  [/GT2|3 ?mm/i, 3],
  [/5 ?mm/i, 5],
]

/** Pulleys, sprockets, gears and pinions with a known tooth count. The rest have only a name and a photo. */
export const hasShelfSolid = (kind: ShelfKind, s: Specs) => !!s.teeth && ['pulley', 'sprocket', 'gear', 'pinion'].includes(kind)

export function shelfSolid(kind: ShelfKind, s: Specs): Mesh {
  const teeth = Math.max(8, s.teeth ?? 24)
  const step = (kind === 'gear' || kind === 'pinion' ? null : PITCH.find(([re]) => re.test(s.pitch ?? ''))?.[1]) ?? (kind === 'sprocket' ? 6.35 : kind === 'pulley' ? 5 : (25.4 / 20) * Math.PI)
  const R = (teeth * step) / TAU
  const [out, deep] = kind === 'pulley' ? [0, step * 0.4] : [step * 0.3, step * 0.38]
  const rim = Array.from({ length: teeth }, (_, i) => [0, 0.2, 0.55, 0.75].map((k, j): P2 => {
    const a = ((i + k) / teeth) * TAU
    const r = j === 1 || j === 2 ? R + out : R - deep
    return [r * Math.cos(a), r * Math.sin(a)]
  })).flat()
  const across = Math.min(mm(s.bore) ?? 12.7, (R - deep) * 1.3)
  const bore = /hex|hxl/i.test(s.bore ?? '') ? hex(across) : ring(across / 2)
  const w = mm(s.width) ?? (kind === 'sprocket' ? 3 : kind === 'pulley' ? 9 : 12.7)
  const slabs: Slab[] = [{ outer: rim, holes: [hole(bore)], from: 0, to: w }]
  if (kind === 'pulley') for (const from of [-1.2, w]) slabs.push({ outer: ring(R + step * 0.35), holes: [hole(bore)], from, to: from + 1.2 })
  return build(slabs)
}
