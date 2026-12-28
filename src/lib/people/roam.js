// The workshop lead between parts: comes in, does small jobs around the room, looks at whoever is
// working, leaves, comes back. Only for show: Steamhub doesn't know who is really in the room.
import { WORK, TURN, SETTLE, stand, grip, walk, plan, pivot, blend, makePath } from './moves.js'
const PI = Math.PI,
  cl = (x) => Math.min(1, Math.max(0, x)),
  ss = (x) => {
    x = cl(x)
    return x * x * (3 - 2 * x)
  },
  sin = Math.sin,
  cos = Math.cos

// ---- When: 17:30 to midnight, every day, Israel time
const FROM = 17.5 * 3600,
  TO = 24 * 3600
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' })
/** A random number that's the same for the same day and visit, so all screens agree. */
const seeded = (a, b) => {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35)
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39)
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296
}
const parts = (now) => {
  const o = Object.fromEntries(clock.formatToParts(now).map((p) => [p.type, +p.value]))
  return { s: o.hour * 3600 + o.minute * 60 + o.second, day: o.year * 372 + o.month * 31 + o.day }
}
export const evening = (now) => parts(now).s >= FROM
export function visiting(now) {
  const { s, day } = parts(now)
  if (s < FROM || s >= TO) return false
  let t = FROM + seeded(day, 0) * 120
  for (let i = 1; t < s; i += 2) {
    const stay = 120 + 120 * seeded(day, i)
    if (s < t + stay) return true
    t += stay + 300 + 300 * seeded(day, i + 1)
  }
  return false
}

// ---- Where: walkable points in the workshop (metres, see workshopRoom.ts) and what joins them
const N = {
  door: [1.06, 6.1],
  gap: [1.1, 5.35],
  pc: [0.78, 4.46],
  front: [1.8, 4.65],
  mid: [2.75, 4.05],
  lane: [3.0, 3.1],
  left: [2.72, 2.2],
  open: [4.2, 2.8],
  saw: [4.95, 2.0],
  edge: [5.35, 3.3],
  front2: [5.3, 4.52],
  pass: [5.85, 1.12],
  back: [6.7, 1.08],
  corner: [7.6, 1.2],
  aisle: [7.78, 2.4],
  aisle2: [7.8, 3.7],
  front3: [7.7, 4.56],
}
const JOIN = [
  ['door', 'gap'],
  ['gap', 'front'],
  ['gap', 'pc'],
  ['pc', 'front'],
  ['front', 'mid'],
  ['mid', 'lane'],
  ['lane', 'left'],
  ['lane', 'open'],
  ['mid', 'open'],
  ['left', 'open'],
  ['open', 'saw'],
  ['open', 'edge'],
  ['saw', 'edge'],
  ['edge', 'front2'],
  ['saw', 'pass'],
  ['pass', 'back'],
  ['back', 'corner'],
  ['corner', 'aisle'],
  ['aisle', 'aisle2'],
  ['aisle2', 'front3'],
  ['front3', 'front2', 6], // a squeeze between the big table and the window bench
]
function route(from, to, blocked) {
  const cost = { [from]: 0 },
    prev = {},
    open = new Set([from])
  while (open.size) {
    const a = [...open].sort((x, y) => cost[x] - cost[y])[0]
    if (a === to) break
    open.delete(a)
    for (const [x, y, k = 0] of JOIN) {
      if (x !== a && y !== a) continue
      const b = x === a ? y : x,
        c = cost[a] + Math.hypot(N[a][0] - N[b][0], N[a][1] - N[b][1]) + k + (blocked && (a === 'pass' || b === 'pass') ? 50 : 0)
      if (c < (cost[b] ?? Infinity)) {
        cost[b] = c
        prev[b] = a
        open.add(b)
      }
    }
  }
  const r = [to]
  while (r[0] !== from) r.unshift(prev[r[0]])
  return r
}

