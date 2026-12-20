import { projectView, VIEWS, type Edge, type Face, type Framed, type Vec3 } from './engine'

// Plate profile for the CNC (Estlcam), in mm, looking down the plate's thin axis (Z).
//
// What the CNC cuts through is the part's outline seen from above plus the holes that go all the
// way. That's the union of the part's flat faces that face up or down (top, bottom, pocket floors),
// so an edge of one of those faces is a cut line exactly when there's material on one side of it,
// seen from above, and none on the other. That rule drops what used to come along with the old
// projected view: chamfer and countersink rings, pocket outlines mixed in with cut lines, and the
// top and bottom copies of every hole.
//
// Layers: CUT is the through profile. A blind pocket or counterbore goes on POCKET_<depth>, and
// POCKET_BACK_<depth> when it's cut from the other side (flip the plate for it). Countersinks and
// chamfers are left out: they're done by hand.
//
// Lines are merged where they overlap or continue each other, arcs on the same circle likewise, and
// every end is welded to its neighbour, so each contour closes exactly. Holes and round edges are true
// CIRCLE and ARC entities. Parts this can't read cleanly (chamfered on both faces, say) fall back to the
// projected view.

type P2 = [number, number]
type Prim = { t: 'line'; a: P2; b: P2 } | { t: 'arc'; c: P2; r: number; a0: number; a1: number } | { t: 'circle'; c: P2; r: number } | { t: 'poly'; pts: P2[] }
type Out = Prim & { layer: string }

const f = (v: number) => v.toFixed(4)
const TAU = Math.PI * 2
const normA = (a: number) => ((a % TAU) + TAU) % TAU
const deg = (a: number) => ((normA(a) * 180) / Math.PI) % 360

interface Flat {
  z: number
  up: boolean
  loops: P2[][]
  bb: [number, number, number, number]
  eids: number[]
}

function inLoops(x: number, y: number, loops: P2[][]) {
  let inside = false
  for (const L of loops) {
    for (let i = 0, j = L.length - 1; i < L.length; j = i++) {
      const [xi, yi] = L[i]
      const [xj, yj] = L[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
  }
  return inside
}
const inFlat = (F: Flat, x: number, y: number) => x >= F.bb[0] && x <= F.bb[2] && y >= F.bb[1] && y <= F.bb[3] && inLoops(x, y, F.loops)

/** Points along a primitive with the direction across it, at the middle of k equal steps. */
function samples(p: Prim, k: number): { p: P2; n: P2 }[] {
  const out: { p: P2; n: P2 }[] = []
  if (p.t === 'line') {
    const dx = p.b[0] - p.a[0]
    const dy = p.b[1] - p.a[1]
    const L = Math.hypot(dx, dy) || 1
    for (let i = 0; i < k; i++) {
      const t = (i + 0.5) / k
      out.push({ p: [p.a[0] + dx * t, p.a[1] + dy * t], n: [-dy / L, dx / L] })
    }
  } else if (p.t === 'arc' || p.t === 'circle') {
    const a0 = p.t === 'arc' ? p.a0 : 0
    const span = p.t === 'arc' ? normA(p.a1 - p.a0) || TAU : TAU
    for (let i = 0; i < k; i++) {
      const a = a0 + (span * (i + 0.5)) / k
      out.push({ p: [p.c[0] + p.r * Math.cos(a), p.c[1] + p.r * Math.sin(a)], n: [Math.cos(a), Math.sin(a)] })
    }
  } else {
    // Polylines: one sample per segment is plenty for the few splines a plate has.
    for (let i = 0; i < p.pts.length - 1; i++) {
      const a = p.pts[i]
      const b = p.pts[i + 1]
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      out.push({ p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n: [-(b[1] - a[1]) / L, (b[0] - a[0]) / L] })
    }
  }
  return out
}

const primLen = (p: Prim) =>
  p.t === 'line' ? Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]) : p.t === 'arc' ? p.r * (normA(p.a1 - p.a0) || TAU) : p.t === 'circle' ? p.r * TAU : p.pts.length

/** The part of a primitive between fractions t0 and t1 of its length (polylines by segment). */
function piece(p: Prim, t0: number, t1: number): Prim {
  if (t0 <= 0 && t1 >= 1) return p
  if (p.t === 'line') {
    const at = (t: number): P2 => [p.a[0] + (p.b[0] - p.a[0]) * t, p.a[1] + (p.b[1] - p.a[1]) * t]
    return { t: 'line', a: at(t0), b: at(t1) }
  }
  if (p.t === 'arc' || p.t === 'circle') {
    const a0 = p.t === 'arc' ? p.a0 : 0
    const span = p.t === 'arc' ? normA(p.a1 - p.a0) || TAU : TAU
    return { t: 'arc', c: p.c, r: p.r, a0: normA(a0 + span * t0), a1: normA(a0 + span * t1) }
  }
  const n = p.pts.length - 1
  return { t: 'poly', pts: p.pts.slice(Math.round(t0 * n), Math.round(t1 * n) + 1) }
}

