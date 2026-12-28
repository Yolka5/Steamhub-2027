import { MOVE, leverTip, wheelKnob, sawGrip } from './motion.js'
import { V, eul } from './rig.js'
const { add, sub, mul, norm, lerp, len } = V
const PI = Math.PI,
  cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  ss = (x) => {
    x = cl(x)
    return x * x * (3 - 2 * x)
  },
  mix = (a, b, t) => a + (b - a) * t
const HIP = 0.951,
  ANK = 0.197
/** Room (x right, y toward you, z up) <-> their own frame (left, up, forward). h = heading in the room's xy. */
const fwd = (h) => [Math.cos(h), Math.sin(h)],
  lft = (h) => [Math.sin(h), -Math.cos(h)]
export const toRoom = (pos, h, v) => {
  const f = fwd(h),
    l = lft(h)
  return [pos[0] + l[0] * v[0] + f[0] * v[2], pos[1] + l[1] * v[0] + f[1] * v[2], v[1]]
}
const toLoc = (pos, h, w) => {
  const dx = w[0] - pos[0],
    dy = w[1] - pos[1],
    f = fwd(h),
    l = lft(h)
  return [dx * l[0] + dy * l[1], w[2], dx * f[0] + dy * f[1]]
}
const dirLoc = (h, d) => toLoc([0, 0], h, d)
const yawOf = (h, hh) => {
  // room heading hh seen from heading h, as a turn to their left
  const f = fwd(hh),
    v = toLoc([0, 0], h, [f[0], f[1], 0])
  return Math.atan2(v[0], v[2])
}
const foot = (x, z, yaw, pitch = 0, lift = 0) => ({ at: [x, lift, z], yaw, pitch })
const look = (from, to, k = 0.8) => {
  const d = sub(to, from)
  return [Math.atan2(-d[1], Math.hypot(d[0], d[2])) * k, Math.atan2(d[0], d[2]) * k, 0]
}
// ---- standing and working. st = {pos,h,feet:[[x,z,yaw]..]}; targets in room metres
export function stand(st, t, o) {
  const { pos, h } = st,
    L = (v) => toLoc(pos, h, v),
    sway = Math.sin(t * 0.9) * 0.012 + Math.sin(t * 0.37 + 1) * 0.012
  const hip = [sway + (o.hx || 0), HIP - 0.022 - (o.dip || 0) + Math.sin(t * 1.7) * 0.002, o.hz || 0]
  const q = {
    pelvis: hip,
    hip: [(o.lean || 0) * 0.35, o.turn || 0, -sway * 1.2],
    spine: [(o.lean || 0) - 0.05 + Math.sin(t * 1.7) * 0.008, (o.turn || 0) * 1.2 + (o.tw || 0), o.roll || 0],
    head: [0, 0, 0],
  }
  const hp = [hip[0], 1.62, hip[2] + Math.sin(q.spine[0]) * 0.5]
  q.head = o.look ? look(hp, L(o.look), o.lk ?? 0.75) : [-0.05, 0, 0]
  const f = o.feet || [
    [0.13, 0.03, 0.18],
    [-0.13, -0.04, -0.22],
  ]
  q.leg_l = foot(...f[0])
  q.leg_r = foot(...f[1])
  for (const s of ['l', 'r']) {
    const a = o[s],
      sg = s === 'l' ? 1 : -1
    if (!a) {
      q['arm_' + s] = { at: [sg * 0.27, 0.86, 0.06], pole: [sg * 0.5, -0.2, -1], fing: norm([sg * -0.02, -1, 0.18]), palm: [-sg, 0, -0.15], curl: 0.12 }
      continue
    }
    q['arm_' + s] = { at: L(a.at), pole: a.pole || [sg * 0.55, -1, -0.25], fing: norm(dirLoc(h, a.fing)), palm: norm(dirLoc(h, a.palm)), curl: (a.curl ?? 0.7) * 0.35 }
  }
  return q
}
// a hand on something: the wrist sits back from the grip point
export const grip = (g, fing, palm, curl = 0.85, back = 0.085) => {
  const f = norm(fing)
  return { at: [g[0] - f[0] * back, g[1] - f[1] * back, g[2] - f[2] * back], fing: f, palm, curl }
}
const burst = (t, on, off) => {
  const k = t % (on + off)
  return { n: Math.floor(t / (on + off)), k: Math.min(k, on), go: k < on, u: k / on }
}
export const WORK = {
  lathe: {
    pos: [1.2, 1.12],
    h: PI,
    f(t) {
      // left hand winds the carriage wheel, right hand on the feed lever, eyes on the tool
      const k = MOVE.lathe(t),
        w = wheelKnob(k)
      return stand(this, t, {
        lean: 0.2,
        tw: 0.1,
        look: [0.38, 1.3, 1.05],
        hx: k.go * 0.35,
        l: grip([w[0] + 0.02, w[1], w[2]], [-1, -0.1, -0.25], [0, -0.25, -1]),
        r: grip([0.87, 0.9 + k.go, 1.03], [-1, 0.25, -0.2], [0, 0.1, -1]),
        feet: [
          [0.17, 0.1, 0.15],
          [-0.15, -0.1, -0.3],
        ],
      })
    },
  },
  mill: {
    pos: [3.4, 1.78],
    h: -PI / 2,
    f(t) {
      // right hand on the quill lever, left on the cross feed wheel
      const k = MOVE.mill(t)
      return stand(this, t, {
        lean: 0.1 + 0.06 * k.down,
        tw: -0.1,
        look: [3.2, 1.13, 1.12],
        lk: 0.8,
        r: grip(leverTip(k.down), [-0.2, -1, 0.05], [0, 0.1, -1]),
        l: grip([3.2 + 0.05 * Math.cos(k.wheel), 1.35, 1 + 0.05 * Math.sin(k.wheel)], [0.2, -1, -0.1], [0.2, -0.1, -1]),
        feet: [
          [0.14, 0.12, 0.12],
          [-0.16, -0.08, -0.25],
        ],
      })
    },
  },
  saw: {
    pos: [5.64, 1.13],
    h: -PI / 2,
    f(t) {
      // left hand holds the tube against the fence, right hand brings the saw down
      const k = MOVE.saw(t)
      return stand(this, t, {
        lean: 0.14 + 0.1 * k.down,
        tw: 0.08,
        look: [5.83, 0.45, 0.95],
        lk: 0.85,
        r: grip(sawGrip(k.down), [-0.1, -1, -0.1], [-0.3, 0, -1]),
        l: grip([5.52, 0.42, 0.97], [0.15, -1, -0.45], [0, -0.3, -1], 0.2),
        feet: [
          [0.12, 0.14, 0.1],
          [-0.17, -0.12, -0.35],
        ],
      })
    },
  },
  cnc: {
    pos: [1.8, 2.5],
    h: -PI / 2,
    f(t, job) {
      // hands on the frame, following the cutter
      const k = ss((Math.sin(t * 0.55) - 0.2) / 0.6),
        c = MOVE.cnc(t, job)
      return stand(this, t, {
        lean: 0.16 + 0.1 * k,
        tw: 0.1,
        hx: 0.02,
        look: [1.46 + c.x, 1.38 + c.y, 0.98],
        lk: 0.85,
        r: grip([2.05, 2.0, 1.03], [0.05, -1, -0.3], [0, -0.3, -1], 0.3),
        l: grip([1.52, 2.04, 0.95], [0.1, -1, -0.2], [0, -0.15, -1], 0.25),
        feet: [
          [0.15, 0.13, 0.12],
          [-0.13, -0.09, -0.28],
        ],
      })
    },
  },
  pc: {
    pos: [0.78, 4.46],
    h: PI,
    f(t) {
      // tapping Start on the wall screen
      const b = burst(t, 0.62, 0.18),
        d = Math.sin(PI * b.u),
        T = [
          [4.4, 1.2],
          [4.36, 1.33],
          [4.52, 1.26],
        ],
        tx = lerp(T[b.n % 3], T[(b.n + 1) % 3], ss(b.u / 0.4))
      return stand(this, t, { lean: 0.06, look: [0.15, 4.42, 1.28], r: { at: [0.32 - 0.04 * d, tx[0] - 0.03, tx[1] - 0.02], fing: [-1, 0.05, 0.12], palm: [0, 0.2, -1], curl: 0.35 } })
    },
  },
}
// ---- walking a path
export function makePath(pts) {
  const P = []
  const n = pts.length,
    g = (i) => pts[cl(i, 0, n - 1)]
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < 40; k++) {
      const t = k / 40,
        a = g(i - 1),
        b = g(i),
        c = g(i + 1),
        d = g(i + 2)
      P.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)))
    }
  P.push(pts[n - 1])
  const S = [0]
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]))
  const total = S.at(-1)
  const at = (s) => {
    s = cl(s, 0, total)
    let i = 1
    while (i < S.length - 1 && S[i] < s) i++
    const t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1)
    return [mix(P[i - 1][0], P[i][0], t), mix(P[i - 1][1], P[i][1], t)]
  }
  const head = (s) => {
    const a = at(s - 0.16),
      b = at(s + 0.16)
    return Math.atan2(b[1] - a[1], b[0] - a[0])
  }
  return { at, head, total }
}

