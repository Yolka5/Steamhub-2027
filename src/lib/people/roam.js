// The workshop lead between parts: comes in, does small jobs around the room, checks the phone,
// looks at whoever is working, leaves, comes back. Only for show: Steamhub doesn't know who is
// really in the room.
//
// Everyone sees the same: where they are is worked out from the clock and the parts' own start and
// finish times, never from when a screen was opened. All times here are seconds since 1970.
import { WORK, TURN, SETTLE, stand, grip, walk, plan, pivot, blend, makePath, toRoom, ENTER, ready, leaving } from './moves.js'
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
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jerusalem',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hourCycle: 'h23',
})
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
let day0 = null
/** Today's visits, [in, out]. */
function visits(t) {
  const { s, day } = parts(t * 1000),
    zero = Math.floor(t) - s
  if (day0?.zero === zero) return day0.list
  const list = []
  for (let i = 1, a = FROM + seeded(day, 0) * 120; a < TO; i += 2) {
    const b = a + 120 + 120 * seeded(day, i)
    list.push([zero + a, zero + Math.min(b, TO)])
    a = b + 300 + 300 * seeded(day, i + 1)
  }
  day0 = { zero, list }
  return list
}
const visiting = (t) => visits(t).some(([a, b]) => t >= a && t < b)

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
      return stand(this, t, {
        lean: 0.24,
        look: [7.12, 2.05, 1.08],
        hx: 0,
        hz: -x * 0.25,
        r: grip([7.34 + x, 2.0, 1.11], [-1, 0.05, -0.15], [0, 0.1, -1]),
        l: grip([7.06 + x, 2.14, 1.1], [-0.8, -0.5, -0.2], [0, 0, -1], 0.5),
      })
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
      return stand(this, t, {
        lean: 0.3,
        look: [6.5, 2.7, 0.92],
        hx: 0.03 * cos(a),
        r: down([6.42 + 0.1 * cos(a), 2.86 + 0.16 * sin(a) + 0.08 * sin(t * 0.7), 0.95], [1, 0.1, -0.12], 0.05),
        l: down([6.2, 2.45, 0.96], [1, -0.1, -0.2], 0.1),
      })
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
      return stand(this, t, {
        lean: 0.16,
        look: [7.05, 0.45, 1.08],
        r: grip([7.17 + x, 0.62 + p, 1.06], [-0.25, -1, -0.1], [-1, 0, -0.2]),
        l: grip([6.94 + x, 0.62 + p, 1.06], [0.25, -1, -0.1], [1, 0, -0.2]),
      })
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
      return stand(this, t, {
        lean: 0.1,
        look: [8.5, 3.1 + k, 1.2 + 0.2 * up],
        r: grip([8.36, 3.3 + k, 1.08 + 0.32 * up], [1, 0, 0.05], [0, 0, -1]),
        l: grip([8.36, 2.86 + k * 0.6, 1.08], [1, 0, -0.05], [0, 0, -1]),
      })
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
      return stand(this, t, {
        lean: 0.24,
        look: [1.9 + 0.2 * a, 3.2, 0.95],
        r: down([2.1 + 0.12 * a, 3.26, 0.95 + 0.07 * Math.max(0, cos(t * 1.1))], [0, -1, -0.35], 0.7),
        l: down([1.78 + 0.1 * b, 3.28, 0.95 + 0.07 * Math.max(0, cos(t * 1.1 + 2.2))], [0, -1, -0.35], 0.7),
      })
    },
  },
}
// ---- Just being a person. Hands are given as [left, up, forward] of their own body.
const self = (j) => (v) => toRoom(j.pos, j.h, v),
  aim = (j) => (v) => toRoom([0, 0], j.h, v)
