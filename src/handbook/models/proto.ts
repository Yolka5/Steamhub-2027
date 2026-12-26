import { DARK, METAL, Shape, soften, type P2 } from '../../lib/solid/shapes'
import { READY, clamp, spring } from '../drawing'
import { AWAY, GRAPHITE, GREEN, PALE, SILVER, WOOD, ball, bar, circle, kraken, plate, tubeX, tubeZ, wheel, type Spec } from '../kit'

// The same two rollers twice: on wooden plates with slots, where you can still move one, and on the
// finished plates, fixed where the test said. What the ball does is the idea, not a calculation.

const [Y, R, W] = [250, 75, 50]
const FLOOR = Y + W // the lower wheel's top
const LOOSE = 5
const TIGHT = 18
const FROM = -330

export const proto: Spec = {
  view: { high: 640, wide: 1060, reach: 600, yaw: 0.4, pitch: 0.18 },
  card: { high: 640, wide: 1300 },
  start: { made: 0, squeeze: 12 },
  play: { run: true },
  first: true,
  controls: [
    { kind: 'pick', id: 'made', n: 2 },
    { kind: 'slide', id: 'squeeze', min: 0, max: 25, step: 1, show: (v, w) => `${v} ${w.mm}` },
    { kind: 'run' },
  ],
  line: ({ made, squeeze }, w) => (squeeze < LOOSE ? w.loose : squeeze > TIGHT ? w.tight : made ? w.done : w.good),
  words: {
    en: {
      made: 'What it’s made of', made0: 'Prototype', made1: 'Finished part', squeeze: 'Squeeze on the ball', mm: 'mm', run: 'Feed a ball',
      loose: 'Too loose. The wheels slip on the ball and it never gets pulled in.',
      tight: 'Too tight. The ball jams at the entrance and the motor stalls.',
      good: 'It goes through. Write the number down, then try it ten more times with a worn ball.',
      done: 'Same squeeze, now fixed. The slots are gone, because the test already answered the question.',
      note: 'The numbers show the idea. Yours come from your own test, with the real game piece.',
    },
    he: {
      made: 'ממה זה עשוי', made0: 'אב טיפוס', made1: 'חלק מוכן', squeeze: 'לחיצה על הכדור', mm: 'מ"מ', run: 'להכניס כדור',
      loose: 'רפוי מדי. הגלגלים מחליקים על הכדור והוא אף פעם לא נמשך פנימה.',
      tight: 'חזק מדי. הכדור נתקע בכניסה והמנוע נעצר.',
      good: 'הוא עובר. רושמים את המספר, ואז מנסים עוד עשר פעמים עם כדור שחוק.',
      done: 'אותה לחיצה, עכשיו קבועה. החריצים נעלמו, כי הניסוי כבר ענה על השאלה.',
      note: 'המספרים מראים את הרעיון. שלכם יבואו מניסוי שלכם, עם חפץ המשחק האמיתי.',
    },
  },
  make: (scene) => {
    const base = new Shape()
    for (const z of [-120, 120]) tubeX(base, -420, 420, 25, z, 50, 26)
    for (const x of [-407, 407]) tubeZ(base, -107, 107, x, 25, 26, 50)
    // Rails the ball rolls in on
    for (const z of [-40, 40]) tubeX(base, -430, -46, FLOOR - 9, z, 14, 14, PALE)
    for (const z of [-40, 40]) tubeX(base, 46, 430, FLOOR - 9, z, 14, 14, PALE)
    for (const x of [-370, 370]) for (const z of [-40, 40]) post(base, x, z)
    scene.add(base)

    const ends: P2[] = [[-150, 50], [150, 50], [150, 120], [96, 200], [96, 540], [-96, 540], [-96, 200], [-150, 120]]
    const TOP = FLOOR + R * 2 + W
    const wood = [-96, 86].map((z) => {
      const s = new Shape()
      const slot = soften([[-13, TOP - 44], [13, TOP - 44], [13, TOP + 34], [-13, TOP + 34]], 12)
      plate(s, ends, [slot, circle(0, Y, 13), ...[-60, 60].flatMap((x) => [circle(x, 90, 6), circle(x, 510, 6)]), ...[-1, 0, 1].map((k) => circle(66, TOP + k * 22, 5)), ...[-1, 0, 1].map((k) => circle(-66, TOP + k * 22, 5))], z, 10, WOOD)
      return { p: scene.add(s, [0, 0, 0]), way: z < 0 ? -1 : 1 }
    })
    const alu = [-94, 88].map((z) => {
      const s = new Shape()
      plate(s, soften(ends, 22), [circle(0, Y, 13), circle(0, TOP - 12, 13), soften([[-112, 76], [112, 76], [70, 176], [-70, 176]], 14), soften([[-70, 216], [-34, 216], [-34, 330], [-70, 360]], 10), soften([[34, 216], [70, 216], [70, 360], [34, 330]], 10), soften([[-70, 396], [-36, 400], [-36, 500], [-70, 512]], 10), soften([[36, 400], [70, 396], [70, 512], [36, 500]], 10)], z, 6, SILVER)
      return { p: scene.add(s, AWAY), way: z < 0 ? -1 : 1 }
    })
    const cross = new Shape()
    for (const [x, y] of [[-60, 510], [60, 510], [-60, 90], [60, 90]]) bar(cross, x, y, 8, -104, 104, METAL, 20)
    scene.add(cross)
    const wheels = [0, 1].map((i) => {
      const w = new Shape()
      for (const z of [-32, 32]) wheel(w, W, 34, GREEN, 0, 0, z)
      bar(w, 0, 0, 6.4, -112, 112, METAL, 6)
      return scene.add(w, [0, i ? TOP : Y, 0])
    })
    const motors = [0, 1].map(() => {
      const m = new Shape()
      kraken(m, 0, 0, -106)
      plate(m, soften([[-38, -38], [38, -38], [38, 38], [-38, 38]], 10), [], -104, 6, GRAPHITE)
      return scene.add(m)
    })
    const knobs = new Shape()
    knobs.spin([[6.5, 100], [20, 100], [22, 103], [22, 109], [20, 112], [6.5, 112]], DARK, { sides: 8 })
    const nut = scene.add(knobs, AWAY)
    const piece = scene.add(ball(R), AWAY)

    const made = { x: 0, v: 0 }
    const squeeze = { x: 12, v: 0 }
    let [done, x, clock, spin, turn] = [0, FROM, 9, 0, 0]
    return ({ dt, time, still, v, runs }) => {
      if (runs !== done && time > READY) {
        done = runs
        x = FROM
        clock = 0
      }
      for (const [s, want, k] of [[made, v.made, 60], [squeeze, v.squeeze, 200]] as const) {
        if (still) s.x = want
        else spring(s, want, k, dt)
      }
      clock += dt
      const running = clock < 2.4
      const top = TOP - squeeze.x
      const stuck = v.squeeze > TIGHT
      const slips = v.squeeze < LOOSE
      // Where a ball first touches the upper wheel
      const touch = -Math.sqrt(Math.max(0, (R + W) ** 2 - (top - FLOOR - R) ** 2)) - 1
      if (running && !still) {
        let speed = 340
        if (x > touch && x < 80) speed = slips ? (x > touch + 6 ? 0 : 60) : stuck ? (x > touch + 12 ? 0 : 60) : 620
        else if (x > 80) speed = Math.max(0, 560 * (1 - (x - 80) / 330))
        x += speed * dt
        spin -= (speed * dt) / R
        turn += dt * (stuck && x > touch ? 0.4 * Math.sin(clock * 50) : 13)
      }
      if (still && runs) x = slips || stuck ? touch : 330
      const shake = running && stuck && x > touch ? Math.sin(clock * 70) * 1.5 : 0
      piece.at = [x + shake, FLOOR + R, 0]
      piece.spin = spin
      wheels[0].at = [0, Y, 0]
      wheels[1].at = [0, top, 0]
      wheels[0].spin = -turn
      wheels[1].spin = turn
      motors[0].at = [0, Y, 0]
      motors[1].at = [0, top, 0]
      const k = clamp(made.x, 0, 1)
      for (const { p, way } of wood) p.at = k > 0.98 ? AWAY : [0, 0, way * k * 620]
      for (const { p, way } of alu) p.at = k < 0.02 ? AWAY : [0, 0, way * (1 - k) * 620]
      nut.at = k > 0.98 ? AWAY : [0, top, k * 620]
      return { busy: (running && !still) || made.v !== 0 || squeeze.v !== 0 || runs !== done }
    }
  },
}
function post(s: Shape, x: number, z: number) {
  s.slab({ outer: soften([[-7, -7], [7, -7], [7, 7], [-7, 7]], 2), holes: [], from: 50, to: FLOOR - 16 }, PALE, { o: [x, 0, z], x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] })
}