// Joint angles over one step cycle, from published gait-lab averages for normal walking (degrees, every 5%).
// 0 = heel strike. Thigh from vertical, knee bend, and the foot's own pitch (+ = heel up).
const THIGH = [24, 23, 21, 17, 12, 7, 2, -3, -8, -12, -14, -13, -7, 2, 12, 20, 25, 28, 28, 26],
  KNEE = [4, 12, 17, 17, 14, 10, 7, 5, 5, 8, 14, 25, 39, 54, 61, 59, 48, 31, 13, 4],
  PITCH = [-20, -9, 0, 0, 0, 0, 0, 2, 6, 13, 24, 38, 54, 58, 48, 32, 14, -2, -13, -20]
const D2 = PI / 180,
  cyc = (T, f) => {
    const n = T.length,
      x = (((f % 1) + 1) % 1) * n,
      i = Math.floor(x),
      t = x - i,
      g = (k) => T[(i + k + n) % n],
      a = g(-1),
      b = g(0),
      c = g(1),
      d = g(2)
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t) * D2
  }
const L1 = 0.427,
  L2 = 0.437,
  AY = 0.089,
  AZ = 0.018,
  BZ = 0.145
/** Ankle seen from the hip, and how far below it the sole reaches. */
function legAt(f, m) {
  const th = cyc(THIGH, f) * m + (1 - m) * 0.1,
    kn = cyc(KNEE, f) * m + (1 - m) * 0.16,
    pt = cyc(PITCH, f) * m,
    z = L1 * Math.sin(th) + L2 * Math.sin(th - kn),
    y = -L1 * Math.cos(th) - L2 * Math.cos(th - kn)
  const c = Math.cos(pt),
    sn = Math.sin(pt),
    low = Math.min(-AY * c - (BZ - AZ) * sn, -AY * c + 0.068 * sn) // ball, heel
  return { z, y, pt, low: y + low }
}
const ripple = (f, m) => -Math.min(legAt(f, m).low, legAt(f + 0.5, m).low)
const hipH = (f, m) => {
  let a = 0
  for (let i = -3; i <= 3; i++) a += ripple(f + i * 0.022, m)
  return a / 7
}
// stride length that keeps the standing foot still
export const LC = (() => {
  let n = 0,
    sx = 0,
    sy = 0,
    xx = 0,
    xy = 0
  for (let f = 0.06; f <= 0.5; f += 0.01) {
    const l = legAt(f, 1),
      z = l.z + (l.pt > 0 ? (BZ - AZ) * (Math.cos(l.pt) - 1) + AY * Math.sin(l.pt) : 0)
    n++
    sx += f
    sy += z
    xx += f * f
    xy += f * z
  }
  return -(n * xy - sx * sy) / (n * xx - sx * sx)
})()
const flatAt = (x, y, z, yaw, pitch) => {
  // ankle -> where the flat foot would stand (what the rig takes)
  const c = Math.cos(pitch),
    sn = Math.sin(pitch),
    pz = pitch > 0 ? BZ : AZ - 0.05,
    ry = AY,
    rz = AZ - pz,
    oy = ry * c - rz * sn,
    oz = pz - AZ + ry * sn + rz * c
  return { at: [x - oz * Math.sin(yaw), y - oy, z - oz * Math.cos(yaw)], yaw, pitch }
}
/** ph: step cycle, m: how full the stride is (0 standing .. 1), carry: which load is in the right hand. */
export function walk(path, s, ph, m, carry) {
  const pos = path.at(s),
    h = path.head(s),
    c = Math.cos(2 * PI * ph),
    sn = Math.sin(2 * PI * ph),
    H = hipH(ph, m)
  const turn = cl(yawOf(h, path.head(s + 0.35)), -0.5, 0.5),
    side = 0.018 * Math.sin(2 * PI * (ph - 0.05)) * m
  const q = {
    pelvis: [side, H + 0.005, 0],
    hip: [0.03, -0.075 * c * m, 0.05 * Math.sin(2 * PI * (ph - 0.02)) * m],
    spine: [0.035, 0.085 * c * m + turn * 0.25, -0.02 * sn * m],
    head: [-0.04, cl(yawOf(h, path.head(s + 0.6)), -0.7, 0.7) * 0.75, 0],
  }
  for (const [k, sg, off] of [
    ['l', 1, 0],
    ['r', -1, 0.5],
  ]) {
    const f = ph + off,
      l = legAt(f, m),
      hx = sg * 0.109 * Math.cos(q.hip[1]),
      hz = -sg * 0.109 * Math.sin(q.hip[1])
    q['leg_' + k] = flatAt(sg * 0.068 + side * 0.2, H + l.y, l.z + hz * 0.5, sg * 0.1, l.pt)
    const load = k === 'r' && carry ? 0.35 : 1,
      A = (-4 - 19 * Math.cos(2 * PI * (f - 0.02))) * D2 * m * load,
      E = (17 - 13 * Math.cos(2 * PI * (f - 0.06))) * D2 * (load < 1 ? 0.7 : 1)
    const u = [sg * 0.13, -Math.cos(A), Math.sin(A)],
      w = norm([sg * 0.03, -Math.cos(A + E), Math.sin(A + E)]),
      sh = [q.pelvis[0] + sg * 0.19, H + 0.453, 0.015 - sg * 0.19 * Math.sin(q.hip[1] + q.spine[1]) * 0.6]
    q['arm_' + k] = { at: add(sh, add(mul(norm(u), 0.253), mul(w, 0.262))), pole: [sg * 0.25, -0.15, -1], fing: w, palm: [-sg, 0, -0.12], curl: 0.1 }
  }
  return { pos, h, q }
}
/** Time -> distance, step cycle and stride along a route. */
export function plan(path) {
  const V = 1.32,
    A = 0.55,
    T = path.total / V + A,
    dt = 1 / 120,
    out = []
  let s = 0,
    ph = 0.32
  for (let t = 0; t <= T + dt; t += dt) {
    const v = V * Math.min(1, ss(t / A / 1.0), ss((T - t) / A)),
      m = 0.42 + 0.58 * Math.min(1, v / V)
    out.push([Math.min(s, path.total), ph, m * Math.min(1, (v / V) * 3)])
    s += v * dt
    ph += (v * dt) / (LC * m)
  }
  const k = path.total / s
  for (const o of out) o[0] *= k
  // end with the feet side by side
  return {
    T,
    at: (t) => {
      const x = cl(t / dt, 0, out.length - 1.001),
        i = Math.floor(x)
      return out[i].map((a, j) => mix(a, out[i + 1][j], x - i))
    },
  }
}
export function blend(a, b, t) {
  const num = (x, y) =>
    typeof x === 'number' ? mix(x, y, t) : Array.isArray(x) ? x.map((v, i) => mix(v, y[i], t)) : Object.fromEntries(Object.keys(x).map((k) => [k, num(x[k] ?? y[k], y[k] ?? x[k])]))
  const o = num(a, b)
  for (const k of ['arm_l', 'arm_r']) {
    o[k].fing = norm(o[k].fing)
    o[k].palm = norm(o[k].palm)
  }
  return o
}
export const ROUTES = {
  lathe: makePath([
    [0.78, 4.46],
    [1.5, 4.35],
    [2.5, 4.05],
    [2.95, 3.35],
    [2.75, 2.35],
    [2.0, 1.4],
    [1.2, 1.12],
  ]),
  mill: makePath([
    [0.78, 4.46],
    [1.6, 4.4],
    [2.6, 4.15],
    [3.2, 3.35],
    [3.27, 2.5],
    [3.4, 1.78],
  ]),
  saw: makePath([
    [0.78, 4.46],
    [1.6, 4.4],
    [2.7, 4.05],
    [3.9, 3.0],
    [5.0, 2.15],
    [5.7, 1.72],
    [5.64, 1.13],
  ]),
  cnc: makePath([
    [2.02, 5.75],
    [2.03, 4.7],
    [2.02, 3.8],
    [1.9, 3.1],
    [1.8, 2.5],
  ]),
}