const hand = (j, at, fing, palm, curl = 0.5, pole) => ({ at: self(j)(at), fing: aim(j)(fing), palm: aim(j)(palm), curl, pole })
const HIP_R = (j) => hand(j, [-0.25, 1.03, 0.02], [0.5, -0.5, 0.7], [1, 0, 0], 0.4, [-1, 0.05, -0.5]),
  HIP_L = (j) => hand(j, [0.25, 1.03, 0.02], [-0.5, -0.5, 0.7], [-1, 0, 0], 0.4, [1, 0.05, -0.5]),
  POCKET_L = (j) => hand(j, [0.21, 0.94, 0.07], [-0.1, -1, 0.25], [-1, 0, 0], 0.2, [0.7, -0.1, -1])
const FOLD = (j) => ({ r: hand(j, [0.09, 1.1, 0.24], [1, 0.15, -0.15], [0, 0, -1], 0.4, [-0.7, -1, 0.1]), l: hand(j, [-0.09, 1.15, 0.26], [-1, 0.1, -0.15], [0, 0, -1], 0.4, [0.7, -1, 0.1]) })
const nod = (q, x, y = 0) => {
  q.head = [q.head[0] + x, q.head[1] + y, q.head[2]]
  return q
}
/** The phone, held to read: also on the way somewhere. */
const reading = (t) => ({ at: [-0.07, 1.2 + 0.004 * sin(t * 2), 0.27], pole: [-0.6, -1, -0.1], fing: [0.35, 0.55, 0.75], palm: [0.1, 0.75, -0.65], curl: 0.35 })
const texting = {
  f(t) {
    // both thumbs, then scrolls with one hand in the pocket, now and then looks up
    const two = ss(sin(t * 0.31 + 1.2) * 4),
      up = ss(sin(t * 0.47 - 1.4) * 8 - 6.5),
      R = reading(t)
    const q = stand(this, t, { lean: 0.05, hx: 0.035 * sin(t * 0.33), r: hand(this, R.at, R.fing, R.palm, R.curl, R.pole), l: POCKET_L(this) })
    const q2 = stand(this, t, { l: hand(this, [0.07, 1.19 + 0.012 * Math.abs(sin(t * 7)), 0.27], [-0.35, 0.55, 0.75], [-0.1, 0.75, -0.65], 0.4, [0.6, -1, -0.1]) })
    q.arm_l = blend(q, q2, two).arm_l
    return nod(q, 0.5 * (1 - up) + 0.02, 0.5 * up)
  },
}
const calling = {
  f(t) {
    // on the phone: nods, the free hand talks along
    const say = ss(sin(t * 0.55) * 3),
      w = sin(t * 2.6)
    const q = stand(this, t, {
      lean: 0.02,
      turn: 0.22 * sin(t * 0.38),
      hx: 0.045 * sin(t * 0.6),
      r: hand(this, [-0.15, 1.5, 0.07], [0.12, 1, 0.05], [1, 0, 0.1], 0.6, [-0.8, -0.8, 0.3]),
      l: HIP_L(this),
    })
    const q2 = stand(this, t, { l: hand(this, [0.24 + 0.05 * w, 1.17 + 0.05 * sin(t * 3.3), 0.3], [0.1, 0.35, 1], [-0.4, 1, 0], 0.25, [0.6, -1, -0.2]) })
    q.arm_l = blend(q, q2, say).arm_l
    return nod(q, 0.06 + 0.09 * Math.max(0, sin(t * 4)) * (1 - say), 0.18 * sin(t * 0.7))
  },
}
const sipping = {
  f(t) {
    const k = ss(sin(t * 0.85 - 1.3) * 4 - 2)
    const q = stand(this, t, {
      lean: 0.02 - 0.05 * k,
      hx: 0.03 * sin(t * 0.4),
      r: hand(this, [-0.15 + 0.03 * k, 1.13 + 0.28 * k, 0.24 - 0.1 * k], [0.5, 0.25 + 0.4 * k, 0.85 - 0.3 * k], [0.9, 0, -0.4], 0.8, [-0.8, -0.9, 0]),
      l: POCKET_L(this),
    })
    return nod(q, 0.08 - 0.3 * k, 0.45 * sin(t * 0.36) * (1 - k))
  },
}
const HUMAN = {
  text: { by: 'open', pos: [4.35, 2.45], h: 1.2, s: [14, 26], load: 'phone', self: 1, ...texting },
  textTable: { by: 'edge', pos: [5.6, 3.05], h: 2.5, s: [12, 22], load: 'phone', self: 1, ...texting },
  textDoor: { by: 'lane', pos: [2.75, 2.85], h: 0.5, s: [10, 18], load: 'phone', self: 1, ...texting },
  call: { by: 'open', pos: [3.95, 2.95], h: 0.9, s: [16, 28], load: 'call', self: 1, ...calling },
  callBack: { by: 'back', pos: [6.62, 1.25], h: 1.9, s: [14, 24], load: 'call', self: 1, ...calling },
  coffee: { by: 'edge', pos: [5.5, 2.45], h: 2.9, s: [14, 24], load: 'mug', self: 1, ...sipping },
  coffeeLeft: { by: 'left', pos: [2.55, 2.1], h: 0.7, s: [14, 24], load: 'mug', self: 1, ...sipping },
  // arms up, then shakes them out
  stretch: {
    by: 'open',
    pos: [4.25, 2.6],
    h: 1.35,
    s: [6, 8],
    self: 1,
    f(t) {
      const up = ss(t / 1.4) * (1 - ss((t - 4.2) / 1.1)),
        w = 0.05 * sin(t * 1.5)
      const q = stand(this, t, {})
      const q2 = stand(this, t, {
        r: hand(this, [-0.13, 1.93, 0.02], [0.3, 1, -0.1], [0.3, 0.2, 1], 0.6, [-1, 0.1, 0.4]),
        l: hand(this, [0.13, 1.93, 0.02], [-0.3, 1, -0.1], [-0.3, 0.2, 1], 0.6, [1, 0.1, 0.4]),
      })
      const o = blend(q, q2, up)
      o.spine = [o.spine[0] - 0.16 * up, o.spine[1] + 0.12 * up * sin(t * 1.3), o.spine[2] + w * 2 * up]
      return nod(o, -0.28 * up)
    },
  },
  // arms crossed in front of the whiteboard, then a hand on the chin
  board: {
    by: 'open',
    pos: [4.62, 1.55],
    h: -PI / 2,
    s: [12, 20],
    self: 1,
    f(t) {
      const k = ss(sin(t * 0.4 - 1) * 4),
        see = [4.4 + 0.5 * sin(t * 0.5), 0, 1.75 + 0.15 * sin(t * 0.8)]
      const q = stand(this, t, { lean: -0.02, look: see, hx: 0.03 * sin(t * 0.3), ...FOLD(this) })
      const q2 = stand(this, t, { look: see, r: hand(this, [-0.02, 1.4, 0.19], [0.25, 1, 0], [0.2, 0, -1], 0.8, [-0.4, -1, 0.3]) })
      q.arm_r = blend(q, q2, k).arm_r
      return nod(q, 0, 0.05)
    },
  },
  // hands on hips, looks over the room
  look: {
    by: 'lane',
    pos: [3.15, 2.9],
    h: 0.35,
    s: [7, 12],
    self: 1,
    f(t) {
      const k = sin(t * 0.62)
      return nod(stand(this, t, { lean: 0.01, hx: 0.03 * sin(t * 0.4), turn: 0.18 * k, r: HIP_R(this), l: HIP_L(this) }), 0.1, 0.75 * Math.sign(k) * Math.min(1, Math.abs(k) * 1.5))
    },
  },
}
/** Next to a machine: with someone at it, watches, points and nods; alone, brushes the chips off. */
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
      if (!company) {
        // one hand on the hip, the other sweeps over the machine, then steps back to look
        const k = ss(sin(t * 0.7 + 0.9) * 4 + 0.6),
          x = 0.09 * sin(t * 6),
          at = [b.pos[0] + (d[0] / n) * 0.52 - (d[1] / n) * x, b.pos[1] + (d[1] / n) * 0.52 + (d[0] / n) * x, 1.06]
        const o = { lean: 0.08 + 0.2 * k, look: [at[0], at[1], 1], lk: 0.8, l: HIP_L(this) },
          q = stand(this, t, { ...o, r: HIP_R(this) })
        return { ...q, arm_r: blend(q, stand(this, t, { ...o, r: down(at, [d[0] / n, d[1] / n, -0.3], 0.1) }), k).arm_r }
      }
      const talk = ss(sin(t * 0.42 - 0.6) * 4), // looks at them, then back at the tool
        pt = ss(sin(t * 0.42 + 1.4) * 4 - 1)
      const o = { lean: 0.05 + 0.08 * pt, look: b.see.map((v, i) => v + (b.who[i] - v) * talk), lk: 0.85, hx: 0.03 * sin(t * 0.5) }
      const q = stand(this, t, { ...o, ...FOLD(this) })
      q.head[0] += 0.1 * talk * Math.max(0, sin(t * 5)) // a nod
      const P = stand(this, t, {
        ...o,
        r: { at: [b.pos[0] + (d[0] / n) * 0.42, b.pos[1] + (d[1] / n) * 0.42, 1.18 + 0.02 * sin(t * 3)], fing: [d[0] / n, d[1] / n, -0.15], palm: [0, 0, -1], curl: 0.5 },
        l: HIP_L(this),
      })
      const both = blend(q, P, pt)
      return { ...q, arm_r: both.arm_r, arm_l: both.arm_l }
    },
  }
}

