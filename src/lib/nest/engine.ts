import { polyArea, type P } from './dxf'

// Nesting on a grid. Each part, turned to each allowed angle, becomes a mask of the grid cells
// its outline (grown by half the gap) touches; the plate is a grid of taken and free cells. Parts go
// in biggest first, in rows along the plate's length: each where its top edge ends up lowest, then
// furthest left. Long parts lie along the plate, and the free plate left over is one clean strip
// the plate's full length along the far side. Then it reshuffles the order for as long as it's given and keeps
// the best layout.
//
// Why a grid: it handles any shape, concave included, with no geometry edge cases, and the masks
// are conservative (a cell is marked when any point of it could be too close), so two parts whose
// masks don't touch are always at least the gap apart. The price is up to one cell (about 1 mm) of
// extra gap here and there.

export interface NestItem {
  key: string
  poly: P[]
  qty: number
}

export interface NestOpts {
  /** Plate size, mm. Length runs along x, and the leftover strip ends up at the far end of it. */
  length: number
  width: number
  /** Least distance between two parts, mm. */
  gap: number
  /** Least distance from a part to the plate's edge, mm. */
  margin: number
  /** Angles to try, degrees counterclockwise. */
  angles: number[]
  /** How long to keep looking for a better layout after the first one. */
  timeMs: number
  seed?: number
  /** Spots already cut out of the plate, mm from its corner. Parts keep the gap from them too. */
  blocked?: P[][]
}

export interface Placed {
  key: string
  /** Turn the part's own coordinates by angle (degrees, counterclockwise) about its origin, then move by x, y. */
  angle: number
  x: number
  y: number
}

export interface NestResult {
  placed: Placed[]
  /** Copies that didn't fit, by item key. */
  missing: Record<string, number>
  /** Area of the placed parts, mm². */
  partArea: number
  /** Where the highest part ends across the width, mm from the plate's corner. */
  extent: number
  /** Layouts tried so far. */
  tries: number
  final: boolean
}

interface Mask {
  w: number
  h: number
  /** Where the mask's corner sits in the turned part's coordinates. */
  ox: number
  oy: number
  /** Runs of marked cells: row, first column, length. Longest first, so a misfit fails early. */
  row: Int32Array
  start: Int32Array
  len: Int32Array
  /** The turned part's top edge, from its own origin. */
  maxY: number
}

/** The grid size: about 400k cells for the plate, never finer than 0.5 mm. */
export const cellSize = (o: Pick<NestOpts, 'length' | 'width'>) => Math.max(0.5, Math.sqrt((o.length * o.width) / 400_000))

export function makeMask(poly: P[], angle: number, res: number, grow: number): Mask {
  const c = Math.cos((angle * Math.PI) / 180)
  const s = Math.sin((angle * Math.PI) / 180)
  const pts = poly.map(([x, y]) => [x * c - y * s, x * s + y * c] as P)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of pts) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const pad = grow + res
  const ox = minX - pad
  const oy = minY - pad
  const w = Math.ceil((maxX - minX + 2 * pad) / res)
  const h = Math.ceil((maxY - minY + 2 * pad) / res)
  const g = new Uint8Array(w * h)
  const n = pts.length

  // Inside: cells whose centre is inside the outline, row by row (even-odd).
  const xs: number[] = []
  for (let j = 0; j < h; j++) {
    const yc = oy + (j + 0.5) * res
    xs.length = 0
    for (let i = 0, k = n - 1; i < n; k = i++) {
      const [x1, y1] = pts[k]
      const [x2, y2] = pts[i]
      if (y1 <= yc !== y2 <= yc) xs.push(x1 + ((yc - y1) * (x2 - x1)) / (y2 - y1))
    }
    xs.sort((a, b) => a - b)
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.max(0, Math.ceil((xs[q] - ox) / res - 0.5))
      const i1 = Math.min(w - 1, Math.floor((xs[q + 1] - ox) / res - 0.5))
      for (let i = i0; i <= i1; i++) g[j * w + i] = 1
    }
  }

  // Near the edge: any cell some point of which could be within `grow` of the outline.
  const R = grow + res * Math.SQRT1_2
  const R2 = R * R
  for (let i = 0, k = n - 1; i < n; k = i++) {
    const [ax, ay] = pts[k]
    const [bx, by] = pts[i]
    const dx = bx - ax
    const dy = by - ay
    const L2 = dx * dx + dy * dy || 1e-12
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R - ox) / res))
    const i1 = Math.min(w - 1, Math.ceil((Math.max(ax, bx) + R - ox) / res))
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - R - oy) / res))
    const j1 = Math.min(h - 1, Math.ceil((Math.max(ay, by) + R - oy) / res))
    for (let j = j0; j <= j1; j++) {
      const py = oy + (j + 0.5) * res
      for (let ii = i0; ii <= i1; ii++) {
        if (g[j * w + ii]) continue
        const px = ox + (ii + 0.5) * res
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2))
        const ex = ax + t * dx - px
        const ey = ay + t * dy - py
        if (ex * ex + ey * ey <= R2) g[j * w + ii] = 1
      }
    }
  }

  const runs: [number, number, number][] = []
  for (let j = 0; j < h; j++) {
    let i = 0
    while (i < w) {
      if (!g[j * w + i]) {
        i++
        continue
      }
      const s0 = i
      while (i < w && g[j * w + i]) i++
      runs.push([j, s0, i - s0])
    }
  }
  runs.sort((a, b) => b[2] - a[2])
  return {
    w,
    h,
    ox,
    oy,
    row: Int32Array.from(runs, (r) => r[0]),
    start: Int32Array.from(runs, (r) => r[1]),
    len: Int32Array.from(runs, (r) => r[2]),
    maxY,
  }
}

