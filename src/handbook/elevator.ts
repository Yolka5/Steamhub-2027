import { BLACK, DARK, METAL, RUBBER, Shape, hole, holesOn, polar, rect, ring, shift, soften, type P2, type Paint, type Place } from '../lib/solid/shapes'
import type { Belt, Scene, V3 } from './scene'

// A two-stage elevator, in mm, rigged two ways. Everything that moves is worked out from two
// numbers: how far the middle stage is up, and how far the carriage is up inside it.

export type Rig = 'cascade' | 'continuous'
export const STROKE = 700
export const LIFT = STROKE * 2
/** Example weights, kg. */
export const CARRIAGE = 5
export const STAGE = 4

/** Where both parts are at this lift. Continuous: the light carriage goes first, then takes the stage along. */
export const partsAt = (rig: Rig, lift: number) => (rig === 'cascade' ? { stage: lift / 2, car: lift / 2 } : { stage: Math.max(0, lift - STROKE), car: Math.min(lift, STROKE) })

/** Pull the motors have to give, N: only holding, no friction. */
export const pullAt = (rig: Rig, lift: number) => 9.81 * (rig === 'cascade' ? 2 * CARRIAGE + STAGE : lift < STROKE ? CARRIAGE : CARRIAGE + STAGE)

const SILVER: Paint = { tint: [0.86, 0.87, 0.885], shine: 1 }
const GRAPHITE: Paint = { tint: [0.27, 0.275, 0.29], shine: 0.9 }
const PALE: Paint = { tint: [0.9, 0.9, 0.89], shine: 0.7 }

const UP: Place = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] }
const ALONG_X: Place = { o: [0, 0, 0], x: [0, 0, -1], y: [0, 1, 0], z: [1, 0, 0] }
const at = (p: Place, x: number, y: number, z: number): Place => ({ ...p, o: [x, y, z] })

