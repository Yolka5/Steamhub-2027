import { DARK, METAL, Shape, ring, holesOn, hole, soften, windows } from '../../lib/solid/shapes'
import { READY, clamp, spring } from '../drawing'
import { FLAT, GRAPHITE, HOT, PALE, SILVER, at, bar, circle, kraken, loop, plate, tubeX, tubeZ, wheel, type Spec } from '../kit'

// One arm, one Kraken X60, 60:1. The holding torque and the swing are worked out from the weights.

const KG = 3
const ARM = 0.9 // kg, spread along the tube
const LONG = 0.74
const [RATIO, KT, OHM, AMPS, EFF, ROTOR] = [60, 0.0191, 0.032, 40, 0.85, 5e-5]
const PUSH = KT * AMPS * RATIO * EFF
export const holding = (d: number) => 9.81 * (KG * d + ARM * LONG * 0.5)

/** Its angle every 2 ms, from rest to rest, a quarter turn up or down. */
function swing(d: number, up: boolean) {
  const inertia = KG * d * d + (ARM * LONG * LONG) / 3 + ROTOR * RATIO * RATIO
  const g = holding(d)
  const brake = (up ? PUSH : PUSH - g) / inertia
  const [out, dt, end] = [[0], 0.0005, Math.PI / 2]
  let [a, v, i] = [0, 0, 0]
  while (a < end && i < 12000) {
    if ((v * v) / (2 * brake) >= end - a) v = Math.max(0.05, v - brake * dt)
    else {
      const angle = up ? a : end - a
      const amps = Math.min(AMPS, (12 - v * RATIO * KT) / OHM)
      v += ((KT * amps * RATIO * EFF - (up ? 1 : -1) * g * Math.cos(angle)) / inertia) * dt
    }
    a += v * dt
    if (++i % 4 === 0) out.push(Math.min(end, a))
  }
  out.push(end)
  return out
}
const seconds = (d: number) => (swing(d, true).length - 1) / 500

const [X, Y] = [-300, 430]