/** Marks every plate cell some point of which is inside the outline or within `grow` of it. */
function markPoly(g: Uint8Array, W: number, H: number, res: number, pts: P[], grow: number) {
  const n = pts.length
  if (n < 3) return
  const xs: number[] = []
  for (let j = 0; j < H; j++) {
    const yc = (j + 0.5) * res
    xs.length = 0
    for (let i = 0, k = n - 1; i < n; k = i++) {
      const [x1, y1] = pts[k]
      const [x2, y2] = pts[i]
      if (y1 <= yc !== y2 <= yc) xs.push(x1 + ((yc - y1) * (x2 - x1)) / (y2 - y1))
    }
    xs.sort((a, b) => a - b)
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.max(0, Math.ceil(xs[q] / res - 0.5))
      const i1 = Math.min(W - 1, Math.floor(xs[q + 1] / res - 0.5))
      for (let i = i0; i <= i1; i++) g[j * W + i] = 1
    }
  }
  const R = grow + res * Math.SQRT1_2
  for (let i = 0, k = n - 1; i < n; k = i++) {
    const [ax, ay] = pts[k]
    const [bx, by] = pts[i]
    const dx = bx - ax
    const dy = by - ay
    const L2 = dx * dx + dy * dy || 1e-12
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R) / res))
    const i1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx) + R) / res))
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - R) / res))
    const j1 = Math.min(H - 1, Math.ceil((Math.max(ay, by) + R) / res))
    for (let j = j0; j <= j1; j++) {
      const py = (j + 0.5) * res
      for (let ii = i0; ii <= i1; ii++) {
        if (g[j * W + ii]) continue
        const px = (ii + 0.5) * res
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2))
        const ex = ax + t * dx - px
        const ey = ay + t * dy - py
        if (ex * ex + ey * ey <= R * R) g[j * W + ii] = 1
      }
    }
  }
}

class Plate {
  W: number
  H: number
  /** free[y*W+x]: how many free cells in a row from x rightwards, 0 when x is taken. */
  free: Int32Array
  constructor(o: NestOpts, res: number, grow: number) {
    const W = (this.W = Math.floor(o.length / res))
    const H = (this.H = Math.floor(o.width / res))
    this.free = new Int32Array(W * H)
    const taken = new Uint8Array(W * H)
    // The grown outline may come within margin - grow of the edge; a cell has to fit wholly inside.
    const lo = Math.max(0, o.margin - grow)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const ok = y * res >= lo && (y + 1) * res <= o.width - lo && x * res >= lo && (x + 1) * res <= o.length - lo
        if (!ok) taken[y * W + x] = 1
      }
    // Spots already cut: the same rule as a part's mask, so a part keeps the whole gap from them.
    for (const poly of o.blocked ?? []) markPoly(taken, W, H, res, poly, grow)
    for (let y = 0; y < H; y++) {
      let run = 0
      for (let x = W - 1; x >= 0; x--) {
        run = taken[y * W + x] ? 0 : run + 1
        this.free[y * W + x] = run
      }
    }
  }
  fits(m: Mask, gx: number, gy: number) {
    const { free, W } = this
    const n = m.len.length
    for (let r = 0; r < n; r++) if (free[(gy + m.row[r]) * W + gx + m.start[r]] < m.len[r]) return false
    return true
  }
  take(m: Mask, gx: number, gy: number) {
    const { free, W } = this
    const rows = new Set<number>()
    for (let r = 0; r < m.len.length; r++) {
      const y = gy + m.row[r]
      const o = y * W + gx + m.start[r]
      for (let i = 0; i < m.len[r]; i++) free[o + i] = 0
      rows.add(y)
    }
    // Recount the free runs to the left of what was taken.
    for (const y of rows) {
      let run = 0
      for (let x = W - 1; x >= 0; x--) {
        const k = y * W + x
        run = free[k] === 0 ? 0 : run + 1
        free[k] = run
      }
    }
  }
}

function rng(seed: number) {
  let a = seed >>> 0 || 1
  return () => {
    a ^= a << 13
    a ^= a >>> 17
    a ^= a << 5
    return (a >>> 0) / 4294967296
  }
}

interface Layout {
  placed: Placed[]
  missing: Record<string, number>
  partArea: number
  extent: number
}

const better = (a: Layout, b: Layout | null) => !b || a.partArea > b.partArea + 1e-6 || (Math.abs(a.partArea - b.partArea) <= 1e-6 && a.extent < b.extent - 1e-6)