/** Rectangular tube: open ends you can look into. */
function tube(s: Shape, a: number, b: number, long: number, place: Place, paint: Paint) {
  const w = 2
  s.slab({ outer: rect(-a / 2, -b / 2, a / 2, b / 2), holes: [hole(rect(-a / 2 + w, -b / 2 + w, a / 2 - w, b / 2 - w))], from: 0, to: long }, paint, place)
}
/** An upright: the front and back walls carry the row of holes every team drills. */
function upright(s: Shape, x: number, y0: number, long: number, paint: Paint) {
  const holes = Array.from({ length: Math.floor((long - 30) / 50) }, (_, i) => hole(shift(ring(4.2, 14), 0, 40 + i * 50)))
  for (const [z0, z1] of [[23, 25], [-25, -23]]) s.slab({ outer: rect(-12.5, 0, 12.5, long), holes, from: z0, to: z1 }, paint, { o: [x, y0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })
  for (const k of [-1, 1]) s.slab({ outer: rect(k > 0 ? 10.5 : -12.5, -23, k > 0 ? 12.5 : -10.5, 23), holes: [], from: 0, to: long, bare: true }, paint, at(UP, x, y0, 0))
}
const roller = (s: Shape, r: number, x: number, y: number, z0: number, z1: number, paint: Paint) => s.spin([[0, z0], [r, z0], [r, z1], [0, z1]], paint, { place: { o: [x, y, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, sides: 28 })

const LANE = 44 // z the belts run in, in front of the uprights
const R = 18
function pulley(scene: Scene) {
  const s = new Shape()
  const spokes = holesOn(5, 10.5, 3, 0.3)
  s.slab({ outer: ring(R - 2.6, 40), holes: spokes, from: -9, to: 9 }, METAL)
  for (const z of [-11, 9]) s.slab({ outer: ring(R + 3.5, 44), holes: spokes, from: z, to: z + 2 }, PALE)
  s.spin([[0, 11], [4.5, 11], [4.5, 15], [0, 15]], DARK, { sides: 6 })
  return scene.add(s)
}

export function elevator(scene: Scene) {
  // ---------- Fixed: frame, outer uprights, braces, motors ----------
  const base = new Shape()
  for (const x of [-327, 327]) tube(base, 26, 50, 660, { o: [x, 25, -340], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, SILVER)
  for (const z of [-327, 0, 307]) tube(base, 26, 50, 628, at(ALONG_X, -314, 25, z), SILVER)
  for (const x of [-265, 265]) {
    upright(base, x, 50, 1000, SILVER)
    const [a, b]: V3[] = [[x, 830, -25], [x, 50, -318]]
    const l = Math.hypot(b[1] - a[1], b[2] - a[2])
    const z: V3 = [0, (a[1] - b[1]) / l, (a[2] - b[2]) / l]
    tube(base, 22, 22, l - 6, { o: b, x: [1, 0, 0], y: [0, -z[2], z[1]].map((v) => -v) as V3, z }, SILVER)
    // Gusset where the brace meets the upright's foot
    const g = soften([[-13, 0], [13, 0], [13, 120], [-13, 120]] as P2[], 6)
    base.slab({ outer: g, holes: [30, 60, 90].map((y) => hole(shift(ring(3, 12), 0, y))), from: 25, to: 28 }, GRAPHITE, { o: [x, 50, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })
    // Motor behind, its gearbox plate in front of it
    base.spin([[0, -132], [27, -132], [30, -129], [30, -46], [27, -43], [0, -43]], BLACK, { place: { o: [x, 125, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, sides: 44 })
    for (const z of [-118, -106, -94, -82, -70]) base.spin([[30, z], [31.6, z + 1], [31.6, z + 5], [30, z + 6]], BLACK, { place: { o: [x, 125, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, sides: 44, bare: true })
    base.slab({ outer: soften(rect(-38, -42, 38, 42), 10), holes: holesOn(4, 38, 3, Math.PI / 4), from: -43, to: -37 }, PALE, { o: [x, 125, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })
    const k = Math.sign(x)
    // Rollers that guide the middle stage, and the bracket that holds the second belt
    for (const z of [-20, 6]) roller(base, 8.6, x - k * 21.5, 1030, z, z + 14, DARK)
    base.slab({ outer: k > 0 ? rect(-40, -9, 10, 9) : rect(-10, -9, 40, 9), holes: [], from: 25, to: 33 }, GRAPHITE, { o: [x, 960, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })
  }
  tube(base, 25, 50, 555, at(ALONG_X, -277.5, 1025, -38), SILVER)
  scene.add(base)

  // ---------- Middle stage ----------
  const mid = new Shape()
  for (const x of [-222, 222]) {
    upright(mid, x, 0, 960, GRAPHITE)
    const k = Math.sign(x)
    for (const z of [-20, 6]) roller(mid, 8.6, x + k * 21.5, 26, z, z + 14, DARK)
    mid.slab({ outer: k > 0 ? rect(-10, -11, 31, 11) : rect(-31, -11, 10, 11), holes: [], from: 25, to: 34 }, PALE, { o: [x, 60, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })
  }
  for (const y of [12.5, 947.5]) tube(mid, 25, 25, 419, at(ALONG_X, -209.5, y, y > 500 ? -10 : 0), GRAPHITE)
  const stage = scene.add(mid, [0, 75, 0])

  // ---------- Carriage: plate, two arms, rollers that hold the game piece ----------
  const car = new Shape()
  const FRONT: Place = { o: [0, 0, 22], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }
  const win = (x0: number, x1: number): P2[] => soften([[x0, 45], [x1, 45], [x1, 155], [x0, 155]], 14).slice().reverse()
  car.slab({ outer: soften(rect(-190, 0, 190, 200), 16), holes: [win(-92, -8), win(8, 92), ...[-160, 160].flatMap((x) => [25, 100, 175].map((y) => hole(shift(ring(4, 14), x, y))))], from: 0, to: 6 }, PALE, FRONT)
  for (const y of [18, 182]) tube(car, 30, 25, 376, at(ALONG_X, -188, y, 6), SILVER)
  for (const k of [-1, 1]) {
    for (const y of [22, 178]) for (const z of [-18, 4]) roller(car, 8.6, k * 200.5, y, z, z + 14, DARK)
    car.slab({ outer: rect(-19, -13, 19, 13), holes: [], from: 6, to: 17 }, GRAPHITE, { ...FRONT, o: [k * 184, 150, 22] })
    const arm: P2[] = soften([[0, 40], [0, 160], [70, 150], [215, 96], [215, 60], [70, 48]], 14)
    // Seen from the side: x of the outline points at you
    const side: Place = { o: [k * 125 - 3, 0, 28], x: [0, 0, 1], y: [0, 1, 0], z: [-1, 0, 0] }
    const cut = [hole(shift(ring(18, 24), 62, 100)), hole(shift(ring(13, 20), 112, 98)), hole(shift(ring(9, 18), 152, 88))]
    car.slab({ outer: arm, holes: cut, from: -6, to: 0 }, GRAPHITE, side)
  }
  const X = (y: number, z: number): Place => ({ o: [0, y, z], x: [0, 0, -1], y: [0, 1, 0], z: [1, 0, 0] })
  for (const [y, z] of [[78, 226], [112, 150]] as const) {
    car.spin([[0, -121], [6, -121], [6, 121], [0, 121]], METAL, { place: X(y, z), sides: 18 })
    for (const x of [-84, -42, 0, 42, 84]) car.spin([[6, x - 13], [22, x - 13], [24, x - 10], [24, x + 10], [22, x + 13], [6, x + 13]], RUBBER, { place: X(y, z), sides: 32 })
  }
  const carriage = scene.add(car, [0, 105, 0])

  const wheels = [-1, 1].map((k) => ({ k, drum: pulley(scene), top: pulley(scene), low: pulley(scene), high: pulley(scene) }))

  /** Puts every piece where it belongs and says where the belts run. `mix`: 0 cascade, 1 continuous. */
  function pose(rig: Rig, mid: number, up: number, shown: number): Belt[] {
    const [sy, cy] = [75 + mid, 105 + mid + up]
    stage.at = [0, sy, 0]
    carriage.at = [0, cy, 0]
    const belts: Belt[] = []
    for (const { k, drum, top, low, high } of wheels) {
      const cascade = rig === 'cascade'
      const hx = cascade ? 215 : 193
      const D: P2 = [265, 125]
      const T: P2 = [265, 1015]
      const L: P2 = [229, sy + 40]
      const H: P2 = [hx, sy + 945]
      const far = -5000 // not part of this rigging
      drum.at = [k * D[0], D[1], LANE]
      top.at = [k * T[0], T[1], LANE]
      low.at = [k * L[0], cascade ? far : L[1], LANE]
      high.at = [k * H[0], H[1], LANE]
      const ran = cascade ? mid : mid + up
      drum.spin = top.spin = (k * ran) / R
      low.spin = (-k * up) / R
      high.spin = (k * (cascade ? mid : up)) / R
      const arc = (c: P2, a0: number, a1: number) => Array.from({ length: 17 }, (_, i): P2 => {
        const [x, y] = polar(R, a0 + ((a1 - a0) * i) / 16)
        return [c[0] + x, c[1] + y]
      })
      const PI = Math.PI
      const side = (p: P2[]) => p.map(([x, y]): P2 => [k * x, y])
      const z = LANE
      if (cascade) {
        // Loop from the motor to the top, clamped to the stage; then a second belt over the stage to the carriage
        const clamp: P2 = [265 - R, sy + 60]
        belts.push({ path: side([clamp, ...arc(T, PI, 0), ...arc(D, 0, -PI), clamp]), z, width: 15, shown })
        belts.push({ path: side([[hx - R, cy + 150], ...arc(H, PI, 0), [hx + R, 962]]), z, width: 15, shown })
      } else {
        belts.push({ path: side([[hx - R, cy + 150], ...arc(H, PI, 0), ...arc(L, PI, 2 * PI), ...arc(T, PI, 0), ...arc(D, 0, -PI * 1.2)]), z, width: 15, shown })
      }
    }
    return belts
  }
  return { pose }
}
