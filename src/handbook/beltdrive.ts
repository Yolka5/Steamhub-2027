import { BLACK, DARK, METAL, Shape, hole, holesOn, polar, rect, ring, shift, soften, type P2, type Paint, type Place } from '../lib/solid/shapes'
import type { Belt, Scene } from './scene'

// Why a belt skips: a motor pulley on a bracket, a belt, and an arm with a weight. Not a
// calculation. The bend is drawn far bigger than real, so you can see it.

const SILVER: Paint = { tint: [0.86, 0.87, 0.885], shine: 1 }
const GRAPHITE: Paint = { tint: [0.27, 0.275, 0.29], shine: 0.9 }
const PALE: Paint = { tint: [0.9, 0.9, 0.89], shine: 0.7 }
const FLAT: Place = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }

const [A, B] = [{ x: -190, r: 24 }, { x: 120, r: 58 }]
const Y = 330
/** One tooth of the big pulley, radians. */
export const TOOTH = 8 / B.r
export const MOST = 8

function pulley(r: number, bore: number) {
  const s = new Shape()
  const holes = r > 40 ? holesOn(6, r * 0.6, r * 0.17) : holesOn(5, r * 0.62, r * 0.13)
  s.slab({ outer: ring(r - 3, 56), holes: [...holes, hole(ring(bore, 24))], from: -11, to: 11 }, METAL)
  for (const z of [-14, 11]) s.slab({ outer: ring(r + 5, 60), holes: [...holes, hole(ring(bore, 24))], from: z, to: z + 3 }, PALE)
  return s
}

export function beltdrive(scene: Scene) {
  const base = new Shape()
  for (const z of [-95, 55]) base.slab({ outer: rect(-13, -25, 13, 25), holes: [hole(rect(-11, -23, 11, 23))], from: -300, to: 300 }, SILVER, { o: [0, 25, z], x: [0, 0, -1], y: [0, 1, 0], z: [1, 0, 0] })
  for (const x of [-287, 287]) base.slab({ outer: rect(-13, -25, 13, 25), holes: [hole(rect(-11, -23, 11, 23))], from: -82, to: 42 }, SILVER, { ...FLAT, o: [x, 25, 0] })
  // The arm's side: two solid plates
  for (const z of [-60, 34]) base.slab({ outer: soften([[40, 50], [200, 50], [165, Y + 30], [150, Y + 46], [90, Y + 46], [75, Y + 30]], 12), holes: [hole(shift(ring(9, 24), B.x, Y)), hole(soften([[88, 90], [152, 90], [136, Y - 80], [104, Y - 80]], 12))], from: z, to: z + 6 }, GRAPHITE)
  scene.add(base)
  // The motor's side: a tall plate, only at the back
  const back = new Shape()
  const tower = (): P2[] => soften([[-45, -Y + 50], [45, -Y + 50], [34, 28], [20, 42], [-20, 42], [-34, 28]], 10)
  const cut = hole(soften([[-22, -Y + 85], [22, -Y + 85], [15, -56], [-15, -56]], 8))
  back.slab({ outer: tower(), holes: [cut], from: -60, to: -54 }, GRAPHITE)
  back.spin([[0, -150], [27, -150], [30, -147], [30, -63], [27, -60], [0, -60]], BLACK, { sides: 44 })
  for (const z of [-138, -126, -114, -102, -90]) back.spin([[30, z], [31.6, z + 1], [31.6, z + 5], [30, z + 6]], BLACK, { sides: 44, bare: true })
  const post = scene.add(back, [A.x, Y, 0])
  const front = new Shape()
  front.slab({ outer: tower(), holes: [cut, hole(ring(7, 20))], from: 34, to: 40 }, PALE)
  front.spin([[7, 40], [13, 40], [13, 44], [7, 44]], METAL, { sides: 28 })
  const guard = scene.add(front, [A.x, Y, 0])

  const small = pulley(A.r, 5)
  small.spin([[0, -58], [5, -58], [5, 46], [0, 46]], DARK, { sides: 18 })
  const drive = scene.add(small, [A.x, Y, 0])
  const large = pulley(B.r, 8)
  large.spin([[0, -66], [8, -66], [8, 56], [0, 56]], DARK, { sides: 6 })
  const driven = scene.add(large, [B.x, Y, 0])

  const limb = new Shape()
  limb.slab({ outer: soften([[-34, -24], [34, -22], [232, -13], [232, 13], [34, 22], [-34, 24]], 9), holes: [hole(ring(8, 6)), ...[80, 122, 160].map((x, i) => hole(shift(ring(11 - i * 2, 20), x, 0)))], from: 46, to: 54 }, SILVER)
  limb.spin([[0, 40], [9, 40], [9, 112], [0, 112]], DARK, { place: { ...FLAT, o: [214, 0, 0] }, sides: 24 })
  const arm = scene.add(limb, [B.x, Y, 0])
  const plates = Array.from({ length: MOST }, () => {
    const s = new Shape()
    s.spin([[9.5, 0], [34, 0], [36, 1.5], [36, 4.5], [34, 6], [9.5, 6]], GRAPHITE, { closed: true, sides: 44 })
    return scene.add(s, [0, -6000, 0])
  })

  /**
   * `bend`: mm the motor pulley leans in. `angle`: of the arm. `turn`: of the motor.
   * `weight` may be between two whole plates while one slides on.
   */
  function pose(bend: number, angle: number, turn: number, weight: number, both: number): Belt[] {
    const x = A.x + bend
    // The plate leans from its foot; the pulley at its top moves the most
    post.at = [A.x + bend * 0.85, Y, 0]
    post.spin = -bend / 260
    guard.at = both > 0.01 ? [A.x, Y, (1 - both) * 160] : [0, -6000, 0]
    drive.at = [x, Y, 0]
    drive.spin = turn
    driven.at = [B.x, Y, 0]
    driven.spin = angle
    arm.at = [B.x, Y, 0]
    arm.spin = angle
    plates.forEach((p, i) => {
      const k = Math.min(1, Math.max(0, weight - i))
      p.at = k > 0 ? [B.x + 214 * Math.cos(angle), Y + 214 * Math.sin(angle), 56 + i * 6.6 + (1 - k) * 130] : [0, -6000, 0]
      p.spin = angle
    })
    const d = B.x - x
    const lean = Math.asin((B.r - A.r) / d)
    const arc = (cx: number, r: number, a0: number, a1: number): P2[] => Array.from({ length: 25 }, (_, i) => {
      const [px, py] = polar(r, a0 + ((a1 - a0) * i) / 24)
      return [cx + px, Y + py]
    })
    const PI = Math.PI
    const right = arc(B.x, B.r, PI / 2 + lean, -PI / 2 - lean)
    const left = arc(x, A.r, -PI / 2 - lean, -PI * 1.5 + lean)
    // The upper side carries the load and stays straight; the lower one hangs
    const [p, q] = [right[right.length - 1], left[0]]
    const sag = Math.sqrt(Math.max(0, bend)) * 11
    const low = Array.from({ length: 23 }, (_, i): P2 => {
      const u = (i + 1) / 24
      return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u - sag * 4 * u * (1 - u)]
    })
    return [{ path: [...left.slice(-1), ...right, ...low, ...left], z: 0, width: 20, shown: 1 }]
  }
  return { pose }
}