export const arm: Spec = {
  view: { high: 1130, wide: 1180, middle: 90, reach: 760, yaw: 0.44, pitch: 0.19 },
  card: { wide: 1100 },
  start: { far: 700 },
  play: { run: true },
  first: true,
  controls: [{ kind: 'slide', id: 'far', min: 100, max: 700, step: 20, show: (v, w) => `${v} ${w.mm}` }, { kind: 'run' }],
  meters: ({ far }, w) => [
    { name: w.hold, to: holding(far / 1000) / holding(0.7), value: holding(far / 1000).toFixed(1), unit: w.nm },
    { name: w.time, to: seconds(far / 1000) / seconds(0.7), value: seconds(far / 1000).toFixed(2), unit: w.s },
  ],
  words: {
    en: { far: 'How far out the weight sits', run: 'Swing', hold: 'To hold it level', time: 'A quarter turn', note: 'Worked out for 3 kg on a 0.9 kg arm, one X60 at 40 A and a 60:1 ratio.', mm: 'mm', nm: 'Nm', s: 's' },
    he: { far: 'כמה רחוק המשקל יושב', run: 'להניף', hold: 'להחזיק ישר', time: 'רבע סיבוב', note: 'מחושב ל-3 ק"ג על זרוע של 0.9 ק"ג, X60 אחד ב-40 אמפר ויחס 60:1.', mm: 'מ"מ', nm: 'ניוטון מטר', s: 'שנ\'' },
  },
  make: (scene) => {
    const base = new Shape()
    for (const z of [-170, 170]) tubeX(base, -520, 330, 25, z, 50, 26)
    for (const x of [-507, 317]) tubeZ(base, -157, 157, x, 25, 26, 50)
    tubeZ(base, -157, 157, X - 130, 25, 26, 50)
    tubeZ(base, -157, 157, X + 130, 25, 26, 50)
    for (const z of [-66, 60]) plate(base, soften([[X - 160, 50], [X + 160, 50], [X + 48, Y + 30], [X + 26, Y + 50], [X - 26, Y + 50], [X - 48, Y + 30]], 16), [circle(X, Y, 19), soften([[X - 104, 86], [X + 104, 86], [X + 74, 200], [X - 74, 200]], 12), soften([[X - 62, 226], [X + 62, 226], [X + 38, Y - 58], [X - 38, Y - 58]], 10)], z, 6)
    bar(base, X, Y, 19, -84, 86, METAL, 44)
    for (const z of [66, -72]) base.slab({ outer: ring(30, 44), holes: [hole(ring(19, 44))], from: z, to: z + 7 }, DARK, at(X, Y))
    kraken(base, X, 145, -72)
    scene.add(base)

    const pinion = new Shape()
    pinion.slab({ outer: ring(17, 30), holes: [hole(ring(5, 6)), ...holesOn(4, 11, 2.6)], from: -58, to: -38 }, METAL)
    bar(pinion, 0, 0, 5, -72, -34, DARK, 6)
    const drive = scene.add(pinion, [X, 145, 0])

    const limb = new Shape()
    limb.slab({ outer: ring(98, 72), holes: [hole(ring(24, 40)), ...windows(6, 36, 86, 11, { soft: 4 })], from: -56, to: -40 }, PALE)
    for (const z of [-32, 26]) plate(limb, soften([[-64, -46], [40, -46], [190, -24], [190, 24], [40, 46], [-64, 46]], 16), [circle(0, 0, 24), circle(80, 0, 13), circle(128, 0, 11)], z, 6)
    limb.slab({ outer: soften([[34, -21], [760, -21], [760, 21], [34, 21]], 4), holes: [], from: -26, to: 26 }, SILVER, FLAT)
    for (let x = 230; x < 740; x += 60) for (const z of [-26.5, 25.5]) limb.slab({ outer: ring(8, 20), holes: [], from: z, to: z + 1 }, GRAPHITE, at(x, 0))
    limb.spin([[20, -32], [40, -32], [40, 32], [20, 32]], GRAPHITE, { closed: true, sides: 44 })
    const tubePiece = scene.add(limb, [X, Y, 0])

    const load = new Shape()
    for (const z of [-46, 40]) plate(load, soften([[-46, -34], [46, -34], [58, 66], [32, 84], [-32, 84], [-58, 66]], 12), [circle(-28, 56, 6), circle(28, 56, 6), soften([[-24, 28], [24, 28], [20, 40], [-20, 40]], 3)], z, 6, HOT)
    for (const x of [-30, 30]) for (const y of [-29, 29]) bar(load, x, y, 7, -42, 42, METAL, 20)
    for (const x of [-28, 28]) wheel(load, 26, 60, GRAPHITE, x, 56)
    const head = scene.add(load, [X, Y, 0])

    const far = { x: 700, v: 0 }
    let path: number[] | null = null
    let [clock, up, done, angle] = [0, false, 0, 0]
    return ({ dt, time, still, v, runs }) => {
      if (runs !== done && time > READY) {
        done = runs
        up = !up
        clock = 0
        path = swing(v.far / 1000, up)
      }
      if (still) far.x = v.far
      else spring(far, v.far, 260, dt)
      if (path) {
        clock += dt * 500
        const i = Math.min(path.length - 1, Math.floor(clock))
        angle = up ? path[i] : Math.PI / 2 - path[i]
        if (clock >= path.length || still) {
          angle = up ? Math.PI / 2 : 0
          path = null
        }
      }
      tubePiece.spin = head.spin = angle
      const d = clamp(far.x, 100, 700)
      head.at = [X + d * Math.cos(angle), Y + d * Math.sin(angle), 0]
      drive.spin = angle * (98 / 17)
      return { belts: [{ path: loop([X, 145], 18, [X, Y], 99), z: -48, width: 15, shown: clamp((time - 2.1) / 1, 0, 1), run: -angle * 98 }], busy: !!path || far.v !== 0 || runs !== done }
    }
  },
}