const WORKING = Object.keys(JOBS),
  LIFE = Object.keys(HUMAN),
  BY = ['lathe', 'mill', 'saw'],
  ALL = { ...JOBS, ...HUMAN }
const kind = (n) => n.replace(/[A-Z].*/, '') // the same thing in another spot

/** A change gets this long to reach every screen, so all of them act on it together. */
const LAG = 4
/** No Done after this long: forgotten, so the lead isn't stuck there all evening. */
const FORGOT = 3 * 3600
const until = (p) => (p.end ?? p.start + FORGOT) + LAG

export class Roamer {
  /** {k:'do', job, t0, until} at a job, {k:'go', ..., end} on the way to the next one,
   *  {k:'work', key, m, t0, until} making a part, or {k:'out', ...} leaving with it. */
  now = null
  last = []
  log = []
  told = '[]'
  clock = null
  from = 0
  called = new Set()
  seed = 0
  n = 0

  /** Every part being made or made today: {key, spot (null: not in this room), lead, start, end}. */
  set(log) {
    const s = JSON.stringify(log)
    if (s === this.told) return
    this.told = s
    this.log = log
    this.clock = null // the same evening again, with what's known now
  }
  get here() {
    return !!this.now
  }
  /** The part they're at a machine with, and since when. */
  get work() {
    return this.now?.k === 'work' ? this.now : null
  }

