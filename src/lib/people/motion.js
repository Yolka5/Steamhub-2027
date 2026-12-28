// What each running machine does, t seconds into the work. The room and the hands read the same numbers, so they touch.
const PI = Math.PI,
  cl = (x) => Math.min(1, Math.max(0, x)),
  ss = (x) => {
    x = cl(x)
    return x * x * (3 - 2 * x)
  }
const cycle = (t, on, off) => {
  const k = t % (on + off)
  return cl(k / on)
}
export const REST = { lathe: { spin: 0, go: 0, wheel: 0 }, mill: { down: 0, wheel: 0 }, saw: { down: 0 }, cnc: { x: -0.4, y: -1.08, cut: 0, z: 1 } }
// Where the spindle parks, from the plate's middle.
const HOME = [-0.4, -1.08]
/** A cutting job: strokes on the plate (metres from its middle, y towards the viewer) with their timing. */
export function makeJob(strokes, plate) {
  let len = 0
  for (const S of strokes) for (let i = 1; i < S.length; i++) len += Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1])
  // Any part takes about 45 seconds on the map, then starts over.
  const v = Math.max(0.04, len / 45),
    seg = []
  let at = 0,
    p = HOME
  const hop = (a, b) => {
    const l = Math.max(0.12, Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.55)
    seg.push({ a, b, s: at, l, up: true })
    at += l
  }
  for (const S of strokes) {
    hop(p, S[0])
    for (let i = 1; i < S.length; i++) {
      const l = Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]) / v
      if (l > 0) {
        seg.push({ a: S[i - 1], b: S[i], s: at, l, up: false })
        at += l
      }
    }
    p = S.at(-1)
  }
  hop(p, HOME)
  return { seg, total: at + 2, plate }
}
export const MOVE = {
  lathe(t) {
    const c = cycle(t, 5.2, 1.6),
      b = c < 0.8 ? ss(c / 0.8) : 1 - ss((c - 0.8) / 0.2)
    return { spin: t * 7, go: b * 0.15, wheel: b * 2 * PI * 2.5 }
  },
  mill(t) {
    const c = cycle(t, 3.2, 0.8),
      d = c < 0.6 ? ss(c / 0.6) : 1 - ss((c - 0.6) / 0.4)
    return { down: d, wheel: Math.sin(t * 0.5) * 1.2 }
  },
  saw(t) {
    const c = cycle(t, 3.2, 1.1)
    return { down: c < 0.65 ? ss(c / 0.65) : 1 - ss((c - 0.65) / 0.35) }
  },
  cnc(t, job) {
    if (!job) return REST.cnc
    t %= job.total
    const S = job.seg
    let g = S[0]
    for (const q of S) if (q.s <= t) g = q
    const u = cl((t - g.s) / g.l),
      e = g.up ? ss(u) : u
    return { x: g.a[0] + (g.b[0] - g.a[0]) * e, y: g.a[1] + (g.b[1] - g.a[1]) * e, cut: t, z: g.up ? Math.min(1, Math.min(u, 1 - u) * 8) : 0 }
  },
}
export const cutSoFar = (job, t) =>
  job.seg
    .filter((q) => !q.up && q.s < t)
    .map((q) => {
      const u = cl((t - q.s) / q.l)
      return { a: q.a, b: [q.a[0] + (q.b[0] - q.a[0]) * u, q.a[1] + (q.b[1] - q.a[1]) * u] }
    })
// where the hands go
export const leverTip = (d) => {
  const a = 1.25 - 1.35 * d
  return [3.46, 1.13 + 0.17 * Math.cos(a), 1.55 + 0.17 * Math.sin(a)]
}
export const wheelKnob = (m) => [0.84, 1.02 + m.go + 0.065 * Math.cos(-m.wheel), 0.88 + 0.065 * Math.sin(-m.wheel)]
export const sawGrip = (d) => [5.85, 0.57, 1.28 - 0.15 * d]
