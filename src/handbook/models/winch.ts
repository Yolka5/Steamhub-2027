import { DARK, METAL, Shape, hole, holesOn, polar, ring, soften, type P2 } from '../../lib/solid/shapes'
import { READY, clamp, spring } from '../drawing'
import { AWAY, BLUE, GRAPHITE, HOT, PALE, bar, block, bumpers, circle, frame, kraken, plate, tubeX, tubeY, tubeZ, type Spec } from '../kit'

// A winch lifting a whole robot: one Kraken X60, a 25 mm drum, 60 kg. Climbing, the current and the
// slide with the power off are all worked out from the motor's own numbers.

const [KG, DRUM, UPTO] = [60, 0.0125, 0.45]
const [KT, OHM, EFF, MOST] = [0.0191, 0.032, 0.85, 40]
const LOAD = KG * 9.81 * DRUM
export const amps = (g: number) => LOAD / (g * EFF) / KT
/** m/s while climbing; 0 when 40 A can't lift it. */
export const climb = (g: number) => (amps(g) > MOST ? 0 : ((12 - amps(g) * OHM) / KT / g) * DRUM)
/** mm/s it sinks in brake mode: the shorted motor only pushes back while it turns. */
export const sink = (g: number) => ((((LOAD * EFF) / g / KT) * OHM) / KT / g) * DRUM * 1000

const BAR = 1010
const [LONG, HALF] = [620, 240]
const D = 30 // the drum as drawn

