import { DARK, METAL, Shape, soften } from '../../lib/solid/shapes'
import { READY, clamp, ease, spring } from '../drawing'
import { BLUE, GRAPHITE, GREEN, HOT, PALE, SILVER, bar, block, bumpers, circle, frame, kraken, plate, roller, tubeY, tubeZ, wheel, type Spec, type Tag } from '../kit'
import type { V3 } from '../scene'

// A robot made of the parts the top ones share: a low intake, an elevator in the middle, a light
// gripper, and a winch at the back. Pull the slider and it comes apart.

const [LONG, HALF] = [680, 250]
const MID = LONG / 2

export const apart: Spec = {
  view: { high: 1100, wide: 1480, middle: 0, reach: 900, yaw: 0.52, pitch: 0.17 },
  card: { high: 1300, wide: 1500 },
  start: { far: 0 },
  play: { v: { far: 100 } },
  controls: [{ kind: 'slide', id: 'far', min: 0, max: 100, step: 1, show: (v) => `${v}%` }],
  tags: ['base', 'intake', 'lift', 'hand', 'climb'],
  words: {
    en: { far: 'Taken apart', base: 'Drive base', intake: 'Intake', lift: 'Elevator', hand: 'End effector', climb: 'Climber', note: 'Not one real robot. It’s the shape that keeps coming back in the ones below: heavy things low, light things high.' },
    he: { far: 'כמה מפורק', base: 'בסיס נסיעה', intake: 'איסוף', lift: 'מעלית', hand: 'יחידת קצה', climb: 'מטפס', note: 'זה לא רובוט אמיתי אחד. זאת הצורה שחוזרת ברובוטים שלמטה: מה שכבד למטה, מה שקל למעלה.' },
  },
  make: (scene) => {
    const base = new Shape()
    frame(base, LONG, HALF)
    bumpers(base, LONG, HALF, BLUE)
    block(base, -LONG + 28, 70, -28, 74, -HALF + 28, HALF - 28, GRAPHITE)
    block(base, -LONG + 40, 76, -LONG + 220, 156, -90, 86, DARK, 10)
    for (const x of [-390, -300, -210]) block(base, x, 76, x + 60, 98, 60, 170, PALE, 5)

    const intake = new Shape()
    for (const z of [-HALF + 60, HALF - 66]) plate(intake, soften([[-66, 160], [-22, 150], [40, 214], [180, 214], [226, 168], [292, 172], [286, 236], [206, 278], [6, 278], [-60, 210]], 16), [circle(-34, 190, 11), circle(262, 204, 9), soften([[14, 230], [180, 230], [190, 262], [24, 262]], 7)], z, 6, PALE)
    roller(intake, 262, 204, 32, -HALF + 74, HALF - 74, GREEN)
    roller(intake, 176, 190, 22, -HALF + 74, HALF - 74)
    tubeZ(intake, -HALF + 66, HALF - 66, 24, 246, 26, 26)
    bar(intake, -34, 190, 11, -HALF + 40, HALF - 44, METAL)
    kraken(intake, 76, 246, -HALF + 60)

    const lift = new Shape()
    for (const z of [-140, 140]) {
      tubeY(lift, 122, 860, -MID, z, 50, 26)
      tubeY(lift, 160, 900, -MID + 2, z * 0.76, 44, 22, PALE)
      // Braces back to the frame's corners
      plate(lift, [[-MID - 14, 560], [-MID + 14, 560], [-LONG + 70, 122], [-LONG + 38, 122]].reverse() as [number, number][], [], z - 4, 8, GRAPHITE)
    }
    for (const y of [140, 848]) tubeZ(lift, -127, 127, -MID, y, 50, 26)
    tubeZ(lift, -96, 96, -MID + 2, 890, 44, 22, PALE)
    kraken(lift, -MID + 60, 176, -154)
    kraken(lift, -MID - 60, 176, -154)

    const hand = new Shape()
    for (const z of [-76, 70]) plate(hand, soften([[-MID - 34, 690], [-MID + 34, 690], [-MID + 34, 800], [-MID - 34, 800]], 8), [circle(-MID, 745, 16)], z, 6, GRAPHITE)
    for (const z of [-52, 46]) plate(hand, soften([[-MID + 20, 700], [-MID + 180, 716], [-MID + 300, 700], [-MID + 322, 726], [-MID + 300, 806], [-MID + 262, 806], [-MID + 180, 782], [-MID + 20, 792]], 12), [circle(-MID + 90, 746, 17), circle(-MID + 150, 748, 13), circle(-MID + 296, 720, 7), circle(-MID + 282, 790, 7)], z, 6, HOT)
    for (const [x, y] of [[-MID + 296, 720], [-MID + 282, 790]] as const) {
      wheel(hand, 30, 74, GREEN, x, y)
      bar(hand, x, y, 6.4, -64, 62, METAL, 6)
    }
    kraken(hand, -MID + 60, 746, -76)

    const climb = new Shape()
    for (const z of [-60, 54]) plate(climb, soften([[-LONG - 4, 122], [-LONG + 128, 122], [-LONG + 100, 330], [-LONG + 24, 330]], 14), [circle(-LONG + 62, 276, 11), soften([[-LONG + 26, 150], [-LONG + 100, 150], [-LONG + 88, 226], [-LONG + 38, 226]], 9)], z, 6, GRAPHITE)
    roller(climb, -LONG + 62, 276, 26, -46, 46, METAL, 92)
    kraken(climb, -LONG + 62, 276, -66)
    tubeY(climb, 330, 640, -LONG + 62, 0, 26, 26, SILVER)
    plate(climb, soften([[-LONG + 49, 620], [-LONG + 75, 620], [-LONG + 75, 716], [-LONG + 10, 716], [-LONG - 10, 690], [-LONG - 10, 640], [-LONG + 12, 640], [-LONG + 20, 686], [-LONG + 49, 686]], 7), [], 14, 12, HOT)

    const parts: { id: string; p: ReturnType<typeof scene.add>; out: V3; tag: V3 }[] = [
      { id: 'base', p: scene.add(base), out: [0, 0, 0], tag: [-MID, 24, HALF + 60] },
      { id: 'intake', p: scene.add(intake), out: [250, 40, 60], tag: [130, 320, 120] },
      { id: 'lift', p: scene.add(lift), out: [0, 300, 0], tag: [-MID - 160, 960, 0] },
      { id: 'hand', p: scene.add(hand), out: [330, 400, 0], tag: [-MID + 170, 850, 60] },
      { id: 'climb', p: scene.add(climb), out: [-290, 190, 0], tag: [-LONG + 62, 770, 0] },
    ]
    const far = { x: 0, v: 0 }
    return ({ dt, time, still, v }) => {
      const want = time < READY ? 0 : v.far / 100
      if (still) far.x = v.far / 100
      else spring(far, want, 70, dt)
      const tags: Tag[] = []
      parts.forEach(({ id, p, out, tag }, i) => {
        // The outer ones leave first
        const k = ease(clamp(far.x * 1.5 - (parts.length - 1 - i) * 0.1, 0, 1))
        p.at = [MID + out[0] * k, out[1] * k, out[2] * k]
        tags.push({ id, at: [tag[0] + p.at[0], tag[1] + p.at[1], tag[2] + p.at[2]], on: clamp((far.x - 0.45) * 4, 0, 1) })
      })
      return { busy: far.v !== 0 || far.x !== want, tags }
    }
  },
}
