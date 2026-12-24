import earcut from 'earcut'
import type { Face, Vec3 } from '../step/engine'

// A part's stored geometry (its faces and edges, from the STEP) turned into triangles for the 3D
// view. Planes, cylinders and cones come out exact. Other surfaces (fillets around a curve, lofts)
// were stored as their outline only, so they're filled with the smallest skin over that outline.

export interface Mesh {
  /** Three corners per triangle, x y z each, centred on the part. */
  pos: Float32Array
  nrm: Float32Array
  /** Pairs of points: the part's edges, without the seams CAD puts along a cylinder. */
  lines: Float32Array
  size: Vec3
  /** Its pockets and countersinks are on the underside, so it's shown the other way up. */
  under: boolean
  /** Colours of its pieces, in the order their corners come. Missing: all in the part's own material. */
  paint?: { count: number; tint: [number, number, number]; shine: number }[]
}

interface Shape {
  edges: { kind: string; pts: Vec3[]; id?: number }[]
  faces: Face[]
  size: Vec3
}

type P2 = [number, number]
const TAU = Math.PI * 2
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2])
const norm = (a: Vec3): Vec3 => {
  const l = len(a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
/** An angle difference in (-π, π]. */
const wrap = (a: number) => a - TAU * Math.round(a / TAU)

const area2 = (L: P2[]) => {
  let s = 0
  for (let i = 0; i < L.length; i++) {
    const p = L[i]
    const q = L[(i + 1) % L.length]
    s += p[0] * q[1] - q[0] * p[1]
  }
  return s / 2
}

/** A loop without the repeated points where one edge ends and the next starts. */
function clean(L: Vec3[], eps: number) {
  const out: Vec3[] = []
  for (const p of L) if (!out.length || len(sub(p, out[out.length - 1])) > eps) out.push(p)
  while (out.length > 1 && len(sub(out[0], out[out.length - 1])) <= eps) out.pop()
  return out
}

/** Triangles of a flat outline with holes; the biggest loop is the outline. */
function flat(loops: P2[][]) {
  const order = loops.map((_, i) => i).sort((a, b) => Math.abs(area2(loops[b])) - Math.abs(area2(loops[a])))
  const pts: P2[] = []
  const holes: number[] = []
  const from: [number, number][] = []
  for (const [k, i] of order.entries()) {
    if (k) holes.push(pts.length)
    loops[i].forEach((p, j) => {
      pts.push(p)
      from.push([i, j])
    })
  }
  return { pts, from, tri: earcut(pts.flat(), holes) }
}

export function buildMesh(G: Shape): Mesh {
  const pos: number[] = []
  const nrm: number[] = []
  const mid: Vec3 = [G.size[0] / 2, G.size[1] / 2, G.size[2] / 2]
  const eps = Math.max(1e-5, len(G.size) * 1e-7)
  const put = (p: Vec3, n: Vec3) => {
    pos.push(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2])
    nrm.push(n[0], n[1], n[2])
  }
  /** One triangle, turned so its front faces the way its normals point. */
  const tri = (a: Vec3, b: Vec3, c: Vec3, na: Vec3, nb: Vec3, nc: Vec3) => {
    const g = cross(sub(b, a), sub(c, a))
    if (!(len(g) > 0)) return
    if (dot(g, [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]]) < 0) {
      put(a, na)
      put(c, nc)
      put(b, nb)
    } else {
      put(a, na)
      put(b, nb)
      put(c, nc)
    }
  }

  const plane = (f: Face, loops: Vec3[][]) => {
    const { from, tri: T } = flat(loops.map((L) => L.map((p): P2 => [dot(sub(p, f.o), f.x), dot(sub(p, f.o), f.y)])))
    const at = (i: number) => loops[from[i][0]][from[i][1]]
    for (let i = 0; i < T.length; i += 3) tri(at(T[i]), at(T[i + 1]), at(T[i + 2]), f.n, f.n, f.n)
  }

  /** A cylinder or cone, unrolled to angle and height, filled there and rolled back up. */
  const round = (f: Face, loops: Vec3[][]) => {
    const slope = f.kind === 'cone' ? Math.tan(f.half * (Math.abs(f.half) > 6.3 ? Math.PI / 180 : 1)) : 0
    const rAt = (h: number) => f.r + h * slope
    // Each loop as [angle, height], the angle running on past a full turn instead of jumping back
    const rolled = loops.map((L) => {
      const out: P2[] = []
      let a = 0
      for (const p of L) {
        const d = sub(p, f.o)
        const x = dot(d, f.x)
        const y = dot(d, f.y)
        // On the axis (a cone's tip) there is no angle: keep the last one
        if (Math.hypot(x, y) > eps * 10) a = out.length ? a + wrap(Math.atan2(y, x) - a) : Math.atan2(y, x)
        out.push([a, dot(d, f.axis)])
      }
      const first = out[0]
      return { pts: out, turn: Math.round((a + wrap(first[0] - a) - first[0]) / TAU) }
    })
    const belts = rolled.filter((l) => l.turn !== 0).map((l) => (l.turn < 0 ? l.pts.slice().reverse() : l.pts))
    const rest = rolled.filter((l) => l.turn === 0 && l.pts.length > 2).map((l) => l.pts)
    const outline: P2[][] = []
    if (belts.length) {
      const mean = (L: P2[]) => L.reduce((s, p) => s + p[1], 0) / L.length
      belts.sort((a, b) => mean(a) - mean(b))
      const A = belts[0]
      // Cut it open where no hole is in the way
      const spans = rest.map((L) => [Math.min(...L.map((p) => p[0])), Math.max(...L.map((p) => p[0]))])
      const free = (a: number) => spans.every(([lo, hi]) => (((a - lo) % TAU) + TAU) % TAU > hi - lo)
      const cut = Math.max(0, A.findIndex((p) => free(p[0])))
      const open = (L: P2[], i: number, near: number) => {
        const out: P2[] = []
        let a = near + wrap(L[i][0] - near)
        const start = a
        for (let k = 0; k < L.length; k++) {
          const p = L[(i + k) % L.length]
          a += k ? wrap(p[0] - a) : 0
          out.push([a, p[1]])
        }
        out.push([start + TAU, L[i][1]])
        return out
      }
      const a0 = A[cut][0]
      const low = open(A, cut, a0)
      let high: P2[]
      if (belts.length > 1) {
        const B = belts[belts.length - 1]
        let best = 0
        for (let i = 1; i < B.length; i++) if (Math.abs(wrap(B[i][0] - a0)) < Math.abs(wrap(B[best][0] - a0))) best = i
        high = open(B, best, a0)
      } else if (slope) {
        const tip = -f.r / slope
        high = [[a0, tip], [a0 + TAU, tip]]
      } else return
      outline.push([...low, ...high.reverse()])
      for (const L of rest) {
        const c = L.reduce((s, p) => s + p[0], 0) / L.length
        const k = Math.floor((c - a0) / TAU) * TAU
        outline.push(L.map(([a, h]): P2 => [a - k, h]))
      }
    } else {
      rest.sort((a, b) => Math.abs(area2(b)) - Math.abs(area2(a)))
      if (!rest.length) return
      outline.push(rest[0])
      const lo = Math.min(...rest[0].map((p) => p[0]))
      for (const L of rest.slice(1)) {
        const c = L.reduce((s, p) => s + p[0], 0) / L.length
        const k = Math.floor((c - lo) / TAU) * TAU
        outline.push(L.map(([a, h]): P2 => [a - k, h]))
      }
    }
    const R = Math.max(f.r, 1e-6)
    const unrolled = outline.map((L) => L.map(([a, h]): P2 => [a * R, h]))
    const out = f.outward === false ? -1 : 1
    const k = 1 / Math.hypot(1, slope)
    const lift = ([u, h]: P2): [Vec3, Vec3] => {
      const a = u / R
      const c = Math.cos(a)
      const s = Math.sin(a)
      const r = rAt(h)
      const p: Vec3 = [0, 0, 0]
      const n: Vec3 = [0, 0, 0]
      for (let i = 0; i < 3; i++) {
        const d = f.x[i] * c + f.y[i] * s
        p[i] = f.o[i] + f.axis[i] * h + d * r
        n[i] = (d - f.axis[i] * slope) * k * out
      }
      return [p, n]
    }
    // Filled in strips around the axis, so the triangles bend with the surface
    let lo = Infinity
    let hi = -Infinity
    for (const p of unrolled[0]) {
      lo = Math.min(lo, p[0])
      hi = Math.max(hi, p[0])
    }
    const strips = Math.max(1, Math.ceil((hi - lo) / ((TAU / 48) * R) - 0.01))
    for (let s = 0; s < strips; s++) {
      const from = lo + ((hi - lo) * s) / strips
      const to = lo + ((hi - lo) * (s + 1)) / strips
      const cut = unrolled.map((L) => (strips > 1 ? clip(clip(L, from, 1), to, -1) : L)).filter((L, i) => L.length > 2 && (!i || Math.abs(area2(L)) > 1e-12))
      if (!cut.length) continue
      const { pts, tri: T } = flat(cut)
      const v = pts.map(lift)
      for (let i = 0; i < T.length; i += 3) tri(v[T[i]][0], v[T[i + 1]][0], v[T[i + 2]][0], v[T[i]][1], v[T[i + 1]][1], v[T[i + 2]][1])
    }
  }

  /** Any other surface: a skin over its outline, shaded smoothly. */
  const skin = (loops: Vec3[][]) => {
    const T: [Vec3, Vec3, Vec3][] = []
    if (loops.length === 1) T.push(...smallest(loops[0]))
    else if (loops.length === 2) T.push(...stitch(loops[0], loops[1]))
    else {
      // Several holes: laid flat along its average direction
      const big = loops.reduce((a, b) => (span(b) > span(a) ? b : a))
      const n = newell(big)
      const x = norm(Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]))
      const y = cross(n, x)
      const { from, tri: E } = flat(loops.map((L) => L.map((p): P2 => [dot(p, x), dot(p, y)])))
      const at = (i: number) => loops[from[i][0]][from[i][1]]
      for (let i = 0; i < E.length; i += 3) T.push([at(E[i]), at(E[i + 1]), at(E[i + 2])])
    }
    // Neighbours wind the same way, so their normals can be averaged at shared points
    const sum = new Map<Vec3, Vec3>()
    for (const [a, b, c] of T) {
      const g = cross(sub(b, a), sub(c, a))
      for (const p of [a, b, c]) {
        const s = sum.get(p) ?? [0, 0, 0]
        sum.set(p, [s[0] + g[0], s[1] + g[1], s[2] + g[2]])
      }
    }
    for (const [a, b, c] of T) tri(a, b, c, norm(sum.get(a)!), norm(sum.get(b)!), norm(sum.get(c)!))
  }

  const seams = new Set<number>()
  for (const f of G.faces) {
    const loops = f.loops.map((L) => clean(L, eps)).filter((L) => L.length > 1)
    const ids = (f.eids as number[] | undefined) ?? []
    if (f.kind !== 'plane') for (const [i, id] of ids.entries()) if (ids.indexOf(id) !== i) seams.add(id)
    if (!loops.length) continue
    if (f.kind === 'plane') plane(f, loops.filter((L) => L.length > 2))
    else if (f.kind === 'cyl' || f.kind === 'cone') round(f, loops)
    else skin(loops.filter((L) => L.length > 2))
  }

  const lines: number[] = []
  for (const e of G.edges) {
    if (e.id != null && seams.has(e.id)) continue
    for (let i = 1; i < e.pts.length; i++)
      for (const p of [e.pts[i - 1], e.pts[i]]) lines.push(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2])
  }
  // The face with more edges on it is the one worth seeing (a pocket's floor is on neither)
  let above = 0
  let below = 0
  for (let i = 0; i < lines.length; i += 6) {
    const z = (lines[i + 2] + lines[i + 5]) / 2 / (G.size[2] || 1)
    const l = Math.hypot(lines[i + 3] - lines[i], lines[i + 4] - lines[i + 1])
    if (z > 0.4) above += l
    else if (z < -0.4) below += l
  }
  return { under: below > above * 1.02, pos: new Float32Array(pos), nrm: new Float32Array(nrm), lines: new Float32Array(lines), size: G.size }
}

