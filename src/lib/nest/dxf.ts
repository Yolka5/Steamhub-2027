// DXF in and out for nesting. Reads what Steamhub writes (LINE, ARC, CIRCLE) and what most CAD
// exports (LWPOLYLINE, POLYLINE, SPLINE, ELLIPSE), in mm. Writes the placed plate back as LINE,
// ARC and CIRCLE only, the same entities plateDxf writes, since Estlcam handles them best.

export type P = [number, number]

/** Arcs run counterclockwise from a0 to a1, in degrees, like DXF. */
export type Ent = ({ t: 'line'; a: P; b: P } | { t: 'arc'; c: P; r: number; a0: number; a1: number } | { t: 'circle'; c: P; r: number }) & { layer?: string }

const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => ((((r * 180) / Math.PI) % 360) + 360) % 360

/** Mm per drawing unit, from $INSUNITS. Unset or unknown counts as mm. */
const UNIT_MM: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 }

function pairs(text: string): [number, string][] {
  const lines = text.split(/\r?\n/)
  const out: [number, string][] = []
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim())
    if (!Number.isFinite(code)) {
      // A stray blank line shifts the pairs; step one line and try again.
      i -= 1
      continue
    }
    out.push([code, lines[i + 1].trim()])
  }
  return out
}

/** One bulged polyline segment as an arc, or null when it's straight. */
function bulgeArc(p1: P, p2: P, b: number): Ent | null {
  if (Math.abs(b) < 1e-9) return null
  const dx = p2[0] - p1[0]
  const dy = p2[1] - p1[1]
  const s = (1 / b - b) / 2
  const c: P = [(p1[0] + p2[0]) / 2 - (s * dy) / 2, (p1[1] + p2[1]) / 2 + (s * dx) / 2]
  const r = Math.hypot(p1[0] - c[0], p1[1] - c[1])
  const t1 = deg(Math.atan2(p1[1] - c[1], p1[0] - c[0]))
  const t2 = deg(Math.atan2(p2[1] - c[1], p2[0] - c[0]))
  return b > 0 ? { t: 'arc', c, r, a0: t1, a1: t2 } : { t: 'arc', c, r, a0: t2, a1: t1 }
}

function polyEnts(pts: P[], bulges: number[], closed: boolean, out: Ent[]) {
  const n = pts.length
  const segs = closed ? n : n - 1
  for (let i = 0; i < segs; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % n]
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) continue
    out.push(bulgeArc(a, b, bulges[i] ?? 0) ?? { t: 'line', a, b })
  }
}

/** A B-spline (rational when it has weights) as points, by de Boor. */
function splinePts(deg_: number, knots: number[], ctrl: P[], w: number[]): P[] {
  const n = ctrl.length
  if (n < 2 || knots.length !== n + deg_ + 1) return ctrl
  const u0 = knots[deg_]
  const u1 = knots[n]
  const steps = Math.max(16, n * 8)
  const out: P[] = []
  for (let s = 0; s <= steps; s++) {
    const u = s === steps ? u1 - 1e-9 * (u1 - u0) : u0 + ((u1 - u0) * s) / steps
    let k = deg_
    while (k < n - 1 && u >= knots[k + 1]) k++
    const d = []
    for (let j = 0; j <= deg_; j++) {
      const i = k - deg_ + j
      const wi = w[i] ?? 1
      d.push([ctrl[i][0] * wi, ctrl[i][1] * wi, wi])
    }
    for (let r = 1; r <= deg_; r++) {
      for (let j = deg_; j >= r; j--) {
        const i = k - deg_ + j
        const den = knots[i + deg_ - r + 1] - knots[i]
        const a = den === 0 ? 0 : (u - knots[i]) / den
        for (let q = 0; q < 3; q++) d[j][q] = (1 - a) * d[j - 1][q] + a * d[j][q]
      }
    }
    out.push([d[deg_][0] / d[deg_][2], d[deg_][1] / d[deg_][2]])
  }
  return out
}

