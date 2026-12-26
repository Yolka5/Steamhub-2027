import { DARK, METAL, Shape, holesOn, ring, soften, type P2 } from '../../lib/solid/shapes'
import { READY, spring } from '../drawing'
import { AWAY, GRAPHITE, PALE, SILVER, ball, bar, circle, kraken, loop, plate, tubeX, tubeY, tubeZ, type Spec } from '../kit'

// A ball between a moving belt and a still roof rolls, so it goes half as fast as the belt. With a
// belt on both sides it doesn't roll at all, and goes as fast as they do.

const R = 75
const [X0, X1, LOW] = [-430, 430, 300]
const P = 26 // pulley radius
const HIGH = LOW + P * 2 + R * 2 - 12 // the roof squeezes each ball a little
const ROW = LOW + P + R - 6
const SLOW = 0.42 // the picture runs slower than real

export const conveyor: Spec = {
  view: { high: 720, wide: 1420, reach: 740, yaw: 0.4, pitch: 0.2 },
  card: { high: 640, wide: 1340 },
  start: { sides: 0, speed: 1.5 },
  play: { run: true },
  first: true,
  controls: [
    { kind: 'pick', id: 'sides', n: 2 },
    { kind: 'slide', id: 'speed', min: 0.5, max: 3, step: 0.5, show: (v, w) => `${v} ${w.ms}` },
    { kind: 'run' },
  ],
  meters: ({ sides, speed }, w) => {
    const each = (speed * (sides ? 1 : 0.5)) / (2 * R * 0.001)
    return [{ name: w.rate, to: each / 20, value: each.toFixed(each < 10 ? 1 : 0), unit: w.per }]
  },
  line: ({ sides }, w) => (sides ? w.both : w.one),
  words: {
    en: {
      sides: 'What moves', sides0: 'One side', sides1: 'Both sides', speed: 'Belt speed', ms: 'm/s', run: 'Send balls', rate: 'At most', per: 'balls a second',
      one: 'The roof stands still, so each ball rolls along it. It moves at half the speed of the belt.',
      both: 'Nothing for the ball to roll against. It moves as fast as the belts, twice the rate with the same motor speed.',
      note: 'For 150 mm balls that touch each other. The picture runs slower than real.',
    },
    he: {
      sides: 'מה זז', sides0: 'צד אחד', sides1: 'שני הצדדים', speed: 'מהירות הרצועה', ms: 'מ\'/שנ\'', run: 'לשלוח כדורים', rate: 'לכל היותר', per: 'כדורים בשנייה',
      one: 'הגג עומד במקום, אז כל כדור מתגלגל עליו. הוא מתקדם בחצי מהמהירות של הרצועה.',
      both: 'אין לכדור על מה להתגלגל. הוא מתקדם במהירות של הרצועות, פי שניים כדורים באותה מהירות מנוע.',
      note: 'לכדורים של 150 מ"מ שנוגעים אחד בשני. הציור רץ לאט יותר מהמציאות.',
    },
  },
  make: (scene) => {
    const s = new Shape()
    for (const z of [-130, 130]) {
      tubeX(s, -560, 560, 25, z, 50, 26)
      for (const x of [-360, 360]) tubeY(s, 50, LOW - 44, x, z * 0.72, 26, 26)
    }
    for (const x of [-547, 547]) tubeZ(s, -117, 117, x, 25, 26, 50)
    plate(s, soften([[X0 - 50, LOW - 44], [X1 + 50, LOW - 44], [X1 + 50, HIGH + 48], [X0 - 50, HIGH + 48]], 26), [-300, -150, 0, 150, 300].map((x) => soften([[x - 52, LOW + 44], [x + 52, LOW + 44], [x + 52, HIGH - 44], [x - 52, HIGH - 44]], 12)), -98, 6, GRAPHITE)
    // The near side is only two thin rails, so you can look in
    for (const y of [LOW, HIGH]) plate(s, soften([[X0 - 50, y - 44], [X1 + 50, y - 44], [X1 + 50, y + 48], [X0 - 50, y + 48]], 20), [-330, -220, -110, 0, 110, 220, 330].map((x) => soften([[x - 42, y - 20], [x + 42, y - 20], [x + 42, y + 20], [x - 42, y + 20]], 9)).concat([circle(X0, y, 9), circle(X1, y, 9)]), 90, 5, PALE)
    for (const x of [X0 - 30, X1 + 30]) for (const y of [LOW - 28, HIGH + 32]) bar(s, x, y, 7, -92, 90, METAL, 20)
    kraken(s, X1, LOW, -100)
    // Slider beds that keep the belts from sagging
    tubeX(s, X0 + 40, X1 - 40, LOW + 8, 0, 20, 40, SILVER)
    scene.add(s)

    const roof = new Shape()
    plate(roof, soften([[X0 - 30, HIGH - P - 5], [X1 + 30, HIGH - P - 5], [X1 + 30, HIGH - P + 1], [X0 - 30, HIGH - P + 1]], 2), [], -80, 160, SILVER)
    for (const x of [-300, 0, 300]) tubeZ(roof, -90, 88, x, HIGH - P + 14, 25, 25)
    const lid = scene.add(roof)
    const top = new Shape()
    tubeX(top, X0 + 40, X1 - 40, HIGH - 8, 0, 20, 40, SILVER)
    kraken(top, X1, HIGH, -100)
    const second = scene.add(top)
    const wheels = [[X0, LOW], [X1, LOW], [X0, HIGH], [X1, HIGH]].map(([x, y]) => {
      const w = new Shape()
      w.slab({ outer: ring(P - 2, 40), holes: holesOn(5, 15, 4), from: -36, to: 36 }, METAL)
      bar(w, 0, 0, 7, -104, 100, DARK, 6)
      return { p: scene.add(w, [x, y, 0]), y }
    })
    const balls = Array.from({ length: 6 }, () => scene.add(ball(R - 1), AWAY))

    const both = { x: 0, v: 0 }
    const under = loop([X0, LOW], P, [X1, LOW], P)
    const over = (lift: number): P2[] => loop([X0, HIGH + lift], P, [X1, HIGH + lift], P)
    let [done, run, far, spin] = [0, 0, 1e6, 0]
    return ({ dt, time, still, v, runs }) => {
      if (runs !== done && time > READY) {
        done = runs
        far = 0
      }
      if (still) both.x = v.sides
      else spring(both, v.sides, 110, dt)
      const lift = (1 - both.x) * 420
      lid.at = both.x > 0.99 ? AWAY : [0, both.x * 420, 0]
      second.at = both.x < 0.01 ? AWAY : [0, lift, 0]
      const going = far < X1 - X0 + 6 * 2 * R + 260
      if (going) {
        const belt = still ? 1200 : v.speed * 1000 * SLOW * dt
        const move = belt * (v.sides ? 1 : 0.5)
        run += belt
        far += move
        spin -= v.sides ? 0 : move / R
        if (still) far = 620
      }
      wheels.forEach(({ p, y }) => {
        const upper = y === HIGH
        p.at = upper && both.x < 0.01 ? AWAY : [p.at[0], y + (upper ? lift : 0), 0]
        p.spin = ((upper ? 1 : -1) * run) / P
      })
      wheels[2].p.at[0] = X0
      wheels[3].p.at[0] = X1
      balls.forEach((b, i) => {
        const x = X0 - 90 + far - i * (2 * R + 2)
        // They come in along the belt and drop off its end
        const past = x - X1 - 12
        const y = past > 0 ? Math.max(R, ROW - (past * past) / 95) : ROW
        b.at = x < X0 - 95 || past > 230 ? AWAY : [x, y, 0]
        b.spin = spin - i * 0.7
      })
      const belts = [{ path: under, z: 0, width: 60, shown: 1, run: -run }]
      if (both.x > 0.01) belts.push({ path: over(lift), z: 0, width: 60, shown: 1, run })
      return { belts: time < 1.6 ? [] : belts, busy: (going && !still) || both.v !== 0 || runs !== done }
    }
  },
}
