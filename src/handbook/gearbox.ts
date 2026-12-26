import { BLACK, DARK, METAL, RUBBER, Shape, hole, holesOn, polar, rect, ring, shift, soften, windows, type P2, type Paint, type Place } from '../lib/solid/shapes'
import type { Piece, Scene, V3 } from './scene'

// Our 2026 intake extension, simplified: one Kraken X60, one pair of gears, and a pinion that
// pushes a rack out 318 mm, 13 degrees down. The move is worked out, not animated by hand.

export const TRAVEL = 318
const MASS = 5.9
const AMPS = 40
const KT = 0.0191 // Nm per amp, X60 without FOC
const OHM = 0.032
const EFF = 0.8
const ROTOR = 5e-5 // kg m², a community estimate
const PIN = 0.0127 // m, pitch radius of the 10T 10DP pinion
const TILT = (-13 * Math.PI) / 180
const DOWNHILL = MASS * 9.81 * Math.sin(-TILT)

/** Push at the current limit while closing, uphill. N. */
export const pushAt = (g: number) => (KT * AMPS * g * EFF) / PIN - DOWNHILL

/** Position over time from rest to rest, every 2 ms. */
export function moveAt(g: number, out: boolean): number[] {
  const mass = MASS + ROTOR * (g / PIN) ** 2
  const help = out ? DOWNHILL : -DOWNHILL
  const most = (KT * AMPS * g * EFF) / PIN
  const brake = (most - help) / mass
  const [xs, dt] = [[0], 0.0005]
  let [x, v, i] = [0, 0, 0]
  while (x < TRAVEL / 1000 && i < 8000) {
    const left = TRAVEL / 1000 - x
    if ((v * v) / (2 * brake) >= left) v = Math.max(0.004, v - brake * dt)
    else {
      const amps = Math.min(AMPS, (12 - ((v / PIN) * g) * KT) / OHM)
      v += (((KT * amps * g * EFF) / PIN + help) / mass) * dt
    }
    x += v * dt
    if (++i % 4 === 0) xs.push(x * 1000)
  }
  xs.push(TRAVEL)
  return xs
}

const SILVER: Paint = { tint: [0.86, 0.87, 0.885], shine: 1 }
const GRAPHITE: Paint = { tint: [0.27, 0.275, 0.29], shine: 0.9 }
const PALE: Paint = { tint: [0.9, 0.9, 0.89], shine: 0.7 }
const HOT: Paint = { tint: [1, 0.44, 0.05], shine: 0.3 }

const FLAT: Place = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }
const M = 1.27
/** A gear's outline with a tooth pointing along +x. */
const teeth = (n: number, m: number): P2[] => {
  const r = (n * m) / 2
  const w = Math.PI / n
  return Array.from({ length: n }, (_, i) => {
    const a = i * 2 * w
    return [polar(r - 1.15 * m, a - w * 0.82), polar(r + m, a - w * 0.3), polar(r + m, a + w * 0.3), polar(r - 1.15 * m, a + w * 0.82)]
  }).flat()
}
const RISE = 250 // floor to the rack's pitch line at the pinion
const world = (x: number, y: number, z = 0): V3 => [x * Math.cos(TILT) - y * Math.sin(TILT), RISE + x * Math.sin(TILT) + y * Math.cos(TILT), z]
const FAR: V3 = [0, -6000, 0]

