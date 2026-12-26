import { DARK, METAL, Shape, soften } from '../../lib/solid/shapes'
import { READY, spring } from '../drawing'
import { AWAY, GRAPHITE, GREEN, PALE, SILVER, ball, bar, circle, kraken, plate, tubeX, tubeY, tubeZ, wheel, type Spec } from '../kit'

// A gripper with soft wheels on two sides, and how much they overlap the ball. Only the idea.

const [X, Y, R, W] = [150, 420, 90, 38]
const LOOSE = 6
const TIGHT = 15

export const claw: Spec = {
  view: { high: 640, wide: 960, middle: -30, reach: 560, yaw: 0.42, pitch: 0.17 },
  start: { squeeze: 10 },
  play: { run: true },
  first: true,
  controls: [{ kind: 'slide', id: 'squeeze', min: 0, max: 20, step: 1, show: (v, w) => `${v} ${w.mm}` }, { kind: 'run' }],
  line: ({ squeeze }, w) => (squeeze < LOOSE ? w.loose : squeeze > TIGHT ? w.tight : w.right),
  words: {
    en: {
      squeeze: 'Squeeze on each side', run: 'Shake it', mm: 'mm',
      loose: 'The wheels barely touch it. One bump and it’s on the floor.',
      right: 'Enough to hold through a bump, and the wheels still turn easily when you let go.',
      tight: 'It holds, but the wheels are pressed so hard that the motor stalls and the piece comes out late.',
      note: 'The numbers show the idea. The right squeeze for a real piece comes from a test, not from here.',
    },
    he: {
      squeeze: 'לחיצה בכל צד', run: 'לנער', mm: 'מ"מ',
      loose: 'הגלגלים בקושי נוגעים בו. מכה אחת והוא על הרצפה.',
      right: 'מספיק כדי להחזיק במכה, והגלגלים עדיין מסתובבים בקלות כשמשחררים.',
      tight: 'הוא מחזיק, אבל הגלגלים לחוצים כל כך שהמנוע נתקע והחפץ יוצא באיחור.',
      note: 'המספרים מראים את הרעיון. הלחיצה הנכונה לחפץ אמיתי באה מניסוי, לא מכאן.',
    },
  },
  make: (scene) => {
    const base = new Shape()
    for (const z of [-120, 120]) tubeX(base, -470, 130, 25, z, 50, 26)
    for (const x of [-457, 117]) tubeZ(base, -107, 107, x, 25, 26, 50)
    for (const z of [-60, 60]) tubeY(base, 50, 560, -380, z, 40, 26, GRAPHITE)
    tubeZ(base, -73, 73, -380, 572, 40, 26, GRAPHITE)
    tubeZ(base, -107, 107, -380, 25, 40, 50)
    scene.add(base)

    const hand = new Shape()
    for (const z of [-86, 80]) plate(hand, soften([[-470, -36], [-430, -60], [-330, -60], [-210, -34], [-110, -34], [-110, 34], [-210, 34], [-330, 60], [-430, 60], [-470, 36]], 14), [circle(-440, 0, 9), circle(-380, 0, 22), circle(-310, 0, 17), circle(-250, 0, 13)], z, 6, GRAPHITE)
    for (const x of [-440, -340]) for (const y of [-44, 44]) bar(hand, x, y * 0.95, 8, -80, 80, METAL, 20)
    tubeZ(hand, -80, 80, -130, 0, 30, 50)
    kraken(hand, -200, 0, -86)
    const wrist = scene.add(hand, [X, Y, 0])

    const jaws = [1, -1].map((k) => {
      const j = new Shape()
      for (const z of [-58, 52]) plate(j, soften([[-150, k > 0 ? -14 : -30], [-150, k > 0 ? 30 : 14], [-70, k > 0 ? 38 : 18], [70, k > 0 ? 34 : 22], [96, 0], [70, k > 0 ? -22 : -34], [-70, k > 0 ? -18 : -38]], 12), [circle(-52, 0, 7), circle(52, 0, 7), circle(0, 0, 11), circle(-116, k * 8, 6)], z, 6, PALE)
      return scene.add(j, [X, Y, 0])
    })
    const wheels = [0, 1, 2, 3].map(() => {
      const w = new Shape()
      wheel(w, W, 90, GREEN)
      bar(w, 0, 0, 6.4, -70, 70, METAL, 6)
      return scene.add(w, AWAY)
    })
    const lift = new Shape()
    tubeX(lift, -26, 26, 0, 0, 90, 90, SILVER)
    for (const y of [-34, 34]) bar(lift, 0, y, 9, -92, 92, DARK, 24)
    const slide = scene.add(lift, [-380, Y, 0])
    const piece = scene.add(ball(R), [X, Y, 0])

    const squeeze = { x: 10, v: 0 }
    const drop = { on: false, x: 0, y: 0, vx: 0, vy: 0, spin: 0, clock: 0 }
    let [done, clock, turn] = [0, 9, 0]
    return ({ dt, time, still, v, runs }) => {
      if (still) squeeze.x = v.squeeze
      else spring(squeeze, v.squeeze, 220, dt)
      if (runs !== done && time > READY) {
        done = runs
        clock = 0
        drop.on = false
      }
      clock += dt
      const shake = clock < 1.5 && !still ? Math.sin(clock * 21) * 34 * Math.exp(-clock * 1.6) : 0
      const y = Y + shake
      if (v.squeeze < LOOSE && clock > 0.18 && clock < 1.5 && !drop.on) Object.assign(drop, { on: true, x: X, y, vx: 60, vy: 0, clock: 0 })
      if (drop.on) {
        drop.clock += dt
        drop.vy -= 3200 * dt
        drop.y += drop.vy * dt
        if (drop.y < R) {
          drop.y = R
          drop.vy = drop.vy < -260 ? -drop.vy * 0.42 : 0
        }
        drop.x += drop.vx * dt
        drop.vx *= drop.y <= R + 1 ? 0.985 : 1
        drop.spin -= (drop.vx * dt) / R
        // Put back by hand after a while, or as soon as it's squeezed again
        if (drop.clock > 2.2 || v.squeeze >= LOOSE) drop.on = false
        if (still) Object.assign(drop, { on: true, y: R })
      }
      const apart = Math.sqrt((R + W - squeeze.x) ** 2 - 52 * 52)
      wrist.at = [X, y, 0]
      slide.at = [-380, y, 0]
      jaws.forEach((j, i) => (j.at = [X, y + (i ? -1 : 1) * apart, 0]))
      const slip = Math.min(1, Math.max(0, (squeeze.x - TIGHT) / 5))
      turn += drop.on ? 0 : (shake / 400) * (1 - slip)
      wheels.forEach((w, i) => {
        w.at = [X + (i % 2 ? 52 : -52), y + (i < 2 ? 1 : -1) * apart, 0]
        w.spin = (i < 2 ? 1 : -1) * turn
      })
      piece.at = drop.on ? [drop.x, drop.y, 0] : [X, y, 0]
      piece.spin = drop.on ? drop.spin : 0
      return { busy: clock < 1.55 || squeeze.v !== 0 || drop.on || runs !== done }
    }
  },
}