/** Parses the ENTITIES section into lines, arcs and circles in mm. Blocks (INSERT) are not expanded. */
export function parseDxf(text: string): { ents: Ent[]; skipped: string[] } {
  const P = pairs(text)
  let scale = 1
  for (let i = 0; i < P.length - 2; i++) {
    if (P[i][0] === 9 && P[i][1] === '$INSUNITS') {
      scale = UNIT_MM[Number(P[i + 1][1])] ?? 1
      break
    }
  }
  const ents: Ent[] = []
  const skipped = new Set<string>()
  let i = P.findIndex((p, k) => p[0] === 2 && p[1] === 'ENTITIES' && P[k - 1]?.[1] === 'SECTION')
  if (i < 0) return { ents, skipped: [] }
  i++
  // Each entity: its type, then its group codes until the next 0.
  let poly: { pts: P[]; bul: number[]; closed: boolean; layer?: string } | null = null
  while (i < P.length) {
    const [code, type] = P[i]
    if (code !== 0) {
      i++
      continue
    }
    if (type === 'ENDSEC') break
    const g: [number, string][] = []
    i++
    while (i < P.length && P[i][0] !== 0) g.push(P[i++])
    const num = (c: number, d = 0) => {
      const f = g.find((x) => x[0] === c)
      return f ? Number(f[1]) : d
    }
    const all = (c: number) => g.filter((x) => x[0] === c).map((x) => Number(x[1]))
    const layer: string | undefined = g.find((x) => x[0] === 8)?.[1] ?? (type === 'VERTEX' || type === 'SEQEND' ? (poly as { layer?: string } | null)?.layer : undefined)
    const from = ents.length
    switch (type) {
      case 'LINE':
        ents.push({ t: 'line', a: [num(10), num(20)], b: [num(11), num(21)] })
        break
      case 'CIRCLE':
        ents.push({ t: 'circle', c: [num(10), num(20)], r: num(40) })
        break
      case 'ARC':
        ents.push({ t: 'arc', c: [num(10), num(20)], r: num(40), a0: num(50), a1: num(51) })
        break
      case 'LWPOLYLINE': {
        // Bulge (42) belongs to the vertex before it, so walk the codes in order.
        const pts: P[] = []
        const bul: number[] = []
        for (const [c, v] of g) {
          if (c === 10) {
            pts.push([Number(v), 0])
            bul.push(0)
          } else if (c === 20 && pts.length) pts[pts.length - 1][1] = Number(v)
          else if (c === 42 && bul.length) bul[bul.length - 1] = Number(v)
        }
        polyEnts(pts, bul, (num(70) & 1) === 1, ents)
        break
      }
      case 'POLYLINE':
        poly = { pts: [], bul: [], closed: (num(70) & 1) === 1, layer }
        break
      case 'VERTEX':
        if (poly) {
          poly.pts.push([num(10), num(20)])
          poly.bul.push(num(42))
        }
        break
      case 'SEQEND':
        if (poly) polyEnts(poly.pts, poly.bul, poly.closed, ents)
        poly = null
        break
      case 'SPLINE': {
        const fx = all(11)
        const fy = all(21)
        const cx = all(10)
        const cy = all(20)
        const pts = cx.length >= 2 ? splinePts(num(71, 3), all(40), cx.map((x, k) => [x, cy[k]] as P), all(41)) : fx.map((x, k) => [x, fy[k]] as P)
        polyEnts(pts, [], (num(70) & 1) === 1, ents)
        break
      }
      case 'ELLIPSE': {
        const c: P = [num(10), num(20)]
        const mx = num(11)
        const my = num(21)
        const ratio = num(40, 1)
        const t0 = num(41, 0)
        let t1 = num(42, Math.PI * 2)
        if (t1 <= t0) t1 += Math.PI * 2
        const pts: P[] = []
        const steps = Math.max(12, Math.ceil(((t1 - t0) / (Math.PI * 2)) * 72))
        for (let s = 0; s <= steps; s++) {
          const t = t0 + ((t1 - t0) * s) / steps
          const ct = Math.cos(t)
          const st = Math.sin(t) * ratio
          pts.push([c[0] + mx * ct - my * st, c[1] + my * ct + mx * st])
        }
        polyEnts(pts, [], false, ents)
        break
      }
      case 'POINT':
      case 'TEXT':
      case 'MTEXT':
      case 'DIMENSION':
      case 'HATCH':
        break
      default:
        skipped.add(type)
    }
    if (layer) for (let k = from; k < ents.length; k++) ents[k].layer = layer
  }
  if (scale !== 1) for (const e of ents) scaleEnt(e, scale)
  return { ents, skipped: [...skipped] }
}