// ---- What: one job per place. `by`: the point on the map it's reached from.
const down = (g, d, curl = 0.3) => grip(g, d, [0, 0, -1], curl)
const JOBS = {
  pc: { by: 'pc', pos: WORK.pc.pos, h: WORK.pc.h, s: [7, 12], f: WORK.pc.f },
  // files a part held in the vise
  file: {
    by: 'aisle',
    pos: [7.74, 2.12],
    h: PI,
    s: [16, 28],
    f(t) {
      const x = 0.07 * sin(t * 5.2) * ss(sin(t * 0.5) * 3 + 1.6)
      return stand(this, t, { lean: 0.24, look: [7.12, 2.05, 1.08], hx: 0, hz: -x * 0.25, r: grip([7.34 + x, 2.0, 1.11], [-1, 0.05, -0.15], [0, 0.1, -1]), l: grip([7.06 + x, 2.14, 1.1], [-0.8, -0.5, -0.2], [0, 0, -1], 0.5) })
    },
  },
  // wipes the big table
  wipe: {
    by: 'edge',
    pos: [5.64, 2.7],
    h: 0,
    s: [12, 20],
    f(t) {
      const a = t * 3.4
      return stand(this, t, { lean: 0.3, look: [6.5, 2.7, 0.92], hx: 0.03 * cos(a), r: down([6.42 + 0.1 * cos(a), 2.86 + 0.16 * sin(a) + 0.08 * sin(t * 0.7), 0.95], [1, 0.1, -0.12], 0.05), l: down([6.2, 2.45, 0.96], [1, -0.1, -0.2], 0.1) })
    },
  },
  // holds a part against the disc sander
  sand: {
    by: 'corner',
    pos: [7.1, 1.14],
    h: -PI / 2,
    s: [14, 24],
    f(t) {
      const x = 0.05 * sin(t * 1.6),
        p = 0.02 * sin(t * 0.9)
      return stand(this, t, { lean: 0.16, look: [7.05, 0.45, 1.08], r: grip([7.17 + x, 0.62 + p, 1.06], [-0.25, -1, -0.1], [-1, 0, -0.2]), l: grip([6.94 + x, 0.62 + p, 1.06], [0.25, -1, -0.1], [1, 0, -0.2]) })
    },
  },
  // goes through the tubes on the stock rack
  rack: {
    by: 'aisle2',
    pos: [7.84, 3.1],
    h: 0,
    s: [12, 20],
    f(t) {
      const k = 0.16 * sin(t * 0.8),
        up = ss(sin(t * 0.45) * 2 + 0.5)
      return stand(this, t, { lean: 0.1, look: [8.5, 3.1 + k, 1.2 + 0.2 * up], r: grip([8.36, 3.3 + k, 1.08 + 0.32 * up], [1, 0, 0.05], [0, 0, -1]), l: grip([8.36, 2.86 + k * 0.6, 1.08], [1, 0, -0.05], [0, 0, -1]) })
    },
  },
  // sorts the tools on the second table
  sort: {
    by: 'mid',
    pos: [1.95, 3.86],
    h: -PI / 2,
    s: [12, 22],
    f(t) {
      const a = sin(t * 1.1),
        b = sin(t * 1.1 + 2.2)
      return stand(this, t, { lean: 0.24, look: [1.9 + 0.2 * a, 3.2, 0.95], r: down([2.1 + 0.12 * a, 3.26, 0.95 + 0.07 * Math.max(0, cos(t * 1.1))], [0, -1, -0.35], 0.7), l: down([1.78 + 0.1 * b, 3.28, 0.95 + 0.07 * Math.max(0, cos(t * 1.1 + 2.2))], [0, -1, -0.35], 0.7) })
    },
  },
}
/** Next to a machine: with someone at it, watches, points and nods; alone, bends to check it. */
const BESIDE = {
  lathe: { by: 'left', pos: [1.95, 1.86], see: [0.5, 1.15, 1.05], who: [1.2, 1.12, 1.62] },
  mill: { by: 'open', pos: [4.12, 1.86], see: [3.2, 1.13, 1.15], who: [3.4, 1.78, 1.62] },
  saw: { by: 'saw', pos: [4.98, 1.4], see: [5.75, 0.45, 1.0], who: [5.64, 1.13, 1.62] },
}
function beside(m, company) {
  const b = BESIDE[m],
    aim = company ? [(b.see[0] + b.who[0]) / 2, (b.see[1] + b.who[1]) / 2] : b.see,
    h = Math.atan2(aim[1] - b.pos[1], aim[0] - b.pos[0]),
    d = [b.see[0] - b.pos[0], b.see[1] - b.pos[1]],
    n = Math.hypot(...d)
  return {
    by: b.by,
    pos: b.pos,
    h,
    s: company ? [16, 30] : [7, 13],
    f(t) {
      const talk = ss(sin(t * 0.42 - 0.6) * 4), // looks at them, then back at the tool
        pt = company ? ss(sin(t * 0.42 + 1.4) * 4 - 1) : 0
      const eye = company ? b.see.map((v, i) => v + (b.who[i] - v) * talk) : b.see
      const o = { lean: company ? 0.05 + 0.08 * pt : 0.22 + 0.08 * sin(t * 0.8), look: eye, lk: 0.85 }
      const q = stand(this, t, o)
      if (company) {
        q.head[0] += 0.1 * talk * Math.max(0, sin(t * 5)) // a nod
        const P = stand(this, t, { ...o, r: { at: [b.pos[0] + (d[0] / n) * 0.42, b.pos[1] + (d[1] / n) * 0.42, 1.18 + 0.02 * sin(t * 3)], fing: [d[0] / n, d[1] / n, -0.15], palm: [0, 0, -1], curl: 0.5 } })
        return { ...q, arm_r: blend(q, P, pt).arm_r }
      }
      return q
    },
  }
}