export function gearbox(scene: Scene) {
  // ---------- Fixed: feet, plate, rail ----------
  const base = new Shape()
  const ALONG_X: Place = { ...FLAT, x: [0, 0, -1], z: [1, 0, 0] }
  const tubeEnd = (a: number, b: number): { outer: P2[]; holes: P2[][] } => ({ outer: rect(-a / 2, -b / 2, a / 2, b / 2), holes: [hole(rect(-a / 2 + 2, -b / 2 + 2, a / 2 - 2, b / 2 - 2))] })
  for (const z of [-150, 150]) base.slab({ ...tubeEnd(26, 50), from: -170, to: 300 }, SILVER, { ...ALONG_X, o: [0, 25, z] })
  for (const x of [-157, 287]) base.slab({ ...tubeEnd(26, 50), from: -137, to: 137 }, SILVER, { ...FLAT, o: [x, 25, 0] })
  for (const z of [-150, 150]) for (const x of [-110, 215]) {
    const top = world(x, -34)[1]
    base.slab({ ...tubeEnd(25, 25), from: 50, to: top }, SILVER, { o: [x, 0, z], x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] })
  }
  scene.add(base)
  const rail = new Shape()
  for (const z of [-150, 150]) {
    rail.slab({ ...tubeEnd(25, 25), from: -175, to: 275 }, GRAPHITE, { ...ALONG_X, o: [0, -36, z] })
    for (const x of [-140, 40, 240]) for (const y of [-14]) rail.spin([[0, -11], [9, -11], [9, 11], [0, 11]], DARK, { place: { ...FLAT, o: [x, y, z] }, sides: 24 })
  }
  // Gearbox plate behind the gears
  rail.slab({ outer: soften([[-190, -48], [70, -48], [70, 30], [0, 150], [-120, 150], [-190, 60]], 18), holes: [hole(soften([[-60, 45], [10, 45], [-20, 112], [-60, 112]], 8)), hole(shift(ring(6, 16), 48, -28)), hole(shift(ring(6, 16), -172, -28))], from: -30, to: -24 }, PALE)
  for (const x of [-172, 48]) rail.slab({ outer: ring(8, 20), holes: [], from: -150, to: -30 }, DARK, { ...FLAT, o: [x, -28, 0] })
  const fixed = scene.add(rail)
  fixed.at = world(0, 0)
  fixed.spin = TILT

  // ---------- Moving: racks, cross tube, roller head ----------
  const car = new Shape()
  const pitch = Math.PI * 2.54
  const rack = (): P2[] => {
    const top: P2[] = []
    for (let i = -53; i < 6; i++) {
      const x = i * pitch + pitch / 2 // a gap at 0
      top.push([x - pitch * 0.41, -2.9], [x - pitch * 0.13, 2.4], [x + pitch * 0.13, 2.4], [x + pitch * 0.41, -2.9])
    }
    return [[top[0][0] - 6, -2.9], [top[0][0] - 6, -20], [top[top.length - 1][0] + 60, -20], [top[top.length - 1][0] + 60, -2.9], ...top.slice().reverse()]
  }
  car.slab({ outer: rack(), holes: [], from: -8, to: 8, fine: true }, METAL)
  for (const z of [-150, 150]) car.slab({ ...tubeEnd(20, 14), from: -400, to: 105 }, SILVER, { ...ALONG_X, o: [0, -12, z] })
  car.slab({ ...tubeEnd(25, 25), from: -165, to: 165 }, SILVER, { ...FLAT, o: [105, -11, 0] })
  car.slab({ ...tubeEnd(25, 25), from: -165, to: 165 }, SILVER, { ...FLAT, o: [-410, -11, 0] })
  for (const z of [-168, 165]) car.slab({ outer: soften([[70, -40], [150, -78], [232, -78], [232, -28], [170, 34], [84, 34], [70, 14]], 14), holes: [hole(shift(ring(13, 20), 118, -8)), hole(shift(ring(9, 18), 152, -36))], from: z, to: z + 5 }, GRAPHITE)
  for (const [x, y, r] of [[206, -52, 24], [160, 12, 19]] as const) {
    car.spin([[0, -160], [6, -160], [6, 160], [0, 160]], METAL, { place: { ...FLAT, o: [x, y, 0] }, sides: 18 })
    for (let z = -140; z <= 140; z += 40) car.spin([[6, z - 14], [r - 2, z - 14], [r, z - 11], [r, z + 11], [r - 2, z + 14], [6, z + 14]], RUBBER, { place: { ...FLAT, o: [x, y, 0] }, sides: 30 })
  }
  const head = scene.add(car)

  // ---------- Motor with its pinion, and the pinion that drives the rack ----------
  const kraken = new Shape()
  kraken.spin([[0, -118], [27, -118], [30, -115], [30, -33], [27, -30], [0, -30]], BLACK, { sides: 44 })
  for (const z of [-106, -94, -82, -70, -58]) kraken.spin([[30, z], [31.6, z + 1], [31.6, z + 5], [30, z + 6]], BLACK, { sides: 44, bare: true })
  const motor = scene.add(kraken)
  const small = new Shape()
  small.slab({ outer: teeth(12, M), holes: [hole(ring(3.5, 16))], from: 14, to: 27 }, HOT)
  small.spin([[0, -24], [4, -24], [4, 31], [0, 31]], DARK, { sides: 16 })
  const drive = scene.add(small)
  const out = new Shape()
  out.slab({ outer: teeth(10, 2.54), holes: [], from: -9, to: 9 }, METAL)
  out.spin([[0, -24], [6.3, -24], [6.3, 34], [0, 34]], DARK, { sides: 6 })
  const shaft = scene.add(out)

  const gears = new Map<number, Piece>()
  const gearFor = (n: number) => {
    let p = gears.get(n)
    if (!p) {
      const g = new Shape()
      const r = (n * M) / 2
      g.slab({ outer: teeth(n, M), holes: r > 34 ? [hole(ring(6.4, 6)), ...windows(5, 16, r - 8, 9, { soft: 3 })] : [hole(ring(6.4, 6)), ...holesOn(5, r * 0.62, r * 0.16)], from: 16, to: 25, fine: true }, SILVER)
      p = scene.add(g)
      gears.set(n, p)
    }
    return p
  }

  /** `far`: how far out it is. `reach`: the gear size the motor stands off for, so it can slide between two. */
  function pose(ratio: number, far: number, reach: number) {
    const n = Math.round(ratio * 12)
    head.at = world(far, 0)
    head.spin = TILT
    const a = far / 12.7 - Math.PI / 2
    shaft.at = world(0, 12.7)
    shaft.spin = a + TILT
    const gear = gearFor(n)
    for (const [, g] of gears) g.at = FAR
    gear.at = shaft.at
    gear.spin = shaft.spin
    const phi = 2.35
    const apart = ((12 * reach + 12) * M) / 2
    motor.at = world(Math.cos(phi) * apart, 12.7 + Math.sin(phi) * apart)
    drive.at = motor.at
    // The pinion's gap meets the gear's tooth
    const w = Math.PI * 2
    drive.spin = TILT + phi + Math.PI - (w / 12) * (0.5 - ((phi - a) * n) / w)
  }
  return { pose }
}
