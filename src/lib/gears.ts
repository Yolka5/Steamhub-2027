// Gear sizes for the cheat sheet. Everything in mm.
//
// Standard gears follow the formulas in centers.ts, and the vendor drawings agree (REV, WCP and
// AndyMark, checked Dec 2026). Small pinions don't: vendors shift the teeth outward so a 10T fits
// where a 12T was, so their outside diameters are copied from the WCP drawings (Web-Steel SplineXS
// Pinions, Web-20 DP Steel Gears). REV's NEO pinions and AndyMark's come out within 0.2 mm of them.

import { gearOutsideDiameter, gearPitchDiameter } from './centers'

const IN = 25.4
const round = (mm: number) => +(mm + 1e-9).toFixed(2)

export interface GearSize {
  dp: number
  teeth: number
  /** The tooth count to use for center distance. Differs from `teeth` on shifted pinions. */
  spacedAs: number
  pitch: number
  outside: number | null
  /** No drawing gives the outside, so it's worked out from the spacing. */
  approx?: boolean
}

const standard = (dp: number) => (teeth: number): GearSize => ({
  dp,
  teeth,
  spacedAs: teeth,
  pitch: round(gearPitchDiameter(IN / dp, teeth)),
  outside: round(gearOutsideDiameter(IN / dp, teeth)),
})

/** Outside in inches from the drawing; 'about' when there is none, null when it can't be guessed. */
const pinion = (teeth: number, spacedAs: number, outside: number | 'about' | null): GearSize => ({
  dp: 20,
  teeth,
  spacedAs,
  pitch: round(gearPitchDiameter(IN / 20, spacedAs)),
  outside: outside === null ? null : round(outside === 'about' ? gearOutsideDiameter(IN / 20, spacedAs) : outside * IN),
  approx: outside === 'about',
})

/** 20 DP motor pinions: every tooth count and spacing WCP, REV and AndyMark sell. */
export const PINIONS: GearSize[] = [
  pinion(6, 8, null),
  pinion(8, 10, 0.578),
  pinion(9, 10, 0.602),
  pinion(10, 12, 0.687),
  pinion(11, 12, 0.702),
  pinion(12, 12, 0.7),
  pinion(12, 14, 0.795),
  pinion(13, 14, 0.802),
  pinion(14, 14, 0.8),
  pinion(14, 16, 0.902),
  pinion(15, 15, 0.85),
  pinion(15, 16, 0.902),
  pinion(15, 17, 'about'),
  pinion(16, 16, 0.9),
  pinion(16, 17, 'about'),
  pinion(16, 18, 'about'),
  pinion(17, 17, 0.95),
  pinion(17, 19, 'about'),
  pinion(18, 18, 1),
  pinion(18, 19, 'about'),
  pinion(19, 21, 'about'),
  pinion(20, 21, 'about'),
]

const evens = (from: number, to: number) => Array.from({ length: (to - from) / 2 + 1 }, (_, i) => from + 2 * i)

/** 20 DP gears you can buy, from the vendor lists in the catalog. */
export const GEARS_20: GearSize[] = [...evens(14, 84), 15, 17, 19, 21, 25, 27, 29, 35, 43, 45, 55].sort((a, b) => a - b).map(standard(20))

/** Finer (32 DP) and coarser (10 DP) gears you can buy. */
export const GEARS_OTHER: GearSize[] = [...[12, 14, 15, 19, 20, 32, 35, 40, 45, 60, 80, 85, 100].map(standard(32)), ...[8, 10].map(standard(10))]