function scaleEnt(e: Ent, s: number) {
  if (e.t === 'line') {
    e.a = [e.a[0] * s, e.a[1] * s]
    e.b = [e.b[0] * s, e.b[1] * s]
  } else {
    e.c = [e.c[0] * s, e.c[1] * s]
    e.r *= s
  }
}

/** Points along an entity, close enough to the true curve for nesting (0.05 mm chord error). */
export function tessellate(e: Ent): P[] {
  if (e.t === 'line') return [e.a, e.b]
  let a0 = 0
  let a1 = Math.PI * 2
  if (e.t === 'arc') {
    a0 = rad(e.a0)
    a1 = rad(e.a1)
    while (a1 <= a0) a1 += Math.PI * 2
  }
  const step = e.r > 0.05 ? 2 * Math.acos(Math.max(-1, 1 - 0.05 / e.r)) : Math.PI
  const n = Math.max(e.t === 'circle' ? 12 : 2, Math.ceil((a1 - a0) / Math.min(step, Math.PI / 8)))
  const out: P[] = []
  for (let k = 0; k <= n; k++) {
    const t = a0 + ((a1 - a0) * k) / n
    out.push([e.c[0] + e.r * Math.cos(t), e.c[1] + e.r * Math.sin(t)])
  }
  return out
}

export const polyArea = (L: P[]) => {
  let s = 0
  for (let i = 0, j = L.length - 1; i < L.length; j = i++) s += (L[j][0] - L[i][0]) * (L[j][1] + L[i][1])
  return s / 2
}

function hull(pts: P[]): P[] {
  const s = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (s.length < 3) return s
  const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo: P[] = []
  for (const p of s) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop()
    lo.push(p)
  }
  const up: P[] = []
  for (let k = s.length - 1; k >= 0; k--) {
    const p = s[k]
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop()
    up.push(p)
  }
  return lo.slice(0, -1).concat(up.slice(0, -1))
}

/**
 * The part's outer edge as one polygon, from its entities joined end to end. Holes are left out:
 * a pocket outline looks the same as a through hole in a DXF, so nothing is ever placed inside one.
 * When the edges don't close (a broken export), the convex hull stands in: it wastes a little but
 * never overlaps. `exact` says which one it is.
 */
export function outline(all: Ent[]): { poly: P[]; exact: boolean } | null {
  // Steamhub's DXFs put the through profile on CUT and pockets on their own layers.
  const cut = all.filter((e) => e.layer === 'CUT')
  const ents = cut.length ? cut : all
  const pieces = ents.map(tessellate).filter((L) => L.length >= 2)
  const allPts = pieces.flat()
  if (allPts.length < 3) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of allPts) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const tol = Math.max(0.02, Math.hypot(maxX - minX, maxY - minY) * 1e-5)
  const near = (a: P, b: P) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol

  // Join pieces into loops: grow a chain from either end until it closes or nothing fits.
  const used = new Array(pieces.length).fill(false)
  const loops: P[][] = []
  for (let s = 0; s < pieces.length; s++) {
    if (used[s]) continue
    used[s] = true
    let chain = pieces[s].slice()
    let grew = true
    while (grew && !near(chain[0], chain[chain.length - 1])) {
      grew = false
      for (let k = 0; k < pieces.length; k++) {
        if (used[k]) continue
        const L = pieces[k]
        const end = chain[chain.length - 1]
        const head = chain[0]
        if (near(end, L[0])) chain = chain.concat(L.slice(1))
        else if (near(end, L[L.length - 1])) chain = chain.concat(L.slice(0, -1).reverse())
        else if (near(head, L[L.length - 1])) chain = L.slice(0, -1).concat(chain)
        else if (near(head, L[0])) chain = L.slice(1).reverse().concat(chain)
        else continue
        used[k] = true
        grew = true
        break
      }
    }
    if (chain.length >= 4 && near(chain[0], chain[chain.length - 1])) loops.push(chain.slice(0, -1))
  }
  let best: P[] | null = null
  for (const L of loops) if (!best || Math.abs(polyArea(L)) > Math.abs(polyArea(best))) best = L
  if (best) {
    // Every drawn point has to sit inside the loop's box, or the loop isn't the outer edge.
    let bx0 = Infinity
    let by0 = Infinity
    let bx1 = -Infinity
    let by1 = -Infinity
    for (const [x, y] of best) {
      bx0 = Math.min(bx0, x)
      by0 = Math.min(by0, y)
      bx1 = Math.max(bx1, x)
      by1 = Math.max(by1, y)
    }
    const t = tol * 5
    if (minX >= bx0 - t && minY >= by0 - t && maxX <= bx1 + t && maxY <= by1 + t) return { poly: best, exact: true }
  }
  return { poly: hull(allPts), exact: false }
}