  rnd() {
    return seeded(this.seed, this.n++)
  }
  busy(t) {
    return [...new Set(this.log.filter((p) => !p.lead && p.spot && t >= p.start + LAG && t < until(p) && t < p.start + FORGOT).map((p) => p.spot))].sort()
  }
  calls() {
    return this.log.filter((p) => p.lead && p.spot)
  }
  /** Is a visit on? Not while they make a part in the other room. */
  inside(t) {
    return visiting(t) && !this.log.some((p) => p.lead && !p.spot && t >= p.start + LAG && t < until(p))
  }
  /** When they next come in, at t or later. */
  nextIn(t) {
    if (this.inside(t)) return t
    const all = [...visits(t).map((v) => v[0]), ...this.log.filter((p) => p.lead && !p.spot).map(until)].filter((x) => x > t).sort((a, b) => a - b)
    return all.find((x) => this.inside(x)) ?? Infinity
  }
  /** The next time there's something to see, from t on. */
  soon(t) {
    return Math.min(
      this.nextIn(t),
      ...this.calls()
        .map((p) => p.start + LAG)
        .filter((x) => x >= t),
    )
  }
  /** The last time before t when they came in from an empty room: the evening is played from there. */
  epoch(t) {
    const v = visits(t),
      c = this.calls().map((p) => [p.start + LAG, Math.max(until(p), p.start + 60) + 90])
    const all = [...v.map((x) => x[0]), ...c.map((x) => x[0]), ...this.log.filter((p) => p.lead && !p.spot).map(until)].filter((x) => x <= t).sort((a, b) => b - a)
    return all.find((x) => ![...v.map(([a, b]) => [a, b + 90]), ...c].some(([a, b]) => a < x && x < b)) ?? t
  }