/**
 * A circle edge's ends as a counterclockwise arc, in radians. The edge's points run either way round
 * (the STEP reader reverses them when the edge runs against its curve), so the middle point says
 * which side of the circle the arc is on; the axis alone gets it backwards about half the time.
 */
function arcEnds(c: P2 | Vec3, pts: Vec3[]): [number, number] {
  const ang = (q: Vec3) => normA(Math.atan2(q[1] - c[1], q[0] - c[0]))
  const s = ang(pts[0])
  const t = ang(pts[pts.length - 1])
  const m = ang(pts[Math.floor(pts.length / 2)])
  return normA(m - s) <= normA(t - s) ? [s, t] : [t, s]
}

/** An edge as a 2D primitive, when it lies flat (constant Z). */
function toPrim(e: Edge): Prim | null {
  const pts = e.pts
  if (!pts.length) return null
  const z0 = pts[0][2]
  if (pts.some((q) => Math.abs(q[2] - z0) > 1e-3)) return null
  const p2 = (q: Vec3): P2 => [q[0], q[1]]
  if (e.kind === 'circle' && e.center && e.axis && e.radius) {
    if (Math.abs(Math.abs(e.axis[2]) - 1) > 1e-3) return null
    const c = p2(e.center)
    if (e.full) return { t: 'circle', c, r: e.radius }
    const [a0, a1] = arcEnds(c, pts)
    return { t: 'arc', c, r: e.radius, a0, a1 }
  }
  if (e.kind === 'line' || pts.length === 2) return { t: 'line', a: p2(pts[0]), b: p2(pts[pts.length - 1]) }
  return { t: 'poly', pts: pts.map(p2) }
}

/** Joins overlapping and continuing lines, and arcs on the same circle; drops exact repeats. */
function merge(prims: Out[]): Out[] {
  const out: Out[] = []
  const lines = new Map<string, { layer: string; d: P2; o: P2; iv: [number, number][] }>()
  const arcs = new Map<string, { layer: string; c: P2; r: number; iv: [number, number][] }>()
  const polys = new Set<string>()
  const q = (v: number, s = 200) => Math.round(v * s)
  for (const p of prims) {
    if (p.t === 'line') {
      let dx = p.b[0] - p.a[0]
      let dy = p.b[1] - p.a[1]
      const L = Math.hypot(dx, dy)
      if (L < 1e-6) continue
      dx /= L
      dy /= L
      // One direction per line, so a reversed copy lands in the same group.
      if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0)) {
        dx = -dx
        dy = -dy
      }
      const off = -dy * p.a[0] + dx * p.a[1]
      const key = `${p.layer}|${q(dx, 1e5)}|${q(dy, 1e5)}|${q(off)}`
      const g = lines.get(key) ?? { layer: p.layer, d: [dx, dy] as P2, o: [-dy * off, dx * off] as P2, iv: [] }
      const ta = (p.a[0] - g.o[0]) * dx + (p.a[1] - g.o[1]) * dy
      const tb = (p.b[0] - g.o[0]) * dx + (p.b[1] - g.o[1]) * dy
      g.iv.push([Math.min(ta, tb), Math.max(ta, tb)])
      lines.set(key, g)
    } else if (p.t === 'arc' || p.t === 'circle') {
      const key = `${p.layer}|${q(p.c[0])}|${q(p.c[1])}|${q(p.r)}`
      const g = arcs.get(key) ?? { layer: p.layer, c: p.c, r: p.r, iv: [] }
      if (p.t === 'circle') g.iv.push([0, TAU])
      else {
        const a0 = normA(p.a0)
        let a1 = normA(p.a1)
        if (a1 <= a0 + 1e-9) a1 += TAU
        g.iv.push([a0, a1])
      }
      arcs.set(key, g)
    } else {
      const k1 = p.pts.map((v) => `${q(v[0])},${q(v[1])}`).join(';')
      const k2 = p.pts.slice().reverse().map((v) => `${q(v[0])},${q(v[1])}`).join(';')
      if (polys.has(k1) || polys.has(k2)) continue
      polys.add(k1)
      out.push(p)
    }
  }
  const tol = 0.005
  for (const g of lines.values()) {
    g.iv.sort((a, b) => a[0] - b[0])
    let cur: [number, number] | null = null
    const emit = (iv: [number, number]) => {
      if (iv[1] - iv[0] < 1e-4) return
      const at = (t: number): P2 => [g.o[0] + g.d[0] * t, g.o[1] + g.d[1] * t]
      out.push({ t: 'line', a: at(iv[0]), b: at(iv[1]), layer: g.layer })
    }
    for (const iv of g.iv) {
      if (cur && iv[0] <= cur[1] + tol) cur[1] = Math.max(cur[1], iv[1])
      else {
        if (cur) emit(cur)
        cur = [iv[0], iv[1]]
      }
    }
    if (cur) emit(cur)
  }
  for (const g of arcs.values()) {
    // Unroll past a full turn so a pair like 350°–10° joins with 10°–90°.
    const iv = g.iv.flatMap(([a, b]) => [[a, b] as [number, number], [a + TAU, b + TAU] as [number, number]]).sort((a, b) => a[0] - b[0])
    const tolA = tol / g.r
    const joined: [number, number][] = []
    for (const v of iv) {
      const last = joined[joined.length - 1]
      if (last && v[0] <= last[1] + tolA) last[1] = Math.max(last[1], v[1])
      else joined.push([v[0], v[1]])
    }
    if (joined.some(([a, b]) => b - a >= TAU - tolA)) {
      out.push({ t: 'circle', c: g.c, r: g.r, layer: g.layer })
      continue
    }
    // Keep the copies that start in the first turn; anything later is a repeat.
    for (const [a, b] of joined) if (a < TAU - 1e-9 && b - a > 1e-6) out.push({ t: 'arc', c: g.c, r: g.r, a0: normA(a), a1: normA(b), layer: g.layer })
  }
  return out
}