const NAMES = Object.keys(JOBS)
const pick = (a) => a[Math.floor(Math.random() * a.length)]

export class Roamer {
  /** {k:'do', job, t0, until} at a job, or {k:'go', ...} on the way to the next one. */
  now = null
  last = []
  wantsPc = false
  t = 0

  get here() {
    return !!this.now
  }
  hide() {
    this.now = null
    this.wantsPc = false
  }

  next(busy) {
    // Company first: usually goes up to someone who is working.
    if (busy.length && Math.random() < 0.5) {
      const free = busy.filter((m) => !this.last.includes(m))
      if (free.length) return this.see(pick(free), true)
    }
    const all = [...NAMES, 'lathe', 'mill', 'saw'].filter((n) => !this.last.includes(n) && !busy.includes(n) && !(busy.includes('saw') && (n === 'sand' || n === 'file' || n === 'rack')))
    const n = pick(all)
    return JOBS[n] ? this.note(n, JOBS[n]) : this.see(n, false)
  }
  note(n, job) {
    this.last = [n, ...this.last].slice(0, 3)
    return job
  }
  see(m, company) {
    return this.note(m, beside(m, company))
  }
  hold(job, t, end) {
    const [a, b] = job.s ?? [0, 0]
    this.now = { k: 'do', job, t0: t, until: end ?? t + a + Math.random() * (b - a) }
  }