const f = (v: number) => v.toFixed(4)

export interface Placement {
  ents: Ent[]
  /** Degrees, counterclockwise, about the part's own origin; then moved by x, y. */
  angle: number
  x: number
  y: number
  layer: string
}

/** The whole plate as one DXF, origin at the plate's corner. Each line keeps its layer (CUT, POCKET_2mm); lines with none go on the part's. */
export function writeDxf(parts: Placement[]): string {
  const out = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES']
  for (const pl of parts) {
    const c = Math.cos(rad(pl.angle))
    const s = Math.sin(rad(pl.angle))
    const T = (p: P): P => [p[0] * c - p[1] * s + pl.x, p[0] * s + p[1] * c + pl.y]
    for (const e of pl.ents) {
      const layer = (e.layer ?? pl.layer).replace(/[^\w-]+/g, '_').slice(0, 60) || '0'
      if (e.t === 'line') {
        const a = T(e.a)
        const b = T(e.b)
        out.push('0', 'LINE', '8', layer, '10', f(a[0]), '20', f(a[1]), '30', '0', '11', f(b[0]), '21', f(b[1]), '31', '0')
      } else {
        const m = T(e.c)
        if (e.t === 'circle') out.push('0', 'CIRCLE', '8', layer, '10', f(m[0]), '20', f(m[1]), '30', '0', '40', f(e.r))
        else out.push('0', 'ARC', '8', layer, '10', f(m[0]), '20', f(m[1]), '30', '0', '40', f(e.r), '50', ((e.a0 + pl.angle) % 360).toFixed(4), '51', ((e.a1 + pl.angle) % 360).toFixed(4))
      }
    }
  }
  out.push('0', 'ENDSEC', '0', 'EOF')
  return out.join('\n')
}

function distToPoly(p: P, poly: P[]) {
  let d = Infinity
  for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) {
    const [ax, ay] = poly[k]
    const [bx, by] = poly[i]
    const dx = bx - ax
    const dy = by - ay
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1e-12)))
    d = Math.min(d, Math.hypot(ax + t * dx - p[0], ay + t * dy - p[1]))
  }
  return d
}

/**
 * A part's lines in the order to cut them: pockets, then holes, then the outline last, so the part
 * is still held by the plate while its inside is cut. Pockets go deepest last, since a shallow
 * pocket's floor is where a deeper one starts.
 */
export function cutSequence(ents: Ent[], outer: P[]): Ent[] {
  const depth = (e: Ent) => Number(/POCKET(?:_BACK)?_([\d_]+)mm/.exec(e.layer ?? '')?.[1]?.replace('_', '.') ?? 0)
  const pockets = ents.filter((e) => e.layer?.startsWith('POCKET')).sort((a, b) => depth(a) - depth(b))
  const rest = ents.filter((e) => !e.layer?.startsWith('POCKET'))
  const onOuter = (e: Ent) => {
    const L = tessellate(e)
    return distToPoly(L[Math.floor(L.length / 2)], outer) < 0.1
  }
  const outside = rest.filter(onOuter)
  const inside = rest.filter((e) => !outside.includes(e))
  return [...pockets, ...inside, ...outside]
}

/** The order to visit parts in: nearest next, from the plate's corner. Indexes into `at`. */
export function routeOrder(at: P[]): number[] {
  const left = new Set(at.map((_, i) => i))
  const out: number[] = []
  let cur: P = [0, 0]
  while (left.size) {
    let best = -1
    let bd = Infinity
    for (const i of left) {
      const d = Math.hypot(at[i][0] - cur[0], at[i][1] - cur[1])
      if (d < bd) {
        bd = d
        best = i
      }
    }
    out.push(best)
    left.delete(best)
    cur = at[best]
  }
  return out
}