/** Moves line and polyline ends onto the nearest arc end or other line end, so contours close exactly. */
function weld(prims: Out[]) {
  const nodes: P2[] = []
  const tol = 0.02
  const grid = new Map<string, number[]>()
  const cell = (p: P2) => `${Math.floor(p[0] / tol)},${Math.floor(p[1] / tol)}`
  const add = (p: P2) => {
    const k = cell(p)
    const list = grid.get(k) ?? []
    list.push(nodes.length)
    grid.set(k, list)
    nodes.push(p)
  }
  const snap = (p: P2): P2 => {
    const cx = Math.floor(p[0] / tol)
    const cy = Math.floor(p[1] / tol)
    let best: P2 | null = null
    let bd = tol
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const k of grid.get(`${cx + i},${cy + j}`) ?? []) {
          const d = Math.hypot(nodes[k][0] - p[0], nodes[k][1] - p[1])
          if (d < bd) {
            bd = d
            best = nodes[k]
          }
        }
    if (best) return best
    add(p)
    return p
  }
  // Arc ends are exact (centre, radius, angle), so they're the anchors.
  for (const p of prims) if (p.t === 'arc') for (const a of [p.a0, p.a1]) add([p.c[0] + p.r * Math.cos(a), p.c[1] + p.r * Math.sin(a)])
  for (const p of prims) {
    if (p.t === 'line') {
      p.a = snap(p.a)
      p.b = snap(p.b)
    } else if (p.t === 'poly' && p.pts.length) {
      p.pts[0] = snap(p.pts[0])
      p.pts[p.pts.length - 1] = snap(p.pts[p.pts.length - 1])
    }
  }
}

const mm = (v: number) => String(+v.toFixed(2)).replace('.', '_')

