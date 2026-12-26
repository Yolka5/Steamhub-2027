import { DARK, METAL, Shape, holesOn, ring, soften, windows, hole, polar, type P2 } from '../../lib/solid/shapes'
import { READY, spring } from '../drawing'
import { AWAY, GRAPHITE, PALE, SILVER, ball, bar, circle, kraken, plate, tubeX, tubeZ, type Spec } from '../kit'

// Three balls right after each other, with no time for the motor to help in between. Each one takes
// energy out of the flywheel. A 2026 ball, 0.215 kg, leaving at 7.5 m/s when the wheel is at full speed.

const BALL = 0.215
const V = 7.5
const UP = (55 * Math.PI) / 180
const RIM = 0.05 // flywheel radius, m
const SURFACE = V * 2 // the ball rolls along a still hood, so it goes half as fast as the wheel
/** Half of what the wheel gives is lost in the squeeze. */
const TAKES = 2 * 0.7 * BALL * V * V
const inertia = (kg: number) => 0.5 * (kg + 0.3) * RIM * RIM
const range = (v: number) => {
  const [vx, vy] = [v * Math.cos(UP), v * Math.sin(UP)]
  return (vx * (vy + Math.sqrt(vy * vy + 2 * 9.81 * 0.5))) / 9.81
}
/** Speed of ball 1, 2 and 3. */
export const shots = (kg: number) => {
  const full = 0.5 * inertia(kg) * (SURFACE / RIM) ** 2
  return [0, 1, 2].map((i) => V * Math.sqrt(Math.max(0.02, 1 - (i * TAKES) / full)))
}
/** One X60, 1:1, 40 A, from standing still. */
const spinUp = (kg: number) => ((inertia(kg) + 5e-5) * (SURFACE / RIM)) / (0.0191 * 40 * 0.9)

const [CX, CY] = [-470, 330]
const WHEEL = 100 // drawn at twice its size, so you can see it
const BR = 75
const GAP = WHEEL + BR - 8
const [IN, OUT] = [-Math.PI * 0.62, UP + Math.PI / 2] // the ball goes round the back of the wheel
const SCALE = 165 // mm in the drawing for each metre