/** Lays out the items, calling onResult with the first layout and every better one after it. */
export function nest(items: NestItem[], o: NestOpts, onResult: (r: NestResult) => void): NestResult {
  const res = cellSize(o)
  const grow = o.gap / 2
  const areas = new Map(items.map((it) => [it.key, Math.abs(polyArea(it.poly))]))
  const masks = new Map<string, Mask[]>()
  for (const it of items) masks.set(it.key, o.angles.map((a) => makeMask(it.poly, a, res, grow)))

  const run = (order: string[]): Layout => {
    const plate = new Plate(o, res, grow)
    // A copy placed with its top edge at t means nothing of that part fit lower, and the plate only
    // fills up, so the next copy starts looking at t. Infinity: no more copies fit.
    const fromTop = new Map<string, number>()
    const placed: Placed[] = []
    const missing: Record<string, number> = {}
    let partArea = 0
    let extent = 0
    for (const key of order) {
      const lb = fromTop.get(key) ?? 0
      if (lb === Infinity) {
        missing[key] = (missing[key] ?? 0) + 1
        continue
      }
      const ms = masks.get(key)!
      let best: { top: number; gy: number; gx: number; a: number } | null = null
      for (let a = 0; a < ms.length; a++) {
        const m = ms[a]
        const yEnd = Math.min(plate.H - m.h, (best ? best.top : Infinity) - m.h)
        const xEnd = plate.W - m.w
        if (xEnd < 0) continue
        let found = false
        for (let gy = Math.max(0, lb - m.h); gy <= yEnd && !found; gy++) {
          for (let gx = 0; gx <= xEnd; gx++) {
            if (!plate.fits(m, gx, gy)) continue
            const top = gy + m.h
            if (!best || top < best.top || (top === best.top && gx < best.gx)) best = { top, gy, gx, a }
            found = true
            break
          }
        }
      }
      if (!best) {
        fromTop.set(key, Infinity)
        missing[key] = (missing[key] ?? 0) + 1
        continue
      }
      const m = ms[best.a]
      plate.take(m, best.gx, best.gy)
      fromTop.set(key, best.top)
      const x = best.gx * res - m.ox
      const y = best.gy * res - m.oy
      placed.push({ key, angle: o.angles[best.a], x, y })
      partArea += areas.get(key)!
      extent = Math.max(extent, y + m.maxY)
    }
    return { placed, missing, partArea, extent }
  }

  // Copies of the same part stay together, biggest parts first.
  const start: string[] = []
  for (const it of items.slice().sort((a, b) => areas.get(b.key)! - areas.get(a.key)!)) for (let q = 0; q < it.qty; q++) start.push(it.key)

  const t0 = Date.now()
  let tries = 1
  let bestOrder = start
  let best = run(start)
  onResult({ ...best, tries, final: false })
  const rand = rng(o.seed ?? 1577)
  const n = start.length
  while (n > 1 && Date.now() - t0 < o.timeMs) {
    const order = bestOrder.slice()
    // Move one part (or a run of copies of it) earlier or later, or swap two different parts.
    if (rand() < 0.5) {
      const i = Math.floor(rand() * n)
      const j = Math.floor(rand() * n)
      ;[order[i], order[j]] = [order[j], order[i]]
    } else {
      const i = Math.floor(rand() * n)
      const [k] = order.splice(i, 1)
      order.splice(Math.floor(rand() * n), 0, k)
    }
    if (order.every((k, i) => k === bestOrder[i])) continue
    tries++
    const r = run(order)
    // Equal counts as better, so the search keeps wandering instead of getting stuck.
    if (better(r, best)) {
      best = r
      bestOrder = order
      onResult({ ...best, tries, final: false })
    } else if (!better(best, r)) bestOrder = order
  }
  const out = { ...best, tries, final: true }
  onResult(out)
  return out
}

/** Exact least distance between two placed outlines, for checking a layout. */
export function gapBetween(a: P[], b: P[]): number {
  const segD = (p: P, s: P, e: P) => {
    const dx = e[0] - s[0]
    const dy = e[1] - s[1]
    const L2 = dx * dx + dy * dy || 1e-12
    const t = Math.max(0, Math.min(1, ((p[0] - s[0]) * dx + (p[1] - s[1]) * dy) / L2))
    return Math.hypot(s[0] + t * dx - p[0], s[1] + t * dy - p[1])
  }
  let d = Infinity
  for (let i = 0; i < a.length; i++) for (let j = 0, k = b.length - 1; j < b.length; k = j++) d = Math.min(d, segD(a[i], b[k], b[j]))
  for (let i = 0; i < b.length; i++) for (let j = 0, k = a.length - 1; j < a.length; k = j++) d = Math.min(d, segD(b[i], a[k], a[j]))
  return d
}

export function placePoly(poly: P[], p: Pick<Placed, 'angle' | 'x' | 'y'>): P[] {
  const c = Math.cos((p.angle * Math.PI) / 180)
  const s = Math.sin((p.angle * Math.PI) / 180)
  return poly.map(([x, y]) => [x * c - y * s + p.x, x * s + y * c + p.y])
}