/** The cut and pocket lines of a plate part, or null when its faces can't be read that way. */
export function plateProfile(G: Framed): Out[] | null {
  const T = G.size[2]
  const flats: Flat[] = []
  for (const fc of G.faces as Face[]) {
    if (fc.kind !== 'plane' || !fc.n || Math.abs(Math.abs(fc.n[2]) - 1) > 1e-4) continue
    const loops = fc.loops.map((L) => L.map((v) => [v[0], v[1]] as P2)).filter((L) => L.length >= 3)
    if (!loops.length) continue
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    for (const L of loops)
      for (const [x, y] of L) {
        x0 = Math.min(x0, x)
        y0 = Math.min(y0, y)
        x1 = Math.max(x1, x)
        y1 = Math.max(y1, y)
      }
    flats.push({ z: fc.o[2], up: fc.n[2] > 0, loops, bb: [x0, y0, x1, y1], eids: (fc.eids as number[] | undefined) ?? [] })
  }
  if (!flats.length) return null
  // The flat faces have to reach the part's full size seen from above, or the outline is on a
  // slanted or rounded wall (chamfered both sides) that this can't see.
  const bx0 = Math.min(...flats.map((F) => F.bb[0]))
  const by0 = Math.min(...flats.map((F) => F.bb[1]))
  const bx1 = Math.max(...flats.map((F) => F.bb[2]))
  const by1 = Math.max(...flats.map((F) => F.bb[3]))
  if (bx0 > 0.05 || by0 > 0.05 || bx1 < G.size[0] - 0.05 || by1 < G.size[1] - 0.05) return null

  const solid = (x: number, y: number) => flats.some((F) => inFlat(F, x, y))
  const byId = new Map(G.edges.map((e) => [e.id, e]))
  const zTol = Math.max(1e-3, T * 1e-3)

  // Each flat face's own edges. Geometry saved before faces listed their edges falls back to every
  // flat edge, owned by whichever flat face sits at its height.
  const pairs: { F: Flat; e: Edge }[] = []
  if (flats.every((F) => F.eids.length)) {
    for (const F of flats) for (const id of F.eids) {
      const e = byId.get(id)
      if (e) pairs.push({ F, e })
    }
  } else {
    for (const e of G.edges) {
      const z = e.pts[0]?.[2]
      if (z == null) continue
      for (const F of flats) if (Math.abs(F.z - z) <= zTol) pairs.push({ F, e })
    }
  }

  const out: Out[] = []
  const seen = new Set<string>()
  for (const { F, e } of pairs) {
    const key = `${e.id}|${F.z}|${F.up}`
    if (seen.has(key)) continue
    seen.add(key)
    const p = toPrim(e)
    if (!p) continue
    const len = primLen(p)
    if (len < 1e-3) continue
    const k = p.t === 'poly' ? p.pts.length - 1 : Math.max(2, Math.min(200, Math.ceil(len / 1.5)))
    // Far enough off the line to clear the faces' tessellated circles (96 points a turn).
    const eps = p.t === 'arc' || p.t === 'circle' ? Math.max(0.3, 1.5 * p.r * (1 - Math.cos(Math.PI / 96))) : 0.3
    const what = samples(p, k).map(({ p: s, n }) => {
      const L: P2 = [s[0] + n[0] * eps, s[1] + n[1] * eps]
      const R: P2 = [s[0] - n[0] * eps, s[1] - n[1] * eps]
      const sL = solid(L[0], L[1])
      const sR = solid(R[0], R[1])
      if (sL !== sR) return 'CUT'
      if (!sL) return ''
      // Both sides have material: a pocket edge when this face stops here and, on the open side, the
      // next flat face down (or up, for the back) is a floor partway through the plate.
      const inL = inFlat(F, L[0], L[1])
      if (inL === inFlat(F, R[0], R[1])) return ''
      const q = inL ? R : L
      let floor: number | null = null
      for (const G2 of flats) {
        if (G2.up !== F.up || !inFlat(G2, q[0], q[1])) continue
        if (F.up ? G2.z < F.z - zTol && (floor == null || G2.z > floor) : G2.z > F.z + zTol && (floor == null || G2.z < floor)) floor = G2.z
      }
      // A floor at the far face is the bottom of a countersink or chamfer, not a pocket.
      if (floor == null || floor <= zTol || floor >= T - zTol) return ''
      return `${F.up ? 'POCKET' : 'POCKET_BACK'}_${mm(Math.abs(F.z - floor))}mm`
    })
    // Runs of the same verdict become pieces of the edge.
    let i = 0
    while (i < k) {
      let j = i
      while (j + 1 < k && what[j + 1] === what[i]) j++
      if (what[i]) out.push({ ...piece(p, i / k, (j + 1) / k), layer: what[i] } as Out)
      i = j + 1
    }
  }
  if (!out.some((p) => p.layer === 'CUT')) return null
  const merged = merge(out)
  weld(merged)
  // All pockets on the far side: look from that side instead (a mirror image), so the plate goes on
  // the machine pockets up and nothing needs flipping halfway.
  if (merged.some((p) => p.layer.startsWith('POCKET_BACK')) && !merged.some((p) => /^POCKET_\d/.test(p.layer))) {
    const W = G.size[0]
    const mx = (v: P2): P2 => [W - v[0], v[1]]
    for (const p of merged) {
      p.layer = p.layer.replace('POCKET_BACK_', 'POCKET_')
      if (p.t === 'line') {
        p.a = mx(p.a)
        p.b = mx(p.b)
      } else if (p.t === 'circle') p.c = mx(p.c)
      else if (p.t === 'arc') {
        const [a0, a1] = [p.a0, p.a1]
        p.c = mx(p.c)
        p.a0 = normA(Math.PI - a1)
        p.a1 = normA(Math.PI - a0)
      } else p.pts = p.pts.map(mx)
    }
  }
  return merged
}

