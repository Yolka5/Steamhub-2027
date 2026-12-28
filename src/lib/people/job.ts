import type { Part } from '../mfg'
import { cutSequence, outline, parseDxf, tessellate, type P } from '../nest/dxf'
import { makeJob, type Job } from './motion.js'

// What the CNC on the map cuts: the real part, from its DXF (the attached one, or the one made
// from its STEP). The same lines draw the little picture in its tag.

export interface CncJob {
  job: Job
  /** The outline as an SVG path in a 100 x 100 box, or null when the part has no DXF. */
  d: string | null
}

/** The part's longest side on the map's plate, metres. Small parts are drawn bigger, so they show. */
const ON_PLATE = 0.56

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

export function jobFromDxf(text: string): CncJob | null {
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
  const k = ON_PLATE / big
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  // A DXF is y-up; on the bed, y comes towards you.
  const onPlate = strokes.map((L) => thin(L, 0.009 / k).map(([x, y]): P => [(x - cx) * k, (cy - y) * k]))
  const pic = 92 / big
  const d = strokes
    .map((L) =>
      thin(L, 0.6 / pic)
        .map(([x, y], i) => `${i ? 'L' : 'M'}${(50 + (x - cx) * pic).toFixed(1)} ${(50 + (cy - y) * pic).toFixed(1)}`)
        .join(''),
    )
    .join('')
  return { job: makeJob(onPlate, [(x1 - x0) * k + 0.12, (y1 - y0) * k + 0.12]), d }
}

/** No DXF: a plain rectangle with the part's proportions. */
function plainJob(size: number[]): CncJob {
  const [a = 1, b = 1] = [...size].sort((p, q) => q - p)
  const h = ON_PLATE / 2
  const w = h * Math.max(0.15, Math.min(1, b / a || 1))
  const box: P[] = [
    [-w, -h],
    [w, -h],
    [w, h],
    [-w, h],
    [-w, -h],
  ]
  return { job: makeJob([box], [w * 2 + 0.12, h * 2 + 0.12]), d: null }
}

const kept = new Map<string, Promise<CncJob>>()

/** The part's cutting job, worked out once per DXF. */
export function cncJob(p: Part): Promise<CncJob> {
  const key = `${p.id}:${p.own_dxf_path ?? p.geometry_path ?? ''}`
  let job = kept.get(key)
  if (!job) {
    job = import('../drawing')
      .then(async (m) => (m.canDxf(p) ? jobFromDxf(await m.partDxfText(p)) : null))
      .catch(() => {
        // Offline, say: the plain plate for now, and the real one the next time it's asked for.
        kept.delete(key)
        return null
      })
      .then((j) => j ?? plainJob(p.size ?? []))
    kept.set(key, job)
  }
  return job
}