  /** Sets off to `job` (null: out of the door). Returns when they'll be there and settled. */
  go(job, t, busy, load) {
    const c = this.now,
      at = c?.job
    const names = route(at ? at.by : 'door', job ? job.by : 'door', busy.includes('saw'))
    let pts = names.map((n) => N[n])
    if (at) pts = [at.pos, ...(names.length > 1 || !job ? pts : [])]
    if (job) pts = [...pts, job.pos]
    // No doubling back to a point the feet are already at
    pts = pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.12)
    const path = makePath(pts),
      pl = plan(path)
    this.now = { k: 'go', from: at ? { pos: at.pos, h: at.h, q: c.q ?? at.f(t - c.t0) } : null, job, path, pl, t0: t, load }
    return t + (at ? TURN : 0) + pl.T + (job ? SETTLE : 0)
  }

  callToPc(t) {
    this.wantsPc = true
    const c = this.now
    if (c?.k === 'do' && c.job === JOBS.pc) {
      c.until = Infinity
      return t + 0.6
    }
    // On the way somewhere: gets there first, then turns to the PC.
    if (c?.k === 'go') {
      if (c.job === JOBS.pc) return c.t0 + (c.from ? TURN : 0) + c.pl.T + SETTLE + 0.3
      if (c.job) {
        const there = c.t0 + (c.from ? TURN : 0) + c.pl.T + SETTLE
        this.now = null
        const probe = new Roamer()
        probe.now = { k: 'do', job: c.job, t0: there, q: c.job.f(0) }
        const end = probe.go(JOBS.pc, there, [])
        this.now = c
        this.then = probe.now
        return end + 0.3
      }
      this.now = null // was walking out: comes back in through the door
    }
    return this.go(JOBS.pc, t, []) + 0.3
  }

  release(m, t, worked) {
    const w = WORK[m],
      b = BESIDE[m]
    this.wantsPc = false
    this.then = null
    this.now = { k: 'do', job: { by: b.by, pos: w.pos, h: w.h, f: (x) => w.f(x) }, t0: t - worked, until: t, q: w.f(worked) }
    this.go(this.note('sort', JOBS.sort), t, [], 'part')
  }

  frame(t, inside, busy) {
    let c = this.now
    if (!c) {
      if (!inside) return null
      // The map was opened in the middle of a visit: already at something. Otherwise walks in.
      if (this.t && t - this.t < 90) this.go(this.next(busy), t, busy)
      else this.hold(this.next(busy), t - 2)
      c = this.now
    }
    this.t = t
    if (c.k === 'do') {
      if (t >= c.until && !this.wantsPc) {
        this.go(inside ? this.next(busy) : null, t, busy)
        c = this.now
      } else return { pos: c.job.pos, h: c.job.h, q: c.job.f(t - c.t0), a: 1, sh: 1, near: 1 }
    }
    const { from, job, path, pl, load } = c,
      a0 = c.t0 + (from ? TURN : 0),
      g = from ? t - a0 : Math.max(0, t - a0)
    const lk = load ? 1 : 0
    if (g < 0) {
      const k = (t - c.t0) / TURN
      return { ...pivot(from.pos, from.h, path.head(0), from.q, walk(path, ...pl.at(0), load).q, k), a: 1, sh: 1 - 0.65 * ss(k), load, lk: lk * ss(k * 2), near: 1 - ss(k) }
    }
    if (!job) {
      if (g > pl.T) {
        this.now = null
        return null
      }
      return { ...walk(path, ...pl.at(g), load), a: 1 - ss((g - pl.T + 0.7) / 0.5), sh: 0.35, load, lk, near: 0 }
    }
    if (g >= pl.T + SETTLE) {
      if (this.then) {
        this.now = this.then
        this.then = null
        return this.frame(t, inside, busy)
      }
      this.hold(job, a0 + pl.T + SETTLE, this.wantsPc ? Infinity : undefined)
      return { pos: job.pos, h: job.h, q: job.f(t - this.now.t0), a: 1, sh: 1, near: 1 }
    }
    const k = walk(path, ...pl.at(g), load),
      u = ss((g - pl.T + 0.25) / (SETTLE + 0.25))
    let { q, h } = k
    if (u > 0) {
      h += Math.atan2(sin(job.h - h), cos(job.h - h)) * u
      q = blend(q, job.f(0), u)
      q.leg_l.at[1] += 0.035 * sin(PI * cl(u * 2))
      q.leg_r.at[1] += 0.035 * sin(PI * cl(u * 2 - 1))
    }
    return { pos: k.pos, h, q, a: from ? 1 : ss(g / 0.4), sh: 0.35 + 0.65 * u, load, lk: lk * (1 - ss(u * 1.6)), near: u }
  }
}