export const shooter: Spec = {
  view: { high: 860, wide: 1680, middle: 90, reach: 900, yaw: 0.3, pitch: 0.24 },
  card: { wide: 1420, middle: 0 },
  start: { kg: 1 },
  play: { run: true },
  first: true,
  controls: [{ kind: 'slide', id: 'kg', min: 0.5, max: 4, step: 0.5, show: (v, w) => `${v} ${w.kgs}` }, { kind: 'run' }],
  meters: ({ kg }, w) => {
    const d = shots(kg).map(range)
    return [
      { name: w.one, to: 1, value: d[0].toFixed(1), unit: w.m },
      { name: w.three, to: d[2] / d[0], value: d[2].toFixed(1), unit: w.m },
      { name: w.spin, to: spinUp(kg) / spinUp(4), value: spinUp(kg).toFixed(1), unit: w.s },
    ]
  },
  words: {
    en: { kg: 'Flywheel weight', kgs: 'kg', run: 'Shoot three', one: 'First ball lands at', three: 'Third ball lands at', spin: 'Time to reach speed', m: 'm', s: 's', note: 'Worked out for a 2026 ball at 7.5 m/s and a 100 mm wheel, with half the energy lost in the squeeze. The flight is drawn smaller than real.' },
    he: { kg: 'משקל גלגל התנופה', kgs: 'ק"ג', run: 'לירות שלושה', one: 'הכדור הראשון נוחת ב', three: 'הכדור השלישי נוחת ב', spin: 'זמן עד שהוא במהירות', m: 'מ\'', s: 'שנ\'', note: 'מחושב לכדור של 2026 ב-7.5 מ\' לשנייה ולגלגל של 100 מ"מ, כשחצי מהאנרגיה הולכת לאיבוד בלחיצה. המעוף מצויר קטן מהמציאות.' },
  },
  make: (scene) => {
    const s = new Shape()
    for (const z of [-130, 130]) tubeX(s, -720, -190, 25, z, 50, 26)
    for (const x of [-707, -203]) tubeZ(s, -117, 117, x, 25, 26, 50)
    const arc = (r: number, a: number, b: number, n = 26): P2[] => Array.from({ length: n + 1 }, (_, i) => {
      const [x, y] = polar(r, a + ((b - a) * i) / n)
      return [CX + x, CY + y]
    })
    const [h0, h1] = [Math.PI * 0.62, Math.PI * 1.28]
    const side = soften([[CX - 170, 50], [CX + 190, 50], [CX + 130, CY - 30], [CX + 118, CY + 70], ...arc(GAP + BR + 34, h0, h1), [CX - 210, 130]], 14)
    const cut = soften([[CX - 60, 90], [CX + 120, 90], [CX + 84, CY - 130], [CX - 50, CY - 130]], 14)
    for (const z of [-104, 98]) plate(s, side, z > 0 ? [cut, circle(CX, CY, 74, 48), ...[0.72, 0.9, 1.08].map((k) => circle(CX + (GAP + 18) * Math.cos(Math.PI * k), CY + (GAP + 18) * Math.sin(Math.PI * k), 26))] : [cut], z, 6, z > 0 ? PALE : GRAPHITE)
    // The hood: a bent sheet the ball rolls along
    s.slab({ outer: [...arc(GAP + BR + 8, h0, h1), ...arc(GAP + BR, h0, h1).reverse()], holes: [], from: -98, to: 98 }, SILVER)
    for (const k of [0.66, 0.86, 1.06, 1.24]) bar(s, CX + (GAP + BR + 20) * Math.cos(Math.PI * k), CY + (GAP + BR + 20) * Math.sin(Math.PI * k), 8, -98, 98, METAL, 20)
    kraken(s, CX, CY, -108)
    // Where the balls wait
    tubeX(s, CX + 60, CX + 250, CY - 262, 60, 12, 12, DARK)
    scene.add(s)

    const w = new Shape()
    for (const z of [-60, 10]) w.slab({ outer: ring(WHEEL, 72), holes: [...windows(5, 24, WHEEL - 22, 11, { lean: 0.4, soft: 4 }), hole(ring(8, 20))], from: z, to: z + 50 }, GRAPHITE)
    bar(w, 0, 0, 8, -112, 112, METAL, 6)
    const drum = scene.add(w, [CX, CY, 0])
    const discs = Array.from({ length: 4 }, () => {
      const d = new Shape()
      d.slab({ outer: ring(68, 60), holes: [...holesOn(6, 44, 9), hole(ring(8.5, 24))], from: 0, to: 11 }, METAL)
      return scene.add(d, AWAY)
    })
    const balls = [0, 1, 2].map(() => scene.add(ball(BR), AWAY))
    // Metre marks on the floor
    const zero = CX + GAP * Math.cos(UP + Math.PI / 2)
    for (const m of [1, 2, 3, 4, 5, 6]) {
      const x = zero + m * SCALE
      if (x < -170) continue
      const k = new Shape()
      k.slab({ outer: soften([[-3, -230], [3, -230], [3, 230], [-3, 230]], 2), holes: [], from: 0, to: 2 }, DARK, { o: [x, 0, 0], x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] })
      scene.add(k)
    }

    const mass = { x: 1, v: 0 }
    const LANE = [0, 158, -158]
    const wait = (i: number): [number, number] => [CX + GAP * Math.cos(IN) + i * 150 + 30, CY + GAP * Math.sin(IN) - 6]
    const [EVERY, ROUND] = [0.42, 0.34]
    let [done, clock, turn] = [0, -1, 0]
    let v3 = shots(1)
    return ({ dt, time, still, v, runs }) => {
      if (runs !== done && time > READY) {
        done = runs
        clock = 0
        v3 = shots(v.kg)
      }
      if (still) mass.x = v.kg
      else spring(mass, v.kg, 160, dt)
      discs.forEach((d, i) => {
        const k = Math.min(1, Math.max(0, mass.x - i))
        d.at = k > 0.02 ? [CX, CY, 112 + i * 12 + (1 - k) * 120] : AWAY
        d.spin = turn
      })
      if (clock >= 0) clock += still ? 9 : dt
      let live = clock >= 0 && clock < 6
      const nth = clock < 0 ? 0 : Math.min(3, Math.floor(clock / EVERY))
      const slow = nth < 3 ? v3[nth] / V : v3[2] / V
      if (live) turn -= dt * 16 * (clock > 3 * EVERY + 1.2 ? Math.max(0, 1 - (clock - 3 * EVERY - 1.2) / 3) : slow)
      drum.spin = turn
      balls.forEach((b, i) => {
        const t = clock - 0.25 - i * EVERY
        const [wx, wy] = wait(i)
        if (clock < 0 || t < 0) {
          // The line moves up while it waits
          const k = clock < 0 ? 0 : Math.min(i, clock / EVERY)
          b.at = [wx - k * 150, Math.max(BR, wy), 0]
          b.spin = 0
          return
        }
        if (t < ROUND) {
          const a = IN + (OUT - 2 * Math.PI - IN) * (t / ROUND) ** 1.3
          b.at = [CX + GAP * Math.cos(a), CY + GAP * Math.sin(a), 0]
          b.spin = -a * 2
          return
        }
        const g = 9.81 * SCALE
        const [vx, vy] = [v3[i] * Math.cos(UP) * SCALE, v3[i] * Math.sin(UP) * SCALE]
        const [x0, y0] = [CX + GAP * Math.cos(OUT), CY + GAP * Math.sin(OUT)]
        const f = (t - ROUND) * 0.95
        const land = (vy + Math.sqrt(vy * vy + 2 * g * (y0 - BR))) / g
        const k = Math.min(1, f / 0.35)
        const air = Math.min(f, land)
        // Two small bounces on the spot it landed
        const after = f - land
        const hop = after <= 0 ? 0 : after < 0.3 ? 620 * after - 2067 * after * after : after < 0.46 ? 330 * (after - 0.3) - 2060 * (after - 0.3) ** 2 : 0
        b.at = [x0 + vx * air, after > 0 ? BR + Math.max(0, hop) : y0 + vy * air - (g * air * air) / 2, LANE[i] * k]
        b.spin = f * 7
      })
      if (still && clock > 0) live = false
      return { busy: live || mass.v !== 0 || runs !== done }
    }
  },
}
