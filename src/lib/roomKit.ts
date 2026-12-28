import type { Machine } from './mfg'
import type { Motions } from './people/motion.js'

// Shared pieces for the clay room maps (WORKSHOP_MAP.md): the shape a room comes out as, and a
// small kit to build one from boxes, cylinders and profiles in metres. Each room picks its own
// camera: how far height leans sideways (kx, negative leans left), how tall fronts are (ky), and
// how much depth is foreshortened (ys).

export type Face = 't' | 's' | 'w' // top, front (toward the door), the side you see
/** n clay, wall, w2 darker inset, win window, m machine (takes its state colour), m2 machine inset, d dark parts */
export type Tone = 'n' | 'wall' | 'w2' | 'win' | 'm' | 'm2' | 'stock' | 'cut' | 'd' | 'hole'
export type Spot = 'lathe' | 'mill' | 'stock' | 'saw' | 'cnc' | 'endmills'

export interface Poly {
  points: string
  face: Face
  tone: Tone
  /** Where its front stands in the room (metres), so it can cover a person behind it. */
  y: number
}
export interface Shadow {
  points?: string
  ellipse?: [number, number, number, number]
  spot: Spot | null
}
export interface Cam {
  s: number
  kx: number
  ky: number
  ys: number
  ox: number
  oy: number
}
export interface Room {
  cam: Cam
  /** The room again, with its running machines moved. */
  build?: (an?: Motions, only?: string[]) => Room
  name: string
  viewBox: string
  /** Home's mini map: the part of the room where the machines are. */
  miniViewBox: string
  floor: string
  /** `same`: left out of a rebuild, because nothing in it moved. */
  layers: { spot: Spot | null; polys: Poly[]; same?: boolean }[]
  shadows: Shadow[]
  anchors: Partial<Record<Spot, [number, number]>>
  entry: [number, number]
  entryLabel: string
  /** Spots with a live machine state. */
  machines: { spot: Spot; machine: Machine }[]
  /** Spots that open a page. */
  links: { spot: Spot; label: string; to: string }[]
}

type Pt = [number, number]
const N = 40
const ANG = Array.from({ length: N }, (_, i) => (2 * Math.PI * i) / N)