const OUT = {
  lathe: [
    [1.2, 1.12],
    [2.0, 1.45],
    [2.75, 2.35],
    [2.9, 3.4],
    [2.3, 4.4],
    [1.25, 5.0],
    [1.06, 6.1],
  ],
  mill: [
    [3.4, 1.78],
    [3.1, 2.7],
    [2.7, 3.7],
    [1.8, 4.7],
    [1.1, 5.3],
    [1.06, 6.1],
  ],
  saw: [
    [5.64, 1.13],
    [5.5, 1.8],
    [4.6, 2.7],
    [3.2, 4.0],
    [1.8, 4.85],
    [1.12, 5.4],
    [1.06, 6.1],
  ],
  cnc: [
    [1.8, 2.5],
    [1.98, 3.2],
    [2.03, 4.1],
    [2.02, 5.75],
  ],
}
const OUTS = Object.fromEntries(Object.entries(OUT).map(([k, v]) => [k, makePath(v)])),
  PL = new Map([...Object.values(ROUTES), ...Object.values(OUTS)].map((r) => [r, plan(r)]))
export const LOAD = { lathe: 'bar', mill: 'block', saw: 'tube', cnc: 'plate' }
export const TURN = 1.05,
  SETTLE = 0.9
// In through the door and up to the PC
const COME = makePath([
    [1.06, 6.1],
    [1.1, 5.35],
    [0.78, 4.46],
  ]),
  COME_PL = plan(COME)
