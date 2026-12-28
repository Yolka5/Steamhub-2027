import { roomKit, type Room } from './roomKit'
import { type Motions, REST, leverTip, wheelKnob } from './people/motion.js'

// The workshop drawn as clay (WORKSHOP_MAP.md): about 9 × 5.4 m, seen from the entry at the
// front left, leaning right. x: left wall 0 to right wall 9. y: back wall 0 to the front wall 5.4
// (the hallway window). z: up. Metres. Built once at load; to move something, change its numbers.

export type { Face, Poly, Room, Shadow, Spot, Tone } from './roomKit'

const RW = 9
const RD = 5.4
const WH = 2.4

function build(an: Motions = {}, only?: string[]): Room {
  const aL = an.lathe ?? REST.lathe,
    aM = an.mill ?? REST.mill,
    aS = an.saw ?? REST.saw
  const k = roomKit({ s: 80, kx: 0.12, ky: 0.84, ys: 0.86, ox: 50, oy: 300 }, only)
  const { P, pts, poly, begin, end, bar, prism, box, cbox, rot, prismX, cylZ, band, cylY, cylX, hose, tube, strip, tstrip, dots, shadow, rshadow } = k
  void prism
  void rot
  const legs = (x: number, y: number, w: number, d: number, h: number, leg = 0.06) => {
    for (const [lx, ly] of [
      [x, y],
      [x + w - leg, y],
      [x, y + d - leg],
      [x + w - leg, y + d - leg],
    ])
      box(lx, ly, leg, leg, 0, h)
  }
  const table = (x: number, y: number, w: number, d: number, h: number, top = 0.06) => {
    shadow(x, y, w, d, 0.04)
    legs(x, y, w, d, h - top)
    box(x, y, w, d, h - top, top)
  }
  const crate = (x: number, y: number, w: number, d: number, z: number, h: number) => {
    box(x, y, w, d, z, h, 'w2')
    box(x + 0.02, y + 0.02, w - 0.04, d - 0.04, z + h - 0.005, 0.005)
    // what's in it, a rim, ribs and a hand hole
    for (let i = 0; i < 4; i++) {
      const cx = x + 0.08 + ((w - 0.2) * i) / 3
      if (i % 2) cylZ(cx, y + d * 0.35, 0.03, z + h, 0.03, 'd')
      else box(cx - 0.03, y + d * 0.45, 0.09, 0.07, z + h, 0.025)
    }
    box(x - 0.01, y + d - 0.02, w + 0.02, 0.03, z + h - 0.03, 0.03)
    for (let i = 0; i < 5; i++) strip(x + 0.04 + ((w - 0.1) * i) / 4, x + 0.05 + ((w - 0.1) * i) / 4, y + d + 0.002, z + 0.02, h * 0.45, 'd')
    strip(x + w / 2 - 0.06, x + w / 2 + 0.06, y + d + 0.011, z + h * 0.66, 0.025, 'd')
  }
  const vise = (x: number, y: number, a: number, t: 'n' | 'w2' = 'n') => {
    prism(rot(x, y, 0.12, 0.2, a), 0.9, 0.06, t) // base
    prism(rot(x, y, 0.16, 0.06, a), 0.96, 0.1, t) // jaws
    const dx = -Math.sin(a) * 0.14
    const dy = Math.cos(a) * 0.14
    prism(rot(x + dx, y + dy, 0.16, 0.06, a), 0.96, 0.1, t)
    prism(rot(x + dx * 0.5, y + dy * 0.5, 0.05, 0.12, a), 0.97, 0.05, 'd') // screw
    prism(rot(x - dx * 0.1, y - dy * 0.1, 0.15, 0.015, a), 1.06, 0.008, 'd') // jaw plates
    prism(rot(x + dx * 0.72, y + dy * 0.72, 0.15, 0.015, a), 1.06, 0.008, 'd')
    prism(rot(x + dx * 1.7, y + dy * 1.7, 0.22, 0.014, a), 1.0, 0.014, 'd') // handle, with its two balls
    for (const s of [-0.11, 0.11]) cylZ(x + dx * 1.7 + s * Math.cos(a), y + dy * 1.7 + s * Math.sin(a), 0.014, 0.995, 0.025, 'd')
  }
  // Things left on tables
  const spanner = (x: number, y: number, z: number, a: number, l = 0.24) => {
    prism(rot(x, y, l, 0.022, a), z, 0.01, 'd')
    for (const s of [-1, 1]) {
      cylZ(x + (s * l * Math.cos(a)) / 2, y + (s * l * Math.sin(a)) / 2, 0.028, z, 0.013, 'd')
      cylZ(x + (s * l * Math.cos(a)) / 2, y + (s * l * Math.sin(a)) / 2, 0.012, z + 0.013, 0.002, 'w2')
    }
  }
  const pulley = (x: number, y: number, z: number, r: number) => {
    cylZ(x, y, r, z, 0.03, 'd')
    for (let i = 0; i < 18; i++) cylZ(x + r * Math.cos((i * Math.PI) / 9), y + r * Math.sin((i * Math.PI) / 9), 0.008, z, 0.034)
    cylZ(x, y, r * 0.78, z + 0.03, 0.002, 'w2')
    for (let i = 0; i < 3; i++) prism(rot(x, y, r * 1.6, 0.022, (i * Math.PI) / 3), z + 0.03, 0.008)
    cylZ(x, y, r * 0.26, z + 0.03, 0.02)
    cylZ(x, y, r * 0.12, z + 0.05, 0.002, 'w2')
  }
  const cordless = (x: number, y: number, z: number, a: number) => {
    const [c, s] = [Math.cos(a), Math.sin(a)]
    prism(rot(x, y, 0.19, 0.065, a), z, 0.065)
    prism(rot(x + 0.12 * c, y + 0.12 * s, 0.07, 0.045, a), z + 0.01, 0.045, 'd')
    prism(rot(x + 0.17 * c, y + 0.17 * s, 0.06, 0.012, a), z + 0.026, 0.012, 'd')
    prism(rot(x - 0.04 * c - 0.1 * s, y - 0.04 * s + 0.1 * c, 0.05, 0.16, a), z, 0.05, 'd')
    prism(rot(x - 0.04 * c - 0.2 * s, y - 0.04 * s + 0.2 * c, 0.12, 0.07, a), z, 0.065)
  }
  const driver = (x: number, y: number, z: number, a: number) => {
    prism(rot(x, y, 0.1, 0.028, a), z, 0.028)
    prism(rot(x + 0.11 * Math.cos(a), y + 0.11 * Math.sin(a), 0.13, 0.009, a), z + 0.008, 0.009, 'd')
  }
  const floor = pts([P(0, 0), P(RW, 0), P(RW, RD), P(0, RD)])

  // ================= Back wall: whiteboards, maroon stripe =================
  box(-0.15, -0.15, RW + 0.3, 0.15, 0, WH, 'wall')
  poly([P(0, 0, 1.12), P(RW, 0, 1.12), P(RW, 0, 1.22), P(0, 0, 1.22)], 's', 'w2') // maroon stripe
  for (const [a, b] of [
    [3.55, 5.1],
    [6.1, 7.9],
  ]) {
    poly([P(a - 0.04, 0, 1.0), P(b + 0.04, 0, 1.0), P(b + 0.04, 0, 2.3), P(a - 0.04, 0, 2.3)], 's', 'n') // frame
    poly([P(a, 0, 1.04), P(b, 0, 1.04), P(b, 0, 2.26), P(a, 0, 2.26)], 't', 'win') // board
    box(a, 0, b - a, 0.06, 1.0, 0.03) // ledge
    for (let i = 0; i < 4; i++) box(a + 0.15 + i * 0.13, 0.02, 0.09, 0.02, 1.03, 0.018, i % 2 ? 'd' : 'n') // markers
    box(b - 0.3, 0.015, 0.14, 0.035, 1.03, 0.035, 'd') // eraser
    for (const [cx, cz] of [
      [a, 1.0],
      [b, 1.0],
      [a, 2.26],
      [b, 2.26],
    ])
      box(cx - 0.035, 0, 0.07, 0.012, cz - 0.03, 0.07, 'd') // frame corners
    for (let i = 0; i < 4; i++) strip(a + 0.12, a + 0.55 - (i % 3) * 0.1, 0.005, 2.05 - i * 0.09, 0.014, 'w2') // writing
    poly([P(b - 0.5, 0, 1.6), P(b - 0.16, 0, 1.6), P(b - 0.16, 0, 2.0), P(b - 0.5, 0, 2.0)], 's', 'n') // a drawing taped up
    strip(b - 0.45, b - 0.21, 0.005, 1.7, 0.012, 'w2')
    strip(b - 0.4, b - 0.26, 0.005, 1.8, 0.1, 'w2')
  }
  box(RW, -0.15, 0.15, RD + 0.3, 0, WH, 'wall') // right wall, full height
  poly([P(RW, 0, 1.12), P(RW, RD, 1.12), P(RW, RD, 1.22), P(RW, 0, 1.22)], 'w', 'w2')
  box(RW - 0.02, 1.0, 0.02, 3.2, 1.95, 0.42, 'w2') // Beta banner over the stock rack
  poly([P(5.42, 0, 1.4), P(5.78, 0, 1.4), P(5.78, 0, 1.95), P(5.42, 0, 1.95)], 's', 'n') // poster between the boards
  poly([P(5.47, 0, 1.6), P(5.73, 0, 1.6), P(5.73, 0, 1.9), P(5.47, 0, 1.9)], 's', 'w2')
  strip(5.47, 5.68, 0.005, 1.5, 0.018, 'd')
  box(1.25, 0, 0.62, 0.012, 1.42, 0.62) // pegboard with tools, over the lathe's corner
  for (let i = 0; i < 6; i++) {
    box(1.31 + i * 0.09, 0.012, 0.022, 0.02, 1.62, 0.2 + (i % 3) * 0.06, 'd')
    box(1.302 + i * 0.09, 0.012, 0.038, 0.025, 1.52, 0.11)
  }
  for (const ox of [2.95, 5.3, 8.15]) {
    box(ox, 0, 0.14, 0.02, 1.3, 0.09) // sockets
    dots(ox + 0.04, ox + 0.1, 2, 0.02, 1.345, 0.012, 'd')
  }

  // ================= Back left: fire extinguisher, tool cabinet, air reel =================
  cylZ(0.95, 0.12, 0.07, 0.08, 0.5) // fire extinguisher on its bracket
  cylZ(0.95, 0.12, 0.03, 0.58, 0.06)
  box(0.9, 0.0, 0.1, 0.05, 0.3, 0.1)
  strip(0.9, 1.0, 0.195, 0.3, 0.09, 'd') // its label, handle and hose
  box(0.91, 0.11, 0.1, 0.03, 0.64, 0.025, 'd')
  tube(
    [
      [1.0, 0.14, 0.64],
      [1.06, 0.18, 0.5],
      [1.03, 0.18, 0.3],
    ],
    0.012,
    'd',
  )

  shadow(2.12, 0.06, 0.5, 0.42)
  cbox(2.12, 0.06, 0.5, 0.42, 0, 1.25, 0.02) // grey tool cabinet with drawers
  for (let i = 0; i < 7; i++) {
    strip(2.16, 2.58, 0.48, 0.12 + i * 0.15, 0.012, 'w2')
    box(2.3, 0.48, 0.14, 0.012, 0.18 + i * 0.15, 0.02)
    strip(2.19, 2.27, 0.482, 0.175 + i * 0.15, 0.035, 'd') // drawer label
  }
  box(2.18, 0.1, 0.38, 0.26, 1.25, 0.32) // punch card holder on top
  dots(2.22, 2.52, 4, 0.36, 1.45, 0.012, 'w2')
  cylY(2.4, 1.95, 0.2, 0.0, 0.14) // air reel on the wall
  cylY(2.4, 1.95, 0.17, 0.14, 0.16, 'w2')
  cylY(2.4, 1.95, 0.06, 0.16, 0.2)
  hose(
    [
      [2.6, 0.12, 1.95],
      [2.7, 0.2, 1.7],
      [2.72, 0.28, 1.45],
    ],
    0.014,
  )

  // ================= Milling machine =================
  begin('mill', [3.2, 1.13, 2.02])
  const M = 'm' as const
  const M2 = 'm2' as const
  shadow(2.78, 0.22, 0.84, 1.0)
  cbox(2.82, 0.22, 0.76, 0.95, 0, 0.14, 0.04, M) // base
  box(2.88, 0.3, 0.64, 0.8, 0.14, 0.012, M2) // chip pan
  cbox(2.95, 0.24, 0.5, 0.55, 0.14, 1.38, 0.05, M) // column
  for (const zr of [0.5, 0.9]) strip(2.98, 3.42, 0.79, zr, 0.012, M2)
  cylZ(3.2, 0.5, 0.26, 1.52, 0.06, M) // turret
  dots(3.0, 3.4, 5, 0.76, 1.55, 0.01, M2)
  prismX(
    3.03,
    3.37,
    [
      [0.24, 1.58],
      [1.2, 1.58],
      [1.2, 1.7],
      [0.6, 1.78],
      [0.24, 1.78],
    ],
    M,
  ) // ram
  cbox(2.97, 0.79, 0.46, 0.38, 0.14, 0.82, 0.03, M) // knee
  strip(3.0, 3.4, 1.17, 0.5, 0.012, M2)
  for (const x of [2.99, 3.38]) strip(x, x + 0.03, 1.172, 0.18, 0.74, M2) // knee ways
  dots(3.02, 3.38, 2, 1.172, 0.9, 0.012, 'd')
  box(2.83, 0.24, 0.12, 0.24, 0.85, 0.42, M) // switch box, its buttons and conduit
  dots(2.86, 2.92, 2, 0.482, 1.17, 0.014, 'd')
  dots(2.86, 2.92, 2, 0.482, 1.08, 0.014, 'd')
  strip(2.85, 2.93, 0.484, 0.92, 0.08, 'd')
  cylY(3.2, 0.42, 0.05, 1.17, 1.25, M) // knee crank
  box(3.18, 1.24, 0.04, 0.04, 0.38, 0.08, M)
  box(2.95, 0.82, 0.5, 0.42, 0.96, 0.12, M) // saddle
  cylY(3.2, 1.0, 0.07, 1.24, 1.29, M)
  cylY(3.2 + 0.05 * Math.cos(aM.wheel), 1.0 + 0.05 * Math.sin(aM.wheel), 0.013, 1.29, 1.34, M)
  // The table carries the vise under the cutter
  const bM = an.mill?.load ? an.mill.bar : null
  const lM = bM ? Math.min(1.4, Math.max(0.1, bM.made)) : 0
  const sM = Math.min(0.12, lM * 0.36)
  const T = bM ? -aM.x * sM : 0
  box(2.4 + T, 0.96, 1.6, 0.26, 1.08, 0.07, M) // table
  for (const ty of [1.0, 1.07, 1.14]) tstrip(2.44 + T, 3.96 + T, ty, ty + 0.015, 1.151, M2)
  cylX(1.09, 1.11, 0.08, 2.32 + T, 2.4 + T, M) // table wheels
  cylX(1.09, 1.11, 0.08, 4.0 + T, 4.08 + T, M)
  box(2.28 + T, 1.07, 0.06, 0.04, 1.11, 0.03, M) // handles
  box(4.08 + T, 1.07, 0.06, 0.04, 1.11, 0.03, M)
  strip(2.42 + T, 3.98 + T, 1.221, 1.1, 0.012, M2) // the table's front slot, stops, dial and knobs
  for (const x of [2.7, 3.2, 3.7]) box(x + T, 1.222, 0.05, 0.02, 1.09, 0.035, 'd')
  for (const x of [2.31, 4.09]) {
    cylX(1.09, 1.11, 0.045, x + T, x + 0.015 + T, 'd')
    cylZ((x < 3 ? 2.285 : 4.135) + T, 1.09, 0.02, 1.13, 0.07, 'd')
  }
  for (const x of [2.72, 3.62]) {
    box(x + T, 1.0, 0.09, 0.05, 1.151, 0.03, 'd') // step clamps
    cylZ(x + T + 0.045, 1.077, 0.012, 1.151, 0.075, 'd')
  }
  if (bM) {
    // The vise opens to the stock's width; the holes drilled so far move along with it.
    const { ring, hole } = bM
    const us = ring.map((q) => q[0])
    const zs = ring.map((q) => q[1])
    const [d, h] = [Math.max(...us) - Math.min(...us), Math.max(...zs) - Math.min(...zs)]
    const c = 1.15
    box(3.05 + T, c - d / 2 - 0.04, 0.3, d + 0.08, 1.15, 0.03, M)
    box(3.05 + T, c - d / 2 - 0.04, 0.3, 0.04, 1.18, Math.max(0.02, h * 0.7), M)
    bar([3.2 + T - lM / 2, c, 1.18 - Math.min(...zs)], 0, lM, ring, 'stock', hole)
    for (let i = 0; i < aM.holes; i++) {
      const hx = 3.2 + T + ((i - 2) / 2) * sM
      poly(
        Array.from({ length: 10 }, (_, q) => P(hx + 0.014 * Math.cos(q * 0.628), c + 0.014 * Math.sin(q * 0.628), 1.18 + h)),
        't',
        'hole',
      )
    }
    box(3.05 + T, c + d / 2, 0.3, 0.04, 1.18, Math.max(0.02, h * 0.7), M)
    cylY(3.2 + T, 1.19, 0.015, c + d / 2 + 0.04, 1.33, M)
    box(3.15 + T, 1.33, 0.1, 0.018, 1.182, 0.018, 'd')
  } else {
    box(3.05, 0.99, 0.3, 0.2, 1.15, 0.06, M) // vise
    box(3.05, 0.99, 0.3, 0.05, 1.21, 0.07, M)
    box(3.05, 1.12, 0.3, 0.05, 1.21, 0.07, M)
    cylY(3.2, 1.24, 0.015, 1.19, 1.32, M)
    strip(3.06, 3.34, 1.04, 1.285, 0.006, 'd') // jaw edges
    box(3.15, 1.31, 0.1, 0.018, 1.232, 0.018, 'd') // vise handle
  }
  box(3.07, 0.92, 0.26, 0.12, 1.36, 0.36, M) // head knuckle
  cbox(3.06, 0.99, 0.28, 0.28, 1.42, 0.3, 0.03, M) // head
  const zM = bM ? 1.2 + Math.max(...bM.ring.map((q) => q[1])) - Math.min(...bM.ring.map((q) => q[1])) : 1.16
  cylZ(3.2, 1.15, 0.045, zM + 0.06 - 0.05 * aM.down, 1.42 - zM - 0.06, M) // quill
  cylZ(3.2, 1.15, 0.015, zM - 0.05 * aM.down, 0.06, M) // cutter
  cylX(1.13, 1.55, 0.035, 3.34, 3.42, M)
  {
    const [tx, ty, tz] = leverTip(aM.down)
    const a0 = Math.atan2(tz - 1.55, ty - 1.13)
    for (const da of [2.09, 4.19, 0]) {
      const y = 1.13 + 0.17 * Math.cos(a0 + da),
        z = 1.55 + 0.17 * Math.sin(a0 + da)
      hose(
        [
          [3.41, 1.13, 1.55],
          [tx, y, z],
        ],
        0.011,
        M,
        0.012,
      )
      cylZ(tx, y, 0.022, z - 0.022, 0.044, M)
    }
  }
  cylY(3.1, 1.48, 0.04, 1.27, 1.3, M) // fine feed wheel
  cylZ(3.2, 1.13, 0.13, 1.72, 0.26, M) // motor and its cap
  cylZ(3.2, 1.13, 0.09, 1.98, 0.04, M)
  cylZ(3.2, 1.13, 0.035, 2.02, 0.05, 'd') // drawbar
  box(3.13, 1.255, 0.14, 0.02, 1.76, 0.09, 'd') // motor plate
  for (let i = 0; i < 5; i++) box(3.12 + i * 0.035, 1.271, 0.012, 0.004, 1.5, 0.12, M2) // speed chart
  dots(3.1, 3.3, 2, 1.272, 1.68, 0.012, 'd')
  tube(
    [
      [3.08, 1.1, 1.85],
      [2.95, 0.95, 1.9],
      [2.86, 0.6, 1.6],
      [2.87, 0.4, 1.27],
    ],
    0.014,
    'd',
  ) // motor cable
  tube(
    [
      [3.03, 1.1, 1.5],
      [2.98, 1.2, 1.4],
      [3.05, 1.24, 1.28],
      [3.13, 1.19, 1.24],
    ],
    0.01,
    'd',
  ) // coolant line
  for (const zr of [1.78, 1.86, 1.94]) band(3.2, 1.13, 0.135, zr, 0.01, M2)
  box(3.48, 0.5, 0.16, 0.03, 1.55, 0.02, M) // DRO arm and screen
  box(3.62, 0.48, 0.28, 0.05, 1.42, 0.22, M)
  box(3.65, 0.535, 0.22, 0.004, 1.47, 0.12, M2)
  for (let i = 0; i < 3; i++) strip(3.67, 3.8, 0.541, 1.485 + i * 0.035, 0.018, 'd') // X, Y, Z
  dots(3.83, 3.86, 2, 0.541, 1.45, 0.008, 'd')
  end()

  // Shop vacuum between the mill and the saw
  rshadow(4.15, 0.4, 0.2)
  cylZ(4.15, 0.4, 0.2, 0.04, 0.42)
  cylZ(4.15, 0.4, 0.21, 0.46, 0.08, 'w2')
  cylZ(4.15, 0.4, 0.15, 0.54, 0.07) // motor head, handle, latches
  cylZ(4.15, 0.4, 0.1, 0.61, 0.03, 'd')
  box(4.07, 0.385, 0.16, 0.03, 0.66, 0.025, 'd')
  for (const x of [4.04, 4.22]) box(x, 0.57, 0.04, 0.03, 0.4, 0.09, 'd')
  strip(4.09, 4.21, 0.6, 0.2, 0.09, 'd')
  for (const t of [0.4, 2.4, 4.4]) cylZ(4.15 + 0.17 * Math.cos(t), 0.4 + 0.17 * Math.sin(t), 0.025, 0, 0.04)
  hose(
    [
      [4.3, 0.42, 0.5],
      [4.45, 0.6, 0.3],
      [4.5, 0.75, 0.05],
    ],
    0.03,
  )

  // Green bin with its lid
  rshadow(4.85, 0.6, 0.3)
  cylZ(4.85, 0.6, 0.28, 0, 0.82)
  cylZ(4.85, 0.6, 0.3, 0.82, 0.06)
  for (const z of [0.2, 0.62]) band(4.85, 0.6, 0.283, z, 0.025)
  for (const x of [4.56, 5.1]) box(x, 0.58, 0.04, 0.1, 0.68, 0.05, 'd') // handles
  tstrip(4.72, 4.98, 0.57, 0.63, 0.881, 'w2') // slot in the lid

  // ================= The Gerong: mitre saw on its cabinet, clear guard box, flag =================
  begin('saw', [5.85, 0.45, 1.55])
  shadow(5.4, 0.1, 0.9, 0.62)
  cbox(5.42, 0.12, 0.86, 0.58, 0, 0.8, 0.02, 'm') // dark wooden cabinet
  strip(5.46, 6.24, 0.7, 0.62, 0.012, 'm2')
  strip(5.84, 5.86, 0.7, 0.05, 0.55, 'm2')
  for (const x of [5.79, 5.88]) box(x, 0.7, 0.025, 0.02, 0.36, 0.1, 'd') // door pulls and hinges
  for (const x of [5.44, 6.23]) for (const z of [0.12, 0.5]) box(x, 0.7, 0.03, 0.012, z, 0.06, 'd')
  dots(5.6, 6.1, 2, 0.705, 0.71, 0.012, 'd')
  box(5.5, 0.18, 0.7, 0.48, 0.8, 0.06, 'm') // saw base and turntable
  cylZ(5.85, 0.45, 0.2, 0.86, 0.02, 'm')
  tstrip(5.84, 5.86, 0.27, 0.65, 0.881, 'm2')
  for (let i = 0; i < 9; i++) {
    const t = 0.35 + (i * (Math.PI - 0.7)) / 8
    prism(rot(5.85 + 0.175 * Math.cos(t), 0.45 + 0.175 * Math.sin(t), 0.03, 0.006, t), 0.88, 0.002, 'd') // angle scale
  }
  box(5.825, 0.64, 0.05, 0.08, 0.862, 0.03, 'd') // lock knob
  box(5.52, 0.3, 0.66, 0.04, 0.86, 0.08, 'm') // fence
  box(5.8, 0.18, 0.1, 0.1, 0.86, 0.32, 'm') // pivot and arm
  const Q = 0.12 * aS.down
  if (an.saw?.load && an.saw.bar) {
    // The bar against the fence. Its end drops off when it's cut, and turns so you see into it.
    const { ring, hole, len, made } = an.saw.bar
    const [lo, back] = [Math.min(...ring.map((q) => q[1])), Math.min(...ring.map((q) => q[0]))]
    const right = Math.min(0.4, Math.max(0.05, made))
    const left = Math.min(1.1, Math.max(0.36, len - made))
    const [y, z, f] = [0.345 - back, 0.882 - lo, aS.fall]
    const slide = -aS.feed * Math.min(right, 0.3)
    if (f > 0) {
      bar([5.835 - left, y, z], 0, left, ring, 'stock', hole)
      bar([5.865 + 0.05 * f, y + 0.02 * f, z], 0.75 * f, right, ring, 'stock', hole)
    } else bar([5.85 - left + slide, y, z], 0, left + right, ring, 'stock', hole)
  }
  cylX(0.42, 1.22 - Q, 0.19, 5.81, 5.89, 'm') // the head drops through the tube
  box(5.78, 0.2, 0.14, 0.3, 1.26 - Q, 0.07, 'm')
  cylX(0.34, 1.28 - Q, 0.08, 5.89, 6.06, 'm')
  box(5.78, 0.5, 0.14, 0.05, 1.3 - Q, 0.12, 'm')
  cylX(0.42, 1.22 - Q, 0.03, 5.89, 5.91, 'd') // blade nut, trigger, motor vents, dust bag
  box(5.82, 0.55, 0.06, 0.03, 1.32 - Q, 0.06, 'd')
  for (let i = 0; i < 4; i++) cylX(0.34, 1.28 - Q, 0.083, 5.92 + i * 0.03, 5.932 + i * 0.03, 'd')
  tube(
    [
      [5.84, 0.24, 1.32 - Q],
      [5.8, 0.16, 1.36 - Q],
      [5.7, 0.13, 1.3 - Q],
    ],
    0.05,
    'd',
    1,
  )
  box(6.24, 0.12, 0.015, 0.015, 0.8, 1.1) // flag pole and flag
  box(6.25, 0.12, 0.012, 0.18, 1.5, 0.38, 'w2')
  end()

  // ================= Bench with the disc sander and the grinder =================
  shadow(6.7, 0.05, 1.72, 0.66)
  for (const [px, py] of [
    [6.72, 0.08],
    [8.34, 0.08],
    [6.72, 0.62],
    [8.34, 0.62],
  ])
    box(px, py, 0.05, 0.05, 0, 0.82) // red legs
  box(6.72, 0.08, 1.67, 0.59, 0.22, 0.03) // lower shelf
  for (const [bx, bw] of [
    [6.8, 0.36],
    [7.22, 0.28],
    [7.56, 0.36],
    [7.98, 0.3],
  ])
    box(bx, 0.16, bw, 0.4, 0.25, 0.22, 'w2') // boxes on it
  box(7.0, 0.5, 0.2, 0.14, 0.25, 0.08) // yellow trays
  box(7.3, 0.5, 0.2, 0.14, 0.25, 0.08)
  box(6.7, 0.05, 1.72, 0.66, 0.82, 0.05) // steel top
  // grinder
  box(7.62, 0.2, 0.32, 0.22, 0.87, 0.05)
  box(7.71, 0.24, 0.14, 0.14, 0.92, 0.07)
  cylX(0.31, 1.08, 0.1, 7.6, 7.96)
  cylX(0.31, 1.08, 0.15, 7.47, 7.6)
  cylX(0.31, 1.08, 0.15, 7.96, 8.09)
  box(7.48, 0.44, 0.11, 0.07, 0.98, 0.02)
  box(7.97, 0.44, 0.11, 0.07, 0.98, 0.02)
  box(7.48, 0.4, 0.11, 0.015, 1.2, 0.09, 'w2')
  box(7.97, 0.4, 0.11, 0.015, 1.2, 0.09, 'w2')
  for (const x of [7.465, 8.09]) {
    cylX(0.31, 1.08, 0.06, x, x + 0.01, 'd') // wheel flanges and nuts
    cylX(0.31, 1.08, 0.018, x + 0.01, x + 0.03, 'd')
  }
  box(7.72, 0.42, 0.12, 0.012, 0.9, 0.05, 'd') // switch
  strip(7.7, 7.86, 0.412, 1.05, 0.05, 'd')
  tube(
    [
      [7.7, 0.24, 0.92],
      [7.5, 0.14, 0.9],
      [7.4, 0.08, 1.0],
      [7.42, 0.02, 1.3],
    ],
    0.01,
    'd',
  )
  // disc sander
  box(6.88, 0.12, 0.44, 0.3, 0.87, 0.08)
  cylX(0.27, 1.08, 0.1, 7.12, 7.38)
  cylY(7.05, 1.1, 0.22, 0.41, 0.45)
  cylY(7.05, 1.1, 0.2, 0.45, 0.455, 'w2')
  box(6.97, 0.45, 0.2, 0.04, 0.9, 0.08)
  box(6.85, 0.46, 0.42, 0.18, 0.98, 0.03)
  tstrip(6.9, 7.22, 0.54, 0.555, 1.011, 'd') // mitre slot, a gauge, the motor's bands
  prism(rot(7.13, 0.57, 0.12, 0.05, 0.4), 1.01, 0.015, 'd')
  for (const x of [7.17, 7.31]) cylX(0.27, 1.08, 0.104, x, x + 0.015, 'd')
  for (let i = 0; i < 3; i++) box(7.2 + i * 0.05, 0.56, 0.035, 0.09, 0.87, 0.03 + i * 0.012, 'd') // sanding blocks
  // blue crates stacked on the right of it
  crate(8.45, 0.1, 0.48, 0.62, 0, 0.3)
  crate(8.47, 0.12, 0.46, 0.58, 0.3, 0.26)

  // ================= Lathe, along the left wall, chuck toward the entry =================
  begin('lathe', [0.42, 1.79, 1.5])
  const L = 'm' as const
  shadow(0.06, 0.28, 0.74, 1.8)
  cbox(0.08, 0.3, 0.66, 1.75, 0, 0.8, 0.03, L) // cabinet
  for (const sy of [0.85, 1.4]) strip(0.12, 0.7, 2.05, 0.15 + (sy - 0.85), 0.012, M2) // doors
  dots(0.3, 0.5, 2, 2.05, 0.6, 0.012, M2)
  box(0.38, 2.05, 0.02, 0.015, 0.3, 0.22, 'd') // door pull and plate
  strip(0.16, 0.3, 2.052, 0.62, 0.07, 'd')
  box(0.04, 0.26, 0.74, 1.83, 0.8, 0.04, L) // chip tray
  box(0.06, 0.28, 0.7, 1.79, 0.84, 0.005, M2)
  box(0.24, 0.35, 0.28, 1.18, 0.84, 0.12, L) // bed
  tstrip(0.27, 0.31, 0.35, 1.53, 0.961, M2) // ways
  tstrip(0.45, 0.49, 0.35, 1.53, 0.961, M2)
  cylY(0.58, 0.9, 0.014, 0.35, 1.53, 'd') // lead screw and feed rod
  cylY(0.58, 0.85, 0.011, 0.35, 1.53, 'd')
  for (let i = 0; i < 9; i++) prism(rot(0.6 + ((i * 7) % 5) * 0.025, 0.42 + i * 0.12, 0.035, 0.008, i), 0.846, 0.006, 'd') // chips in the tray
  cylY(0.37, 1.14, 0.08, 0.36, 0.39, L) // tailstock wheel and handle
  box(0.36, 0.36, 0.02, 0.02, 1.2, 0.06, L)
  cylX(0.7, 0.9, 0.018, 0.53, 0.6, L)
  box(0.22, 0.37, 0.3, 0.28, 0.96, 0.1, L) // tailstock
  cbox(0.26, 0.39, 0.22, 0.24, 1.06, 0.14, 0.02, L)
  cylY(0.37, 1.14, 0.035, 0.63, 0.8, L) // quill
  const G = aL.go
  box(0.12, 0.87 + G, 0.6, 0.3, 0.96, 0.08, L) // saddle
  box(0.22, 0.93 + G, 0.36, 0.18, 1.04, 0.06, L) // cross slide
  if (an.lathe?.load && an.lathe.bar) {
    // The bar in the chuck, thinner behind the tool with every pass
    const { ring, hole, made } = an.lathe.bar
    const spun = (k: number) => {
      const [c, s] = [Math.cos(aL.spin) * k, Math.sin(aL.spin) * k]
      return (q: number[]): [number, number] => [q[0] * c - q[1] * s, q[0] * s + q[1] * c]
    }
    const end = 1.41 - Math.min(0.5, 0.2 + made)
    const from = Math.max(end, 1.14)
    const tip = Math.min(1.36, Math.max(from, 1.15 + 0.15 * aL.cut))
    const size = (n: number) => 1 - 0.1 * n
    const run = (y0: number, y1: number, k: number) => y1 - y0 > 0.002 && bar([0.38, y0, 1.08], Math.PI / 2, y1 - y0, ring.map(spun(k)), 'stock', hole && hole.map(spun(1)))
    run(end, from, 1)
    run(from, tip, size(aL.pass + 1))
    run(tip, 1.3, size(aL.pass))
    run(Math.max(tip, 1.3), 1.41, 1)
  } else cylY(0.38, 1.08, 0.03, 1.25, 1.41, L)
  box(0.45, 0.97 + G, 0.13, 0.14, 1.1, 0.1, L) // tool post, on your side of the bar
  box(0.4, 1.11 + G, 0.1, 0.03, 1.12, 0.02, L) // tool
  cylZ(0.515, 1.04 + G, 0.022, 1.2, 0.03, 'd') // tool post lock and its lever
  box(0.515, 1.032 + G, 0.1, 0.014, 1.225, 0.014, 'd')
  dots(0.475, 0.555, 3, 1.112 + G, 1.17, 0.008, 'd')
  cylX(1.02 + G, 1.07, 0.03, 0.58, 0.62, 'd') // cross slide dial
  cbox(0.62, 0.84 + G, 0.14, 0.36, 0.7, 0.34, 0.02, L) // apron
  cylX(1.02 + G, 0.88, 0.08, 0.76, 0.8, L) // apron wheel
  cylX(0.93 + G, 1.0, 0.03, 0.76, 0.86, L) // feed levers
  cylX(1.1 + G, 1.0, 0.03, 0.76, 0.86, L)
  for (const y of [0.93, 1.1]) cylX(y + G, 1.0, 0.02, 0.86, 0.89, 'd')
  cylX(1.02 + G, 0.88, 0.03, 0.8, 0.815, 'd')
  {
    const k = wheelKnob(aL)
    cylX(k[1], k[2], 0.014, 0.8, 0.87, L)
  }
  cylY(0.38, 1.08, 0.15, 1.41, 1.53, L) // chuck
  for (const a0 of [0, 2.1, 4.2]) {
    const a = a0 + aL.spin
    box(0.38 + 0.125 * Math.cos(a) - 0.025, 1.38, 0.05, 0.03, 1.08 + 0.125 * Math.sin(a) - 0.025, 0.05, M2)
  }
  cbox(0.1, 1.53, 0.6, 0.5, 0.84, 0.46, 0.03, L) // headstock
  cbox(0.14, 1.59, 0.52, 0.4, 1.3, 0.12, 0.03, L) // belt cover
  for (const kx of [0.2, 0.3, 0.56]) cylY(kx, 1.0, 0.025, 2.03, 2.06, L) // speed knobs
  for (const kx of [0.2, 0.3, 0.56]) box(kx - 0.006, 2.06, 0.012, 0.02, 1.0, 0.06, 'd')
  strip(0.38, 0.5, 2.032, 1.08, 0.12, 'd') // threading chart
  for (let i = 0; i < 4; i++) box(0.16, 1.64 + i * 0.08, 0.48, 0.03, 1.42, 0.006, M2) // vents on the cover
  tube(
    [
      [0.16, 1.55, 1.42],
      [0.14, 1.4, 1.62],
      [0.2, 1.25, 1.66],
      [0.27, 1.17, 1.5],
    ],
    0.011,
    'd',
  ) // the lamp on its bent arm
  cylZ(0.28, 1.16, 0.045, 1.44, 0.06, 'd')
  box(0.7, 1.9, 0.03, 0.03, 1.3, 0.25, L) // DRO post and screen
  box(0.6, 1.9, 0.24, 0.05, 1.5, 0.2, L)
  box(0.62, 1.95, 0.2, 0.004, 1.53, 0.14, M2)
  for (let i = 0; i < 2; i++) strip(0.64, 0.76, 1.956, 1.56 + i * 0.05, 0.025, 'd')
  dots(0.79, 0.81, 2, 1.956, 1.6, 0.008, 'd')
  box(0.1, 2.06, 0.5, 0.012, 1.3, 0.4, M2) // chuck guard shield
  end()

  // ================= Middle: secondary glass table, the big work table =================
  box(0.05, 2.53, 2.32, 0.89, 0.2, 0.03) // lower shelf
  for (let i = 0; i < 4; i++) crate(0.12 + i * 0.57, 2.62, 0.48, 0.62, 0.23, 0.24) // crates under the table
  table(0.02, 2.5, 2.4, 0.95, 0.9) // secondary table
  poly([P(0.04, 2.52, 0.905), P(2.4, 2.52, 0.905), P(2.4, 3.43, 0.905), P(0.04, 3.43, 0.905)], 't', 'win') // its glass top
  cbox(0.25, 2.65, 0.55, 0.45, 0.9, 0.36, 0.02) // grey electrical box
  strip(0.3, 0.75, 3.1, 1.1, 0.012, 'w2')
  box(0.68, 3.09, 0.04, 0.02, 1.05, 0.06)
  box(1.0, 2.65, 0.4, 0.3, 0.9, 0.12, 'w2') // a box of balls
  for (let i = 0; i < 3; i++) cylZ(1.08 + i * 0.12, 2.77, 0.05, 1.02, 0.04)
  box(1.5, 2.6, 0.4, 0.5, 0.9, 0.06) // tools
  box(1.6, 2.75, 0.18, 0.06, 0.96, 0.03, 'w2')
  dots(0.32, 0.5, 4, 3.102, 1.2, 0.014, 'd') // the box: lights, vents, cable
  for (let i = 0; i < 4; i++) strip(0.55, 0.74, 3.102, 0.95 + i * 0.03, 0.012, 'd')
  tube(
    [
      [0.8, 2.85, 1.0],
      [0.92, 3.0, 0.93],
      [1.2, 3.12, 0.915],
      [1.45, 3.02, 0.915],
    ],
    0.011,
    'd',
  )
  for (let i = 0; i < 4; i++) driver(1.55 + i * 0.075, 3.24, 0.91, Math.PI / 2 - 0.1 + i * 0.05)
  cordless(2.08, 2.72, 0.91, 0.35)
  pulley(2.16, 3.18, 0.91, 0.11)
  spanner(1.25, 3.28, 0.91, 0.25)

  // The big work table: dark steel top, three vises, black crates on the shelf under it
  shadow(6.1, 1.45, 1.15, 2.95)
  legs(6.12, 1.47, 1.1, 2.9, 0.84, 0.08)
  box(6.16, 1.52, 1.02, 2.8, 0.22, 0.03) // shelf
  for (let i = 0; i < 5; i++) crate(6.2 + (i % 2) * 0.0, 1.58 + i * 0.55, 0.92, 0.5, 0.25, 0.32)
  box(6.1, 1.45, 1.15, 2.95, 0.84, 0.07) // steel top
  box(6.1, 1.45, 1.15, 2.95, 0.91, 0.006, 'w2')
  for (const ty of [2.43, 3.42]) tstrip(6.1, 7.25, ty, ty + 0.012, 0.917, 'd') // seams between the plates
  for (const [bx, by] of [
    [6.16, 1.51],
    [7.19, 1.51],
    [6.16, 4.34],
    [7.19, 4.34],
  ])
    cylZ(bx, by, 0.016, 0.916, 0.006, 'd')
  for (let i = 0; i < 7; i++) prism(rot(6.35 + ((i * 37) % 70) / 100, 1.7 + i * 0.37, 0.12 + (i % 3) * 0.07, 0.006, 0.3 + i * 0.9), 0.9165, 0.001, 'd') // scratches
  pulley(6.55, 1.86, 0.917, 0.13)
  spanner(6.85, 2.2, 0.917, 0.9, 0.3)
  spanner(6.6, 2.3, 0.917, 0.6)
  cordless(6.62, 2.85, 0.917, 0.6)
  for (let i = 0; i < 6; i++) cylZ(6.9 + (i % 3) * 0.05, 3.08 + Math.floor(i / 3) * 0.06, 0.013, 0.917, 0.018, 'd') // bolts
  box(6.42, 4.06, 0.55, 0.05, 0.917, 0.05) // a tube with holes, and a try square
  for (let i = 0; i < 7; i++) cylZ(6.47 + i * 0.075, 4.085, 0.011, 0.967, 0.001, 'd')
  box(6.95, 3.68, 0.03, 0.22, 0.917, 0.02, 'd')
  box(6.95, 3.68, 0.17, 0.018, 0.917, 0.012, 'd')
  vise(7.18, 2.05, Math.PI / 2) // two red vises on the right edge
  vise(7.18, 2.75, Math.PI / 2)
  vise(6.18, 3.35, -Math.PI / 2, 'w2') // the blue one on the left edge
  box(6.5, 3.8, 0.3, 0.12, 0.91, 0.02) // pliers and a bracket left on it
  pulley(6.65, 3.55, 0.917, 0.11)

  // ================= Right wall: cantilever stock rack (opens Stock) =================
  begin('stock', [8.6, 2.3, 2.0])
  shadow(8.35, 1.95, 0.6, 2.25)
  const uprights = [2.05, 2.65, 3.25, 3.85]
  for (const uy of uprights) {
    box(8.88, uy, 0.08, 0.08, 0, 1.9) // upright
    box(8.75, uy - 0.04, 0.2, 0.16, 0, 0.04) // foot
  }
  const levels = [0.32, 0.66, 1.0, 1.34, 1.68]
  levels.forEach((z, li) => {
    for (const uy of uprights)
      prismX(8.42, 8.88, [
        [uy, z],
        [uy + 0.08, z],
        [uy + 0.08, z + 0.05],
        [uy, z + 0.07],
      ]) // arms, sloping up
    // bars lying on the arms: tubes, profiles and flat bar of different lengths
    for (let i = 0; i < 6; i++) {
      const x = 8.45 + i * 0.07
      const y0 = 1.95 + ((i * 7 + li * 3) % 5) * 0.04
      const len = 1.9 + ((i * 5 + li * 2) % 6) * 0.06
      if ((i + li) % 3 === 0) cylY(x + 0.025, z + 0.08, 0.025, y0, y0 + len)
      else box(x, y0, 0.05, len, z + 0.05, (i + li) % 3 === 1 ? 0.05 : 0.02)
      if ((i + li) % 3 === 1) strip(x + 0.01, x + 0.04, y0 + len + 0.002, z + 0.06, 0.03, 'd') // open end
      if ((i + li) % 3 === 0) cylY(x + 0.025, z + 0.08, 0.017, y0 + len, y0 + len + 0.002, 'd')
    }
  })
  end()

  // ================= Front wall (hallway window): drill presses, drawers, Beta cart, organizer bench =================
  // Drill press table with two drill presses and the mini mill; drill chargers on the sill
  table(4.55, 4.75, 1.8, 0.62, 0.9)
  box(4.6, 4.8, 1.7, 0.52, 0.2, 0.03) // shelf with crates
  crate(4.65, 4.84, 0.5, 0.44, 0.23, 0.26)
  crate(5.25, 4.84, 0.5, 0.44, 0.23, 0.26)
  box(5.85, 4.86, 0.4, 0.3, 0.23, 0.16) // yellow tub
  const drillPress = (x: number, t: 'n' | 'w2', big: boolean) => {
    const h = big ? 0.75 : 0.62
    box(x - 0.13, 4.9, 0.26, 0.34, 0.9, 0.04, t) // base
    cylZ(x, 5.2, 0.035, 0.94, h, t) // column
    box(x - 0.11, 4.92, 0.22, 0.2, 1.06, 0.03, t) // table
    box(x - 0.07, 4.95, 0.14, 0.12, 1.09, 0.05) // vise on it
    cbox(x - 0.1, 4.98, 0.2, 0.3, 0.94 + h - 0.22, 0.22, 0.02, t) // head
    cylZ(x, 5.13, 0.07, 0.94 + h, 0.12, t) // motor
    cylZ(x, 5.0, 0.02, 0.94 + h - 0.32, 0.1) // chuck
    cylZ(x, 5.13, 0.05, 1.06 + h, 0.02, 'd')
    cbox(x - 0.085, 4.99, 0.17, 0.2, 0.94 + h, 0.035, 0.02, 'd') // belt cover
    cylZ(x, 5.0, 0.007, 0.94 + h - 0.4, 0.08, 'd') // bit
    strip(x - 0.06, x + 0.06, 5.282, 0.94 + h - 0.16, 0.07, 'd')
    for (const a of [0.5, 2.6, 4.7]) {
      const [y, z] = [5.05 + 0.1 * Math.cos(a), 0.94 + h - 0.11 + 0.1 * Math.sin(a)]
      tube(
        [
          [x + 0.12, 5.05, 0.94 + h - 0.11],
          [x + 0.13, y, z],
        ],
        0.007,
        'd',
      ) // feed handle's three arms
      cylZ(x + 0.13, y, 0.014, z - 0.012, 0.024)
    }
    for (const bx of [-0.1, 0.1]) cylZ(x + bx, 5.2, 0.012, 0.94, 0.012, 'd') // base bolts
  }
  drillPress(4.8, 'n', true) // red drill press
  drillPress(5.35, 'w2', false) // black drill press
  box(5.68, 4.9, 0.4, 0.34, 0.9, 0.05) // mini mill: base, column, head, table
  box(5.75, 4.95, 0.3, 0.12, 0.95, 0.04)
  cbox(5.82, 5.15, 0.14, 0.12, 0.95, 0.55, 0.01)
  cbox(5.8, 4.98, 0.18, 0.2, 1.32, 0.18, 0.02)
  cylZ(5.89, 5.04, 0.05, 1.5, 0.08)
  cylZ(5.89, 5.04, 0.018, 1.24, 0.08, 'd') // mini mill: chuck, handwheels, scale
  cylX(5.01, 0.97, 0.035, 6.05, 6.07, 'd')
  cylX(5.01, 0.97, 0.035, 5.72, 5.74, 'd')
  strip(5.83, 5.95, 5.182, 1.38, 0.05, 'd')
  spanner(6.2, 5.1, 0.9, 1.2, 0.2)
  for (let i = 0; i < 5; i++) box(4.62 + i * 0.32, 5.32, 0.18, 0.08, 1.05, 0.08, 'w2') // chargers on the sill
  box(4.55, 5.32, 1.8, 0.08, 1.0, 0.05) // the sill

  // Wooden three-drawer unit, just past the end of the long table
  shadow(6.38, 4.86, 0.38, 0.5)
  box(6.4, 4.84, 0.4, 0.54, 0, 0.1) // crate under it
  cbox(6.4, 4.86, 0.38, 0.5, 0.1, 0.6, 0.01)
  for (let i = 0; i < 3; i++) {
    strip(6.43, 6.75, 5.36, 0.16 + i * 0.19, 0.012, 'w2')
    box(6.54, 5.36, 0.1, 0.012, 0.26 + i * 0.19, 0.02)
  }

  // The long wooden table along the window, from the stock corner over the Beta cart
  const TX = 6.86
  const TW = RW - TX - 0.04
  shadow(TX, 4.72, TW, 0.66)
  legs(TX, 4.72, TW, 0.66, 0.86, 0.05)
  box(TX + TW / 2 - 0.03, 4.72, 0.05, 0.05, 0, 0.86) // middle leg

  // Beta tool cart under it: wheels, drawers with pulls, side handle
  for (const [wx, wy] of [
    [6.98, 4.82],
    [7.66, 4.82],
    [6.98, 5.28],
    [7.66, 5.28],
  ])
    cylZ(wx, wy, 0.04, 0, 0.06)
  cbox(6.92, 4.78, 0.8, 0.56, 0.06, 0.76, 0.02)
  for (let i = 0; i < 7; i++) {
    strip(6.96, 7.68, 5.34, 0.12 + i * 0.095, 0.012, 'w2')
    box(7.16, 5.34, 0.36, 0.014, 0.15 + i * 0.095, 0.022, 'w2')
  }
  box(7.72, 4.9, 0.03, 0.3, 0.45, 0.25) // side handle
  box(6.92, 4.78, 0.8, 0.56, 0.82, 0.015, 'w2') // its top mat

  // Orange-framed shelves of tool cases under the table, in the stock corner
  const SX = 7.82
  for (const px of [SX, RW - 0.08]) box(px, 4.76, 0.04, 0.58, 0, 0.84)
  box(SX, 4.76, RW - 0.04 - SX, 0.02, 0, 0.84) // back panel
  ;[0.04, 0.3, 0.56].forEach((sz, r) => {
    box(SX + 0.04, 4.78, RW - 0.12 - SX, 0.56, sz, 0.02) // shelf
    for (let i = 0; i < 2; i++) {
      const cx = SX + 0.08 + i * 0.5
      cbox(cx, 4.84 + (r % 2) * 0.03, 0.44, 0.42, sz + 0.02, 0.12, 0.015, 'w2') // tool case
      box(cx + 0.18, 5.26 + (r % 2) * 0.03, 0.08, 0.012, sz + 0.08, 0.02) // its latch
    }
  })

  // The top, and what's on it
  box(TX, 4.72, TW, 0.66, 0.86, 0.05) // wooden top
  strip(TX, TX + TW, 5.38, 0.86, 0.012, 'w2')
  for (let i = 0; i < 3; i++) {
    const cx = 7.0 + i * 0.6
    cbox(cx, 5.0, 0.52, 0.34, 0.91, 0.1, 0.02, 'w2') // organizer case, lid open
    for (let c = 0; c < 4; c++) tstrip(cx + 0.04 + c * 0.12, cx + 0.14 + c * 0.12, 5.04, 5.3, 1.011) // its compartments
    for (let c = 0; c < 8; c++) cylZ(cx + 0.09 + (c % 4) * 0.12, 5.1 + Math.floor(c / 4) * 0.12, 0.022, 1.011, 0.012, c % 3 ? 'd' : 'n')
    box(cx, 4.94, 0.52, 0.06, 0.91, 0.26) // the lid, standing up
    box(cx + 0.2, 5.34, 0.12, 0.012, 0.96, 0.03) // latch
  }
  // Two-tier rack of blue bins along the back, by the window
  for (const [bz, by] of [
    [0.91, 4.74],
    [1.1, 4.76],
  ]) {
    box(7.0, by, 1.72, 0.2, bz, 0.02) // rack shelf
    for (let i = 0; i < 4; i++) {
      cbox(7.04 + i * 0.42, by + 0.01, 0.36, 0.18, bz + 0.02, 0.15, 0.01, 'w2') // bin
      box(7.08 + i * 0.42, by + 0.03, 0.28, 0.12, bz + 0.17, 0.004) // bolts in it
      for (let q = 0; q < 6; q++) cylZ(7.11 + i * 0.42 + (q % 3) * 0.085, by + 0.065 + Math.floor(q / 3) * 0.05, 0.016, bz + 0.174, 0.012, 'd')
    }
  }
  box(8.78, 4.85, 0.18, 0.2, 0.91, 0.08) // drill bit sets and boxes at the end
  box(8.78, 5.1, 0.16, 0.14, 0.91, 0.12, 'w2')
  for (let i = 0; i < 5; i++) cylZ(8.82 + (i % 3) * 0.05, 5.27, 0.012, 0.91, 0.06 + i * 0.01)

  // ================= Workshop PC: a touchscreen on the left wall =================
  box(0.0, 4.38, 0.05, 0.16, 1.18, 0.22) // wall bracket
  box(0.05, 4.1, 0.1, 0.72, 1.05, 0.46) // screen, facing into the room
  box(0.15, 4.14, 0.004, 0.64, 1.09, 0.38, 'w2')
  box(0.05, 4.2, 0.22, 0.44, 0.92, 0.02) // keyboard on its shelf
  for (let i = 0; i < 4; i++) tstrip(0.09 + i * 0.04, 0.12 + i * 0.04, 4.23, 4.6, 0.941, 'd')

  // ================= Low walls: left, and front with the entry gap =================
  box(-0.15, -0.15, 0.15, RD + 0.3, 0, 0.22, 'wall')
  box(-0.15, RD, 0.62, 0.15, 0, 0.22, 'wall')
  box(1.55, RD, RW - 1.4, 0.15, 0, 0.22, 'wall')

  const [ex, ey] = P(1.06, RD + 0.5)
  return k.done({
    name: 'Workshop',
    viewBox: '30 50 820 690',
    miniViewBox: '30 150 820 360',
    floor,
    entry: [ex, ey + 12],
    entryLabel: 'Entry',
    machines: [
      { spot: 'lathe', machine: 'Lathe' },
      { spot: 'mill', machine: 'Mill' },
      // The mitre saw right of the mill is the Gerong. Its tag keeps the way to the cut list.
      { spot: 'saw', machine: 'Gerong' },
    ],
    links: [{ spot: 'stock', label: 'Stock →', to: '/stock' }],
  })
}

export const ROOM: Room = { ...build(), build }