export const winch: Spec = {
  view: { high: 1130, wide: 1120, middle: 0, reach: 640, yaw: -0.5, pitch: 0.16 },
  card: { high: 1240, wide: 860 },
  start: { ratio: 20, lock: 0 },
  play: { run: true },
  first: true,
  controls: [
    { kind: 'slide', id: 'ratio', min: 10, max: 60, step: 2, show: (v) => `${v}:1` },
    { kind: 'pick', id: 'lock', n: 2 },
    { kind: 'run' },
  ],
  meters: ({ ratio, lock }, w) => {
    const v = climb(ratio)
    return [
      { name: w.time, to: v ? UPTO / v / (UPTO / climb(60)) : 0, value: v ? (UPTO / v).toFixed(1) : w.never, unit: v ? w.s : '' },
      { name: w.amps, to: Math.min(1, amps(ratio) / 48), value: String(Math.round(amps(ratio))), unit: w.a },
      { name: w.sink, to: lock ? 0 : Math.min(1, sink(ratio) / 60), value: lock ? '0' : String(Math.round(sink(ratio))), unit: w.mms },
    ]
  },
  line: ({ ratio, lock }, w) => (amps(ratio) > MOST ? w.weak : lock ? w.held : w.slides),
  words: {
    en: {
      ratio: 'Gear ratio', lock: 'What holds it at the end', lock0: 'Motor brake', lock1: 'Ratchet', run: 'Climb, then cut the power',
      time: 'Climb 450 mm', amps: 'Motor current', sink: 'Sinks after', s: 's', a: 'A', mms: 'mm/s', never: 'Stuck',
      weak: 'Too fast a ratio. At 40 A this motor can’t lift the robot at all.',
      held: 'A tooth of steel holds the robot. No power, no sinking, whatever the ratio.',
      slides: 'Brake mode only pushes back while the motor turns, so the robot creeps down. A higher ratio makes it slower, but it never stops.',
      note: 'Worked out for 60 kg on a 25 mm drum with one X60, limited to 40 A. Friction would slow the sinking a little.',
    },
    he: {
      ratio: 'יחס העברה', lock: 'מה מחזיק אותו בסוף', lock0: 'בלימת מנוע', lock1: 'מחגר', run: 'לטפס, ואז לכבות',
      time: 'לטפס 450 מ"מ', amps: 'זרם במנוע', sink: 'שוקע אחר כך', s: 'שנ\'', a: 'אמפר', mms: 'מ"מ/שנ\'', never: 'תקוע',
      weak: 'יחס מהיר מדי. ב-40 אמפר המנוע הזה לא מצליח להרים את הרובוט בכלל.',
      held: 'שן של פלדה מחזיקה את הרובוט. אין חשמל ואין שקיעה, בכל יחס.',
      slides: 'בלימת מנוע דוחפת בחזרה רק כשהמנוע מסתובב, אז הרובוט זוחל למטה. יחס גבוה יותר מאט את זה, אבל זה אף פעם לא נעצר.',
      note: 'מחושב ל-60 ק"ג על תוף של 25 מ"מ עם X60 אחד, מוגבל ל-40 אמפר. חיכוך יאט את השקיעה קצת.',
    },
  },
  make: (scene) => {
    const field = new Shape()
    for (const x of [-330, 330]) tubeY(field, 0, BAR + 40, x, -360, 50, 50, GRAPHITE)
    tubeX(field, -355, 355, BAR + 65, -360, 50, 50, GRAPHITE)
    for (const x of [-330, 330]) tubeZ(field, -335, 60, x, BAR + 65, 40, 40, GRAPHITE)
    field.spin([[0, -330], [21, -330], [21, 330], [0, 330]], METAL, { place: { o: [0, BAR, 20], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] }, sides: 36 })
    for (const x of [-330, 330]) tubeY(field, BAR - 26, BAR + 45, x, 20, 40, 40, GRAPHITE)
    scene.add(field)

    // The robot, drawn around its own middle
    const inner = new Shape()
    frame(inner, LONG, HALF)
    bumpers(inner, LONG, HALF, BLUE)
    block(inner, -LONG + 30, 118, -30, 124, -HALF + 30, HALF - 30, GRAPHITE, 10)
    for (const z of [-70, 64]) plate(inner, soften([[-LONG / 2 - 150, 124], [-LONG / 2 + 150, 124], [-LONG / 2 + 74, 380], [-LONG / 2 - 74, 380]], 20), [circle(-LONG / 2, 300, 12), soften([[-LONG / 2 - 104, 150], [-LONG / 2 + 104, 150], [-LONG / 2 + 74, 246], [-LONG / 2 - 74, 246]], 12)], z, 6, GRAPHITE)
    kraken(inner, -LONG / 2, 300, -76)
    block(inner, -LONG + 70, 126, -LONG + 190, 200, -90, 90, PALE, 8)
    const body = scene.add(inner)

    const w = new Shape()
    w.slab({ outer: ring(D - 3, 40), holes: [], from: -34, to: 34 }, METAL)
    for (const z of [-40, 34]) w.slab({ outer: ring(D + 16, 48), holes: holesOn(6, 28, 6), from: z, to: z + 6 }, PALE)
    bar(w, 0, 0, 9, -74, 92, DARK, 6)
    // Ratchet wheel, teeth leaning one way
    const teeth: P2[] = Array.from({ length: 14 }, (_, i) => [polar(52, (i / 14) * Math.PI * 2), polar(40, (i / 14) * Math.PI * 2 + 0.06)]).flat()
    w.slab({ outer: teeth, holes: [hole(ring(20, 24))], from: 76, to: 86 }, METAL)
    const drum = scene.add(w)
    const p = new Shape()
    plate(p, soften([[-12, -12], [12, -12], [10, 62], [-2, 74], [-14, 60]], 5), [circle(0, 0, 5)], 74, 12, HOT)
    const pawl = scene.add(p)

    const h = new Shape()
    // A hook over the bar
    const inside: P2[] = Array.from({ length: 13 }, (_, i) => polar(24, Math.PI - (i / 12) * Math.PI * 1.06))
    const outside: P2[] = Array.from({ length: 13 }, (_, i) => polar(48, -0.19 + (i / 12) * Math.PI * 1.06))
    plate(h, [[-48, -100], [-24, -100], ...inside, ...outside], [circle(-36, -84, 6)], 8, 14, HOT)
    const hook = scene.add(h, [36, BAR, 4])

    const lock = { x: 0, v: 0 }
    let [done, clock, up, vel] = [0, -1, 0, 0]
    let phase: 'rest' | 'climb' | 'hang' = 'rest'
    return ({ dt, time, still, v, runs }) => {
      if (runs !== done && time > READY) {
        done = runs
        clock = 0
        phase = 'climb'
        up = 0
        vel = 0
      }
      if (still) lock.x = v.lock
      else spring(lock, v.lock, 140, dt)
      if (phase === 'climb') {
        const want = climb(v.ratio)
        vel += (want - vel) * Math.min(1, dt * 7)
        up += vel * dt
        clock += dt
        if (still) up = want ? UPTO : 0
        if (up >= UPTO) {
          up = UPTO
          phase = 'hang'
          clock = 0
        } else if (!want && clock > 1.6) phase = 'rest'
      } else if (phase === 'hang') {
        clock += dt
        if (!v.lock && clock > 0.5 && !still) up = Math.max(0, up - (sink(v.ratio) / 1000) * dt)
        // Stops watching after a while, so the page can sleep
        if (clock > 9) phase = 'rest'
      }
      const strain = phase === 'climb' && !climb(v.ratio) ? Math.sin(clock * 60) * 1.6 : 0
      const y = up * 1000 + strain
      const mid = LONG / 2
      body.at = [mid, y, 0]
      drum.at = [0, y + 300, 0]
      const wound = -(up * 1000) / D
      drum.spin = wound
      const bump = phase === 'climb' ? Math.abs(Math.sin(wound * 7)) * 0.16 : 0
      pawl.at = lock.x > 0.01 ? [58, y + 262, (1 - lock.x) * 130] : AWAY
      pawl.spin = clamp(0.62 - bump, 0, 1)
      hook.at = [36, BAR, 4]
      const top: P2 = [0, BAR - 84]
      const winding: P2[] = Array.from({ length: 13 }, (_, i) => {
        const q = polar(D, -Math.PI * 1.2 * (1 - i / 12))
        return [q[0], y + 300 + q[1]]
      })
      return { belts: time < 1.8 ? [] : [{ path: [...winding, top], z: 0, width: 26, shown: 1, run: up * 1000 }], busy: phase !== 'rest' || lock.v !== 0 || runs !== done }
    }
  },
}
