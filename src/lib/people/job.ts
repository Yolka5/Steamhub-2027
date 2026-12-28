import type { Part } from '../mfg'
import { cutSequence, outline, parseDxf, tessellate, type P } from '../nest/dxf'
import { makeJob, type Job, type Prop } from './motion.js'
import { pickedFor } from './stock'

// What the CNC on the map cuts: the real part, from its DXF (the attached one, or the one made
// from its STEP). The same lines draw the little picture in its tag.

export interface CncJob {
  job: Job
  /** The outline as an SVG path in a 100 x 100 box, or null when the part has no DXF. */
  d: string | null
}

/** Parts are drawn at their real size, but never smaller than this (longest side, metres), so they show. */
const SMALL = 0.18
/** What fits on the bed: across, and toward you. */
const BED: P = [0.98, 1.5]

/** The outer points only, at most `n`: enough for something carried. */
function around(pts: P[], n = 20): P[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (L: P[]) => {
    const h: P[] = []
    for (const p of L) {
      while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop()
      h.push(p)
    }
    return h.slice(0, -1)
  }
  const h = [...half(s), ...half(s.reverse())]
  return h.length <= n ? h : Array.from({ length: n }, (_, i) => h[Math.floor((i * h.length) / n)])
}

/** Strokes in mm around the part's middle, laid on its plate ([length, width] mm; none: just a margin around it). */
function lay(strokes: P[][], w: number, h: number, plate: P | null): Job {
  const big = Math.max(w, h)
  const k = Math.max(0.001, SMALL / big) * Math.min(1, 0.94 / Math.max(big / 1000, SMALL))
  // The long side goes along the bed.
  const turn = w > h && (!!plate || w * k > BED[0] - 0.1)
  const [pw, ph] = turn ? [h * k, w * k] : [w * k, h * k]
  const size: P = plate ? [Math.min(...plate) / 1000, Math.max(...plate) / 1000] : [0, 0]
  const W = Math.min(BED[0], Math.max(size[0], pw + 0.06))
  const D = Math.min(BED[1], Math.max(size[1], ph + 0.06))
  const on = strokes.map((L) => thin(L, 0.009 / k).map(([x, y]): P => (turn ? [-y * k, x * k] : [x * k, y * k])))
  const job = makeJob(on, [W, D])
  // A big plate reaches back over the bed; the part stays by its near end.
  job.mid = [0, -Math.max(0, D / 2 - 0.48)]
  const prop: Prop = { axis: 0, len: 0.014, ring: around(on.flat()).map(([x, y]) => [x, y]) }
  // Longest side forward, unless it already is.
  job.prop = pw > ph ? { ...prop, ring: prop.ring.map(([x, y]) => [y, x]) } : prop
  return job
}

/** Pieces that touch, joined into long strokes, so the router doesn't lift between them. */
function join(pieces: P[][], tol: number): P[][] {
  const left = pieces.filter((L) => L.length > 1)
  const near = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol
  const out: P[][] = []
  while (left.length) {
    const s = left.shift()!.slice()
    for (let grew = true; grew;) {
      grew = false
      const end = s[s.length - 1]
      const i = left.findIndex((L) => near(L[0], end) || near(L[L.length - 1], end))
      if (i < 0 || near(s[0], end)) break
      const [L] = left.splice(i, 1)
      s.push(...(near(L[0], end) ? L : L.slice().reverse()).slice(1))
      grew = true
    }
    out.push(s)
  }
  return out
}

/** Points closer than a pixel on the map are dropped; the last one always stays. */
const thin = (L: P[], step: number) => {
  const out = [L[0]]
  for (let i = 1; i < L.length; i++) {
    const p = out[out.length - 1]
    if (i === L.length - 1 || Math.hypot(L[i][0] - p[0], L[i][1] - p[1]) >= step) out.push(L[i])
  }
  return out
}

export function jobFromDxf(text: string, plate: P | null = null): CncJob | null {
  const { ents } = parseDxf(text)
  const edge = ents.length ? outline(ents) : null
  if (!edge) return null
  const xs = edge.poly.map((p) => p[0])
  const ys = edge.poly.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const big = Math.max(x1 - x0, y1 - y0)
  if (!(big > 0)) return null
  // Joined inside each group only: pockets, then holes, then the outline last, as it's really cut.
  const order = cutSequence(ents, edge.poly)
  const group = (e: (typeof order)[number]) => (e.layer?.startsWith('POCKET') ? e.layer : 'CUT')
  const strokes: P[][] = []
  for (let i = 0; i < order.length;) {
    let j = i
    while (j < order.length && group(order[j]) === group(order[i])) j++
    strokes.push(...join(order.slice(i, j).map(tessellate), big * 1e-3))
    i = j
  }
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  // A DXF is y-up; on the bed, y comes towards you.
  const onBed = strokes.map((L) => L.map(([x, y]): P => [x - cx, cy - y]))
  const pic = 92 / big
  const d = strokes
    .map((L) =>
      thin(L, 0.6 / pic)
        .map(([x, y], i) => `${i ? 'L' : 'M'}${(50 + (x - cx) * pic).toFixed(1)} ${(50 + (cy - y) * pic).toFixed(1)}`)
        .join(''),
    )
    .join('')
  return { job: lay(onBed, x1 - x0, y1 - y0, plate), d }
}

/** No DXF: a plain rectangle with the part's proportions. */
function plainJob(size: number[], plate: P | null): CncJob {
  const [a = 200, b = 100] = [...size].sort((p, q) => q - p)
  const h = (a || 200) / 2
  const w = h * Math.max(0.15, Math.min(1, b / a || 1))
  const box: P[] = [
    [-w, -h],
    [w, -h],
    [w, h],
    [-w, h],
    [-w, -h],
  ]
  return { job: lay([box], w * 2, h * 2, plate), d: null }
}

const kept = new Map<string, Promise<CncJob>>()

/** The part's cutting job, worked out once per DXF. */
export function cncJob(p: Part): Promise<CncJob> {
  const key = `${p.id}:${p.own_dxf_path ?? p.geometry_path ?? ''}:${p.plate_id ?? ''}`
  let job = kept.get(key)
  if (!job) {
    const plate = pickedFor(p).then(({ plate: q }): P | null => (q ? [Number(q.length), Number(q.width)] : null))
    job = import('../drawing')
      .then(async (m) => (m.canDxf(p) ? jobFromDxf(await m.partDxfText(p), await plate) : null))
      .catch(() => {
        // Offline, say: the plain plate for now, and the real one the next time it's asked for.
        kept.delete(key)
        return null
      })
      .then(async (j) => j ?? plainJob(p.size ?? [], await plate))
    kept.set(key, job)
  }
  return job
}