  next(t) {
    const busy = this.busy(t),
      was = this.last
    // Company first: usually goes up to someone who is working.
    if (this.rnd() < 0.45) {
      const free = busy.filter((m) => !was.includes(m))
      if (free.length) return this.see(this.pick(free), true)
    }
    const ok = (n) => !was.includes(kind(n)) && !busy.includes(n) && !(busy.includes('saw') && ['sand', 'file', 'rack', 'callBack'].includes(n))
    // About half the time it's not work at all
    const n = this.pick((this.rnd() < 0.5 ? LIFE : [...WORKING, ...BY]).filter(ok))
    return ALL[n] ? this.note(kind(n), ALL[n]) : this.see(n, false)
  }
  pick(a) {
    return a[Math.floor(this.rnd() * a.length)]
  }
  note(n, job) {
    this.last = [n, ...this.last].slice(0, 4)
    return job
  }
  see(m, company) {
    return this.note(m, beside(m, company))
  }
  hold(job, t, had) {
    const [a, b] = job.s
    // Often keeps reading on the way to the next thing
    this.now = { k: 'do', job, t0: t, until: t + a + this.rnd() * (b - a), had: had === job.load, keep: job.load === 'phone' && this.rnd() < 0.6 }
  }

  /** Sets off to `job` (null: out of the door). */
  go(job, t, load) {
    const c = this.now,
      at = c?.job
    const names = route(at ? at.by : 'door', job ? job.by : 'door', this.busy(t).includes('saw'))
    let pts = names.map((n) => N[n])
    if (at) pts = [at.pos, ...(names.length > 1 || !job ? pts : [])]
    if (job) pts = [...pts, job.pos]
    // No doubling back to a point the feet are already at
    pts = pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.12)
    const path = makePath(pts),
      pl = plan(path)
    this.now = {
      k: 'go',
      from: at ? { pos: at.pos, h: at.h, q: at.f(t - c.t0), self: at.self } : null,
      job,
      path,
      pl,
      t0: t,
      load: load ?? (c?.k === 'do' && t >= c.until && c.keep ? 'phone' : undefined),
      end: t + (at ? TURN : 0) + pl.T + (job ? SETTLE : 0),
    }
  }
  /** At the PC to start part p, then at its machine until it's done. */
  start(p, t) {
    const w = WORK[p.spot],
      t0 = t + ready(p.spot) - ENTER // already inside
    this.now = { k: 'work', key: p.key, m: p.spot, at: t, t0, until: Math.max(until(p), t0 + 1), job: { by: BESIDE[p.spot].by, pos: w.pos, h: w.h, f: (x) => w.f(Math.max(0, x)) } }
  }
  arrive(t) {
    const { job, pc, load } = this.now
    if (pc) this.start(pc, t)
    else if (job) this.hold(job, t, load)
    else this.now = null
  }
  finish(t) {
    const c = this.now
    if (evening(t * 1000)) return this.go(this.note('sort', JOBS.sort), t, 'part') // puts it down and stays
    let end = t
    while (leaving(c.m, end - t, t - c.t0)) end += 0.5
    this.now = { k: 'out', m: c.m, t0: t, worked: t - c.t0, end }
  }

  /** What happens next, and when. */
  upcoming() {
    const c = this.now,
      own = c ? (c.end ?? c.until) : this.nextIn(this.clock)
    const p = this.calls().find((p) => p.start + LAG >= this.from && !this.called.has(p.key))
    if (p && c?.k !== 'work') {
      const t = Math.max(p.start + LAG, this.clock)
      // On the way somewhere: gets there first
      if (t <= own && c?.k !== 'go' && c?.k !== 'out')
        return {
          t,
          run: () => {
            this.called.add(p.key)
            if (until(p) <= t) return
            if (c?.job === JOBS.pc) return this.start(p, t)
            if (!c) this.fresh(t)
            this.go(JOBS.pc, t)
            this.now.pc = p
          },
        }
    }
    if (own === Infinity) return null
    return {
      t: own,
      run: () => {
        if (!c) {
          this.fresh(own)
          this.go(this.next(own), own)
        } else if (c.k === 'go') this.arrive(own)
        else if (c.k === 'work') this.finish(own)
        else if (c.k === 'out') this.now = null
        else this.go(this.inside(own) ? this.next(own) : null, own)
      },
    }
  }
  /** Just came in: from here on, the same choices on every screen. */
  fresh(t) {
    this.seed = Math.floor(t)
    this.n = 0
    this.last = []
  }
  /** Plays the evening up to t. */
  advance(t) {
    if (this.clock === null || t < this.clock || t - this.clock > 120) {
      this.from = this.clock = this.epoch(t)
      this.now = null
      this.called.clear()
    }
    for (let i = 0; i < 2000; i++) {
      const e = this.upcoming()
      if (!e || e.t > t) break
      this.clock = Math.max(this.clock, e.t)
      e.run()
    }
    this.clock = t
  }

  /** Where they are at t; null when not here, or at a machine (`work`). */
  frame(t) {
    this.advance(t)
    const c = this.now
    if (!c || c.k === 'work') return null
    if (c.k === 'out') {
      const f = leaving(c.m, t - c.t0, c.worked)
      return f && { ...f, near: 0 }
    }
    const own = (j) => (j?.self ? 0 : 1)
    if (c.k === 'do') {
      const { job } = c,
        lk = job.load ? (c.had ? 1 : ss((t - c.t0) / 0.6)) * (c.keep ? 1 : ss((c.until - t) / 0.5)) : 0
      return { pos: job.pos, h: job.h, q: job.f(t - c.t0), a: 1, sh: 1, near: own(job), load: job.load, lk }
    }
    const { from, job, path, pl, load } = c,
      a0 = c.t0 + (from ? TURN : 0),
      g = from ? t - a0 : Math.max(0, t - a0)
    const step = (x) => {
      const w = walk(path, ...pl.at(x), load)
      if (load === 'phone') {
        w.q.arm_r = reading(t)
        w.q.head = [0.42, w.q.head[1] * 0.4, 0]
      }
      return w
    }
    const lk = load ? 1 : 0
    if (g < 0) {
      const k = (t - c.t0) / TURN
      return { ...pivot(from.pos, from.h, path.head(0), from.q, step(0).q, k), a: 1, sh: 1 - 0.65 * ss(k), load, lk: load === 'phone' ? 1 : lk * ss(k * 2), near: from.self ? 0 : 1 - ss(k) }
    }
    if (!job) return g > pl.T ? null : { ...step(g), a: 1 - ss((g - pl.T + 0.7) / 0.5), sh: 0.35, load, lk, near: 0 }
    const k = step(g),
      u = ss((g - pl.T + 0.25) / (SETTLE + 0.25))
    let { q, h } = k
    if (u > 0) {
      h += Math.atan2(sin(job.h - h), cos(job.h - h)) * u
      q = blend(q, job.f(0), u)
      q.leg_l.at[1] += 0.035 * sin(PI * cl(u * 2))
      q.leg_r.at[1] += 0.035 * sin(PI * cl(u * 2 - 1))
    }
    return { pos: k.pos, h, q, a: from ? 1 : ss(g / 0.4), sh: 0.35 + 0.65 * u, load, lk: load === job.load ? lk : lk * (1 - ss(u * 1.6)), near: u * own(job) }
  }
}