/** The part of a polygon right (1) or left (-1) of x. */
function clip(L: P2[], x: number, side: 1 | -1) {
  const out: P2[] = []
  for (let i = 0; i < L.length; i++) {
    const p = L[i]
    const q = L[(i + 1) % L.length]
    const a = (p[0] - x) * side
    const b = (q[0] - x) * side
    if (a >= 0) out.push(p)
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) out.push([x, p[1] + ((q[1] - p[1]) * a) / (a - b)])
  }
  return out
}

const span = (L: Vec3[]) => {
  const n = newellRaw(L)
  return len(n)
}
function newellRaw(L: Vec3[]): Vec3 {
  let n: Vec3 = [0, 0, 0]
  for (let i = 1; i + 1 < L.length; i++) {
    const c = cross(sub(L[i], L[0]), sub(L[i + 1], L[0]))
    n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]]
  }
  return n
}
const newell = (L: Vec3[]) => norm(newellRaw(L))

/** At most `max` points, evenly picked. */
const thin = (L: Vec3[], max: number) => (L.length <= max ? L : Array.from({ length: max }, (_, i) => L[Math.floor((i * L.length) / max)]))

/** The skin with the least area over one closed outline (Barequet and Sharir). */
function smallest(loop: Vec3[]): [Vec3, Vec3, Vec3][] {
  const L = thin(loop, 130)
  const n = L.length
  if (n < 3) return []
  const cost = new Float64Array(n * n)
  const pick = new Int16Array(n * n)
  for (let d = 2; d < n; d++)
    for (let i = 0; i + d < n; i++) {
      const k = i + d
      let best = Infinity
      for (let m = i + 1; m < k; m++) {
        const c = cost[i * n + m] + cost[m * n + k] + len(cross(sub(L[m], L[i]), sub(L[k], L[i])))
        if (c < best) {
          best = c
          pick[i * n + k] = m
        }
      }
      cost[i * n + k] = best
    }
  const out: [Vec3, Vec3, Vec3][] = []
  const todo: [number, number][] = [[0, n - 1]]
  while (todo.length) {
    const [i, k] = todo.pop()!
    if (k - i < 2) continue
    const m = pick[i * n + k]
    out.push([L[i], L[m], L[k]])
    todo.push([i, m], [m, k])
  }
  return out
}

/** A band between two closed outlines, like the round edge at the end of a shaft. */
function stitch(A: Vec3[], B0: Vec3[]): [Vec3, Vec3, Vec3][] {
  // Both the same way round, starting next to each other
  let B = dot(newellRaw(A), newellRaw(B0)) < 0 ? B0.slice().reverse() : B0
  let s = 0
  for (let i = 1; i < B.length; i++) if (len(sub(B[i], A[0])) < len(sub(B[s], A[0]))) s = i
  B = [...B.slice(s), ...B.slice(0, s)]
  const out: [Vec3, Vec3, Vec3][] = []
  let i = 0
  let j = 0
  while (i < A.length || j < B.length) {
    const a = A[i % A.length]
    const b = B[j % B.length]
    const a2 = A[(i + 1) % A.length]
    const b2 = B[(j + 1) % B.length]
    if (j >= B.length || (i < A.length && len(sub(a2, b)) <= len(sub(b2, a)))) {
      out.push([a, a2, b])
      i++
    } else {
      out.push([a, b2, b])
      j++
    }
  }
  return out
}