function entities(prims: Out[]): string[] {
  const out: string[] = []
  // Cut lines first, then pockets by name.
  const order = prims.slice().sort((a, b) => (a.layer === 'CUT' ? -1 : b.layer === 'CUT' ? 1 : a.layer.localeCompare(b.layer)))
  for (const p of order) {
    const L = p.layer
    if (p.t === 'line') out.push('0', 'LINE', '8', L, '10', f(p.a[0]), '20', f(p.a[1]), '30', '0', '11', f(p.b[0]), '21', f(p.b[1]), '31', '0')
    else if (p.t === 'circle') out.push('0', 'CIRCLE', '8', L, '10', f(p.c[0]), '20', f(p.c[1]), '30', '0', '40', f(p.r))
    else if (p.t === 'arc') out.push('0', 'ARC', '8', L, '10', f(p.c[0]), '20', f(p.c[1]), '30', '0', '40', f(p.r), '50', deg(p.a0).toFixed(4), '51', deg(p.a1).toFixed(4))
    else for (let i = 0; i < p.pts.length - 1; i++) out.push('0', 'LINE', '8', L, '10', f(p.pts[i][0]), '20', f(p.pts[i][1]), '30', '0', '11', f(p.pts[i + 1][0]), '21', f(p.pts[i + 1][1]), '31', '0')
  }
  return out
}

const HEAD = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES']
const TAIL = ['0', 'ENDSEC', '0', 'EOF']

export function plateDxf(G: Framed): string {
  let prims: Out[] | null = null
  try {
    prims = plateProfile(G)
  } catch {
    prims = null
  }
  if (!prims) return projectedDxf(G)
  return [...HEAD, ...entities(prims), ...TAIL].join('\n')
}

// ---------- The fallback: every visible edge of the view from above ----------

interface Round {
  x: number
  y: number
  r: number
  full: boolean
  a0: number
  a1: number
}

/** Hidden-line removal splits straight edges into many short pieces; join the ones in line again. */
function straighten(L: [number, number][]): [number, number][] {
  if (L.length < 3) return L
  const out: [number, number][] = [L[0]]
  for (let i = 1; i < L.length - 1; i++) {
    const a = out[out.length - 1]
    const b = L[i]
    const c = L[i + 1]
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1
    if (Math.abs(cross) / len > 1e-4) out.push(b)
  }
  out.push(L[L.length - 1])
  return out
}

/** Used when plateProfile can't read the part: everything visible from above, on layer 0. */
export function projectedDxf(G: Framed): string {
  const rounds: Round[] = []
  const seen = new Set<string>()
  for (const e of G.edges) {
    if (e.kind !== 'circle' || !e.center || !e.axis || !e.radius) continue
    if (Math.abs(Math.abs(e.axis[2]) - 1) > 1e-3) continue
    const [cx, cy] = e.center
    const [r0, r1] = arcEnds(e.center, e.pts)
    const [a0, a1] = [deg(r0), deg(r1)]
    const full = !!e.full
    const key = full ? `c${cx.toFixed(3)},${cy.toFixed(3)},${e.radius.toFixed(3)}` : `a${cx.toFixed(3)},${cy.toFixed(3)},${e.radius.toFixed(3)},${a0.toFixed(2)},${a1.toFixed(2)}`
    if (seen.has(key)) continue
    seen.add(key)
    rounds.push({ x: cx, y: cy, r: e.radius, full, a0, a1 })
  }
  const onRound = (p: [number, number]) => rounds.some((c) => Math.abs(Math.hypot(p[0] - c.x, p[1] - c.y) - c.r) < 0.02)
  const pv = projectView(G, VIEWS.front)
  const out = [...HEAD]
  for (const raw of pv.vis) {
    if (raw.length > 2 && raw.every(onRound)) continue
    const L = straighten(raw)
    for (let i = 0; i < L.length - 1; i++) out.push('0', 'LINE', '8', '0', '10', f(L[i][0]), '20', f(L[i][1]), '30', '0', '11', f(L[i + 1][0]), '21', f(L[i + 1][1]), '31', '0')
  }
  for (const c of rounds) {
    if (c.full) out.push('0', 'CIRCLE', '8', '0', '10', f(c.x), '20', f(c.y), '30', '0', '40', f(c.r))
    else out.push('0', 'ARC', '8', '0', '10', f(c.x), '20', f(c.y), '30', '0', '40', f(c.r), '50', c.a0.toFixed(4), '51', c.a1.toFixed(4))
  }
  out.push(...TAIL)
  return out.join('\n')
}
