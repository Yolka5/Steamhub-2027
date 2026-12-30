// The made-up crew (who.ts) fooling around at their machines.
import { V } from './rig.js'
import { blend } from './moves.js'
const { norm } = V
const PI = Math.PI
const ss = (x) => {
  x = Math.min(1, Math.max(0, x))
  return x * x * (3 - 2 * x)
}
const arm = (sg, x, y, z, fing = [0, 1, 0]) => ({ at: [sg * x, y, z], pole: [sg, -0.4, -0.4], fing: norm(fing), palm: norm([-sg * 0.2, 0.1, 1]), curl: 0.1 })
const leg = (sg, lift = 0, z = 0, pitch = 0) => ({ at: [sg * 0.13, lift, z], yaw: sg * 0.2, pitch })
const base = (up = 0) => ({ pelvis: [0, 0.915 + up, 0], hip: [0, 0, 0], spine: [0, 0, 0], head: [0, 0, 0], leg_l: leg(1, up), leg_r: leg(-1, up), arm_l: arm(1, 0.3, 0.9, 0.1, [0, -1, 0.2]), arm_r: arm(-1, 0.3, 0.9, 0.1, [0, -1, 0.2]) })

const MOVES = [
  // Hands up, side to side
  (t) => {
    const s = Math.sin(t * 7), q = base()
    q.pelvis = [0.07 * s, 0.9 - 0.03 * Math.abs(s), 0]
    q.hip = [0, 0, -0.16 * s]
    q.spine = [0, 0.15 * s, 0.22 * s]
    q.head = [-0.1, 0, 0.25 * s]
    q.arm_l = arm(1, 0.32 - 0.22 * s, 1.95, 0.08, [-0.4 * s, 1, 0])
    q.arm_r = arm(-1, 0.32 + 0.22 * s, 1.95, 0.08, [-0.4 * s, 1, 0])
    return { q }
  },
  // Disco: finger to the ceiling, finger to the floor
  (t) => {
    const s = ss((Math.sin(t * 5.5) + 0.5)), q = base()
    q.pelvis = [0.06 - 0.12 * s, 0.9, 0]
    q.hip = [0, 0.2 - 0.4 * s, 0.12]
    q.spine = [0, 0.35 - 0.7 * s, 0.1]
    q.head = [-0.35 * s, -0.3 * s, 0]
    q.arm_r = arm(-1, 0.55 * s - 0.2 * (1 - s), 0.95 + 0.95 * s, 0.2, [-0.6 * s + 0.4 * (1 - s), s * 2 - 1, 0.2])
    q.arm_l = { ...arm(1, 0.24, 1.02, 0.02, [-1, -0.3, 0]), pole: [1, 0, -0.5] }
    return { q }
  },
  // A spin on the spot, arms out
  (t, u) => {
    const q = base(0)
    q.arm_l = arm(1, 0.68, 1.45, 0, [1, 0.1, 0])
    q.arm_r = arm(-1, 0.68, 1.45, 0, [-1, 0.1, 0])
    q.leg_r = leg(-1, 0.28, -0.12, 0.5)
    return { q, turn: 6 * PI * ss(u) }
  },
  // Star jumps
  (t) => {
    const j = Math.max(0, Math.sin(t * 8)), q = base(0.24 * j)
    if (!j) q.pelvis[1] -= 0.07 * Math.abs(Math.sin(t * 8))
    const w = 0.13 + 0.2 * j
    q.leg_l.at[0] = w
    q.leg_r.at[0] = -w
    q.arm_l = arm(1, 0.3 + 0.25 * j, 0.95 + 0.24 * j + 0.75 * j, 0.05, [0.5, j * 2 - 1, 0])
    q.arm_r = arm(-1, 0.3 + 0.25 * j, 0.95 + 0.24 * j + 0.75 * j, 0.05, [-0.5, j * 2 - 1, 0])
    return { q }
  },
]
const EVERY = 8, LEN = 4.6
/** Person `i` of the crew, t seconds in. Null when they behave. */
export function silly(f, t, i) {
  if (f.sh !== 1 || f.lk) return null
  const x = t + i * 2.7, u = ((x % EVERY) - 1.5) / LEN
  if (u <= 0 || u >= 1) return null
  const m = MOVES[(Math.floor(x / EVERY) + i) % MOVES.length](t, u)
  const k = ss(u / 0.1) * (1 - ss((u - 0.9) / 0.1))
  return { ...f, h: f.h + (m.turn ?? 0), q: blend(f.q, m.q, k) }
}