function hull(points: Pt[]): Pt[] {
  const seen = new Set<string>()
  const p = points
    .map(([a, b]): Pt => [Math.round(a * 100) / 100, Math.round(b * 100) / 100])
    .filter(([a, b]) => {
      const k = `${a},${b}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cr = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo: Pt[] = []
  const up: Pt[] = []
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop()
    lo.push(q)
  }
  for (const q of [...p].reverse()) {
    while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop()
    up.push(q)
  }
  return [...lo.slice(0, -1), ...up.slice(0, -1)]
}

/** The camera and drawing tools for one room. Draw back to front; begin()/end() wrap a spot. */
export function roomKit(cam: Cam, only?: string[]) {
  const { s: S, kx: KX, ky: KY, ys: YS, ox: OX, oy: OY } = cam
  const layers: Room['layers'] = [{ spot: null, polys: [], same: !!only }]
  // A rebuild with `only` draws just those spots, which keeps the moving map light.
  let skip = !!only
  const shadows: Shadow[] = []
  const anchors: Room['anchors'] = {}
  let cur: Spot | null = null
  // Every shape notes how far forward it stands, for the people drawn over the room.
  let front = -9
  const at =
    <F extends (...a: never[]) => unknown>(f: F, y: (...a: Parameters<F>) => number) =>
    (...a: Parameters<F>) => {
      if (skip) return
      front = y(...a)
      f(...a)
      front = -9
    }

  const P = (x: number, y: number, z = 0): Pt => [OX + x * S + z * S * KX, OY + y * S * YS - z * S * KY]
  const pts = (ps: Pt[]) => ps.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ')
  const poly = (ps: Pt[], face: Face, tone: Tone) => {
    if (!skip) layers[layers.length - 1].polys.push({ points: pts(ps), face, tone, y: front })
  }
  const begin = (spot: Spot, a?: [number, number, number]) => {
    cur = spot
    if (a) anchors[spot] = P(...a)
    skip = !!only && !only.includes(spot)
    layers.push({ spot, polys: [], same: skip })
  }
  const end = () => {
    cur = null
    skip = !!only
    layers.push({ spot: null, polys: [], same: skip })
  }
  /** Scenery that moves with a machine, like the CNC's dust hose. Close it with end(). */
  const beginMoving = () => {
    skip = false
    layers.push({ spot: null, polys: [] })
  }

  // A side face shows when it faces you: toward the door (+y), or toward the side you look from.
  const visible = (nx: number, ny: number) => ny * KY * YS - nx * KX > 1e-6

  /** Any convex footprint [[x, y], ...] raised from z by h; faces at any angle. */
  const prism = (foot: Pt[], z: number, h: number, t: Tone = 'n') => {
    const cx = foot.reduce((a, p) => a + p[0], 0) / foot.length
    const cy = foot.reduce((a, p) => a + p[1], 0) / foot.length
    const faces: { k: number; q: Pt[]; f: Face }[] = []
    foot.forEach(([ax, ay], i) => {
      const [bx, by] = foot[(i + 1) % foot.length]
      let nx = by - ay
      let ny = -(bx - ax)
      if (nx * ((ax + bx) / 2 - cx) + ny * ((ay + by) / 2 - cy) < 0) [nx, ny] = [-nx, -ny]
      const ln = Math.hypot(nx, ny) || 1
      nx /= ln
      ny /= ln
      if (visible(nx, ny))
        faces.push({
          k: (ay + by) / 2,
          q: [P(ax, ay, z), P(bx, by, z), P(bx, by, z + h), P(ax, ay, z + h)],
          f: ny >= Math.abs(nx) * 0.7 ? 's' : 'w',
        })
    })
    faces.sort((a, b) => a.k - b.k).forEach((f) => poly(f.q, f.f, t))
    poly(
      foot.map(([x, y]) => P(x, y, z + h)),
      't',
      t,
    )
  }
  const box = (x: number, y: number, w: number, d: number, z: number, h: number, t: Tone = 'n') =>
    prism(
      [
        [x, y],
        [x + w, y],
        [x + w, y + d],
        [x, y + d],
      ],
      z,
      h,
      t,
    )
  /** A box with its upright edges chamfered. */
  const cbox = (x: number, y: number, w: number, d: number, z: number, h: number, c = 0.05, t: Tone = 'n') =>
    prism(
      [
        [x + c, y],
        [x + w - c, y],
        [x + w, y + c],
        [x + w, y + d - c],
        [x + w - c, y + d],
        [x + c, y + d],
        [x, y + d - c],
        [x, y + c],
      ],
      z,
      h,
      t,
    )
  /** A w × d footprint centred on (cx, cy), turned by a radians. */
  const rot = (cx: number, cy: number, w: number, d: number, a: number): Pt[] =>
    [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
    ].map(([px, py]) => [cx + px * Math.cos(a) - py * Math.sin(a), cy + px * Math.sin(a) + py * Math.cos(a)])
  /** A side profile [[y, z], ...] run from x0 to x1 (sloped plates). */
  const prismX = (x0: number, x1: number, prof: Pt[], t: Tone = 'n') => {
    const cy = prof.reduce((a, p) => a + p[0], 0) / prof.length
    const cz = prof.reduce((a, p) => a + p[1], 0) / prof.length
    const quads: { k: number; q: Pt[]; f: Face }[] = []
    prof.forEach(([ay, az], i) => {
      const [by, bz] = prof[(i + 1) % prof.length]
      let ny = bz - az
      let nz = -(by - ay)
      if (ny * ((ay + by) / 2 - cy) + nz * ((az + bz) / 2 - cz) < 0) [ny, nz] = [-ny, -nz]
      if (ny * KY * YS + nz > 1e-6)
        quads.push({
          k: (ay + by) / 2,
          q: [P(x0, ay, az), P(x0, by, bz), P(x1, by, bz), P(x1, ay, az)],
          f: nz > Math.abs(ny) * 0.6 ? 't' : 's',
        })
    })
    quads.sort((a, b) => a.k - b.k).forEach((f) => poly(f.q, f.f, t))
    const xc = KX >= 0 ? x0 : x1
    poly(
      prof.map(([y, z]) => P(xc, y, z)),
      'w',
      t,
    )
  }
  /**
   * A bar with any cross-section `ring` ([across, up] points, counterclockwise), run `len` from
   * `at` along heading `a` on the floor plan (0 = to the right, PI/2 = toward you).
   */
  const bar = (at: [number, number, number], a: number, len: number, ring: Pt[], t: Tone = 'n', hole: Pt[] | null = null) => {
    const [c, s] = [Math.cos(a), Math.sin(a)]
    const p3 = ([u, z]: Pt, l: number) => P(at[0] + c * l - s * u, at[1] + s * l + c * u, at[2] + z)
    const faces: { k: number; q: Pt[]; f: Face; cap?: number }[] = []
    const add = (nx: number, ny: number, nz: number, mu: number, mz: number, ml: number, q: Pt[], cap?: number) => {
      if (-KX * nx + (KY / YS) * ny + nz < 1e-6) return
      const [mx, my] = [c * ml - s * mu, s * ml + c * mu]
      faces.push({ k: -KX * mx + (KY / YS) * my + mz, q, f: nz > 0.55 ? 't' : ny > 0.35 ? 's' : 'w', cap })
    }
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
      const [nu, nz] = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]
      add(-s * nu, c * nu, nz, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, len / 2, [p3(p, 0), p3(q, 0), p3(q, len), p3(p, len)])
    })
    for (const e of [0, 1])
      add(
        e ? c : -c,
        e ? s : -s,
        0,
        0,
        0,
        e * len,
        ring.map((p) => p3(p, e * len)),
        e * len,
      )
    faces
      .sort((p, q) => p.k - q.k)
      .forEach((f) => {
        poly(f.q, f.f, t)
        if (hole && f.cap !== undefined)
          poly(
            hole.map((p) => p3(p, f.cap!)),
            f.f,
            'hole',
          )
      })
  }
  const cylZ = (cx: number, cy: number, r: number, z: number, h: number, t: Tone = 'n') => {
    const b = ANG.map((a) => P(cx + r * Math.cos(a), cy + r * Math.sin(a), z))
    const tp = ANG.map((a) => P(cx + r * Math.cos(a), cy + r * Math.sin(a), z + h))
    poly(hull([...b, ...tp]), 's', t)
    poly(tp, 't', t)
  }
  /** A ring around an upright cylinder: only its front, so it doesn't cover what's above it. */
  const band = (cx: number, cy: number, r: number, z: number, h: number, t: Tone = 'n') => {
    const arc = (up: number) => Array.from({ length: 13 }, (_, i) => P(cx + r * Math.cos((i * Math.PI) / 12), cy + r * Math.sin((i * Math.PI) / 12), up))
    poly([...arc(z + h), ...arc(z).reverse()], 'w', t)
  }
  const cylY = (cx: number, cz: number, r: number, y0: number, y1: number, t: Tone = 'n') => {
    const a = ANG.map((g) => P(cx + r * Math.cos(g), y0, cz + r * Math.sin(g)))
    const b = ANG.map((g) => P(cx + r * Math.cos(g), y1, cz + r * Math.sin(g)))
    poly(hull([...a, ...b]), 'w', t)
    poly(b, 's', t)
  }
  const cylX = (cy: number, cz: number, r: number, x0: number, x1: number, t: Tone = 'n') => {
    const [near, far] = KX >= 0 ? [x0, x1] : [x1, x0]
    const a = ANG.map((g) => P(far, cy + r * Math.cos(g), cz + r * Math.sin(g)))
    const b = ANG.map((g) => P(near, cy + r * Math.cos(g), cz + r * Math.sin(g)))
    poly(hull([...a, ...b]), 't', t)
    poly(b, 'w', t)
  }
  /** A flexible hose: short discs along a path of [x, y, z] points. */
  const hose = (path: [number, number, number][], r: number, t: Tone = 'n', step = 0.04) => {
    if (skip) return
    for (let i = 0; i < path.length - 1; i++) {
      const [x0, y0, z0] = path[i]
      const [x1, y1, z1] = path[i + 1]
      const n = Math.max(1, Math.floor(Math.hypot(x1 - x0, y1 - y0, z1 - z0) / step))
      for (let j = 0; j < n; j++) {
        const f = j / n
        cylZ(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, r, z0 + (z1 - z0) * f, step * 0.75, t)
      }
    }
  }
  /** A smooth tube along a curve through [x, y, z] points. `ribs` rings it like a dust hose. */
  const tube = (path: [number, number, number][], r: number, t: Tone = 'n', ribs = 0, step = 0.05) => {
    if (skip) return
    const at3 = (i: number) => path[Math.min(path.length - 1, Math.max(0, i))]
    const line: number[][] = []
    for (let i = 0; i < path.length - 1; i++) {
      const [a, b, c, d] = [at3(i - 1), at3(i), at3(i + 1), at3(i + 2)]
      const n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) / step))
      for (let j = i ? 1 : 0; j <= n; j++) {
        const u = j / n
        line.push([0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u)))
      }
    }
    const m = r < 0.03 ? 6 : 14
    const ringAt = (i: number, q: number) => {
      const p = line[i]
      const a = line[Math.max(0, i - 1)]
      const b = line[Math.min(line.length - 1, i + 1)]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1
      const [tx, ty, tz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]
      const flat = Math.hypot(tx, ty)
      const [ux, uy] = flat > 0.05 ? [-ty / flat, tx / flat] : [1, 0]
      const [vx, vy, vz] = [-tz * uy, tz * ux, tx * uy - ty * ux]
      return Array.from({ length: m }, (_, k) => {
        const g = (2 * Math.PI * k) / m
        const [c, s] = [Math.cos(g) * q, Math.sin(g) * q]
        return P(p[0] + ux * c + vx * s, p[1] + uy * c + vy * s, p[2] + vz * s)
      })
    }
    for (let i = 0; i < line.length - 1; i++) {
      poly(hull([...ringAt(i, r), ...ringAt(i + 1, r)]), 's', t)
      if (ribs && i % ribs === 0) {
        const w = ringAt(i, r * 1.09)
        poly(w, 'w', 'w2')
        poly(hull(ringAt(i, r * 1.02)), 't', t)
      }
    }
  }
  /** Seams: on a front face, and on a top face. */
  const strip = (x0: number, x1: number, y: number, z: number, th: number, t: Tone = 'n') => poly([P(x0, y, z), P(x1, y, z), P(x1, y, z + th), P(x0, y, z + th)], 'w', t)
  const tstrip = (x0: number, x1: number, y0: number, y1: number, z: number, t: Tone = 'n') => poly([P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)], 'w', t)
  /** A row of n small round heads (bolts, lights) on a front face. */
  const dots = (x0: number, x1: number, n: number, y: number, z: number, r = 0.012, t: Tone = 'n') => {
    if (skip) return
    for (let i = 0; i < n; i++) cylY(x0 + ((x1 - x0) * i) / Math.max(1, n - 1), z, r, y, y + 0.006, t)
  }
  const shadow = (x: number, y: number, w: number, d: number, pad = 0.08) =>
    shadows.push({
      points: pts([P(x - pad, y - pad), P(x + w + pad, y - pad), P(x + w + pad, y + d + pad), P(x - pad, y + d + pad)]),
      spot: cur,
    })
  const rshadow = (cx: number, cy: number, r: number) => {
    const [ex, ey] = P(cx, cy)
    shadows.push({
      ellipse: [ex, ey, (r + 0.08) * S, (r + 0.08) * S * YS],
      spot: cur,
    })
  }

  const prismAt = at(prism, (foot) => Math.min(...foot.map((q) => q[1])))
  const boxAt = at(box, (_x, y) => y)
  const cboxAt = at(cbox, (_x, y) => y)
  const prismXAt = at(prismX, (_x0, _x1, prof) => Math.min(...prof.map((q) => q[0])))
  const cylZAt = at(cylZ, (_x, y, r) => y - r)
  const bandAt = at(band, (_x, y, r) => y - r)
  const cylYAt = at(cylY, (_x, _z, _r, y0) => y0)
  const cylXAt = at(cylX, (y, _z, r) => y - r)
  const barAt = at(bar, ([, y]) => y)
  const stripAt = at(strip, (_x0, _x1, y) => y)
  const tstripAt = at(tstrip, (_x0, _x1, y0) => y0)

  const done = (rest: Omit<Room, 'layers' | 'shadows' | 'anchors' | 'cam'>): Room => ({
    ...rest,
    cam,
    layers,
    shadows,
    anchors,
  })

  return {
    P,
    pts,
    poly,
    begin,
    beginMoving,
    end,
    bar: barAt,
    prism: prismAt,
    box: boxAt,
    cbox: cboxAt,
    rot,
    prismX: prismXAt,
    cylZ: cylZAt,
    band: bandAt,
    cylY: cylYAt,
    cylX: cylXAt,
    hose,
    tube,
    strip: stripAt,
    tstrip: tstripAt,
    dots,
    shadow,
    rshadow,
    done,
    KX,
  }
}