/** Seconds from the door to standing at the PC. */
export const ENTER = COME_PL.T + SETTLE
const PCT = 1.7,
  T0 = (m) => (m === 'cnc' ? 0 : ENTER + PCT + TURN)
/** Seconds from Start to standing at the machine, and from there to working. */
export const arrival = (m) => T0(m) + PL.get(ROUTES[m]).T
export const ready = (m) => arrival(m) + SETTLE
// four small steps on the spot, a quarter turn each, so the legs never cross
export function pivot(pos, h0, h1, from, to, k) {
  const d = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)),
    D = Math.abs(Math.abs(d) - PI) < 0.25 ? -Math.abs(d) : d,
    h = h0 + D * ss(k),
    q = blend(from, to, ss(k * 1.3)),
    lead = D < 0 ? 0 : 1
  for (const [s, i] of [
    ['l', 0],
    ['r', 1],
  ]) {
    const o = i === lead ? 0 : 0.24,
      u1 = ss((k - o) / 0.28),
      u2 = ss((k - o - 0.46) / 0.28),
      up = Math.sin(PI * cl((k - o) / 0.28)) + Math.sin(PI * cl((k - o - 0.46) / 0.28)),
      hh = h0 + (D * (u1 + u2)) / 2,
      sg = i ? -1 : 1
    const p = toRoom([0, 0], hh, [sg * 0.09, 0, 0]),
      l = toLoc([0, 0], h, p),
      t = foot(l[0], l[2], yawOf(h, hh) + sg * 0.12, 0.2 * up, 0.045 * up),
      e = ss(k / 0.12),
      z = ss((k - 0.88) / 0.12),
      A = from['leg_' + s],
      B = to['leg_' + s]
    q['leg_' + s] =
      k < 0.5 ? { at: lerp(A.at, t.at, e), yaw: mix(A.yaw, t.yaw, e), pitch: mix(A.pitch, t.pitch, e) } : { at: lerp(t.at, B.at, z), yaw: mix(t.yaw, B.yaw, z), pitch: mix(t.pitch, B.pitch, z) }
  }
  q.head[1] += 0.3 * Math.sin(PI * ss(k)) * Math.sign(-D) * -1
  return { pos, h, q }
}
/** Where the person on machine m is, t seconds after Start: door, PC, machine. w: seconds of real work so far. */
export function person(m, t, job) {
  const w = WORK[m],
    path = ROUTES[m],
    a0 = T0(m),
    pl = PL.get(path),
    load = LOAD[m]
  if (t < ENTER && m !== 'cnc') {
    const { pos, h, q } = walk(COME, ...COME_PL.at(t)),
      u = ss((t - COME_PL.T + 0.25) / (SETTLE + 0.25))
    const o = u > 0 ? blend(q, WORK.pc.f(0), u) : q
    if (u > 0) {
      o.leg_l.at[1] += 0.035 * Math.sin(PI * cl(u * 2))
      o.leg_r.at[1] += 0.035 * Math.sin(PI * cl(u * 2 - 1))
    }
    return { pos, h: h + Math.atan2(Math.sin(WORK.pc.h - h), Math.cos(WORK.pc.h - h)) * u, q: o, a: ss(t / 0.4), sh: mix(0.35, 1, u), load, lk: 0 }
  }
  if (t < a0 - TURN && m !== 'cnc') return { pos: WORK.pc.pos, h: WORK.pc.h, q: WORK.pc.f(t - ENTER), a: 1, sh: 1, load, lk: 0 }
  if (t < a0) {
    const k = (t - ENTER - PCT) / TURN,
      g = pivot(WORK.pc.pos, WORK.pc.h, path.head(0), WORK.pc.f(PCT), walk(path, ...pl.at(0), load).q, k)
    return { ...g, a: 1, sh: mix(1, 0.35, ss(k)), load, lk: ss(k * 2) }
  }
  if (t >= ready(m)) return { pos: w.pos, h: w.h, q: w.f(t - ready(m), job), a: 1, sh: 1 }
  const k = walk(path, ...pl.at(t - a0), load),
    u = ss((t - arrival(m) + 0.25) / (SETTLE + 0.25))
  let q = k.q,
    h = k.h
  if (u > 0) {
    h += Math.atan2(Math.sin(w.h - h), Math.cos(w.h - h)) * u
    q = blend(q, w.f(0, job), u)
    // step into the working stance instead of sliding
    q.leg_l.at[1] += 0.035 * Math.sin(PI * cl(u * 2))
    q.leg_r.at[1] += 0.035 * Math.sin(PI * cl(u * 2 - 1))
  }
  return { pos: k.pos, h, q, a: m === 'cnc' ? ss(t / 0.4) : 1, sh: mix(0.35, 1, u), load, lk: 1 - ss(u * 1.6) }
}
/** Done: t seconds after finishing (having worked wt seconds), turn around and walk out with the part. */
export function leaving(m, t, wt, job) {
  const w = WORK[m],
    path = OUTS[m],
    pl = PL.get(path),
    load = 'part',
    q0 = w.f(wt, job)
  if (t < TURN) return { ...pivot(w.pos, w.h, path.head(0), q0, walk(path, ...pl.at(0), load).q, t / TURN), a: 1, sh: mix(1, 0.35, ss(t / TURN)), load, lk: ss((t / TURN) * 2) }
  const g = t - TURN
  if (g > pl.T) return null
  return { ...walk(path, ...pl.at(g), load), a: 1 - ss((g - pl.T + 0.7) / 0.5), sh: 0.35, load, lk: 1 }
}
export const working = (m, t, job) => ({ pos: WORK[m].pos, h: WORK[m].h, q: WORK[m].f(t, job), a: 1, sh: 1 })
/** Hours with no Done: a faded person standing back, looking around. */
export function waiting(m, t) {
  const w = WORK[m],
    k = Math.sin(t * 0.6)
  return { pos: w.pos, h: w.h, a: 0.34, sh: 1, q: { ...stand(w, t, { lean: 0.02 }), head: [0.05, 0.75 * Math.sign(k) * Math.min(1, Math.abs(k) * 1.6), 0] } }
}
/** The same person, clumsy: trips on the way, and knocks a hand while working. */
export function clumsy(f, t) {
  const work = f.sh === 1 && !f.lk,
    [every, at, len] = work ? [8, 4.5, 2.4] : [2.9, 0.7, 1.15],
    u = ((t % every) - at) / len
  if (u <= 0 || u >= 1) return f
  const q = f.q,
    up = Math.sin(PI * u),
    k = ss(u / 0.18) * (1 - ss((u - 0.55) / 0.45)),
    out = (s, a) => ({ ...a, fing: norm(a.fing), palm: norm(a.palm), at: lerp(q['arm_' + s].at, a.at, k), pole: lerp(q['arm_' + s].pole, a.pole, k) })
  if (work) {
    // ow: pulls the hand back, shakes it, looks at it
    const x = 0.05 * Math.sin(t * 24) * k
    const l = out('l', { at: [0.1 + x, 1.25, 0.24], pole: [0.8, -0.8, -0.2], fing: [-0.2, 0.5 + x * 6, 0.8], palm: [0, 0.6, -0.8], curl: 0.1 })
    return { ...f, q: { ...blend(q, { ...q, arm_l: l }, k), head: [mix(q.head[0], 0.4, k), mix(q.head[1], 0.15, k), 0] } }
  }
  // a trip: folds forward, arms fly out, catches it
  const w = Math.sin(t * 13) * 0.12
  const o = {
    ...q,
    pelvis: [q.pelvis[0], q.pelvis[1] - 0.09 * k, q.pelvis[2] + 0.05 * k],
    hip: [q.hip[0] + 0.12 * k, q.hip[1], q.hip[2] + 0.1 * Math.sin(u * 9) * k],
    spine: [q.spine[0] + 0.5 * k, q.spine[1], q.spine[2] + 0.18 * Math.sin(u * 9) * k],
    head: [q.head[0] - 0.1 * up, q.head[1], 0],
  }
  o.arm_l = out('l', { at: [0.58, 1.38 + w, 0.36], pole: [0.5, -0.6, -1], fing: [0.8, 0.3, 0.5], palm: [0, -1, 0.2], curl: 0.05 })
  if (!f.lk) o.arm_r = out('r', { at: [-0.58, 1.42 - w, 0.3], pole: [-0.5, -0.6, -1], fing: [-0.8, 0.3, 0.5], palm: [0, -1, 0.2], curl: 0.05 })
  return { ...f, q: o }
}
