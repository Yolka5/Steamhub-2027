import { catalogSolid } from './catalogSolid'
import type { Mesh } from './mesh'

// A screw, nut, washer or rivet in 3D from its name in the CAD. Onshape's standard parts and the
// screw table write names their own way ("Hex socket head cap screw M5x0.80 x 20"), so they're put
// into the catalog's words first, and its builder draws them.

/** Washer outsides and thicknesses in mm, ISO 7089 and ISO 7093 (large). */
const WASHER: Record<string, [number, number, number, number]> = {
  3: [7, 0.5, 9, 0.8], 4: [9, 0.8, 12, 1], 5: [10, 1, 15, 1], 6: [12, 1.6, 18, 1.6], 8: [16, 1.6, 24, 2],
}

export function catalogWords(name: string): string {
  let n = ` ${name.toLowerCase().replace(/×/g, 'x').replace(/[”″]/g, '"').replace(/[(),]/g, ' ')} `
  n = n
    .replace(/\bph\b/, 'phillips')
    .replace(/\bshcs\b/, 'socket head cap screw')
    .replace(/\bbhcs\b/, 'button head cap screw')
    .replace(/\bf(?:hs?|c)cs\b|countersunk/, 'flat head screw')
    .replace(/(?:shaft )?end screw/, 'wide head screw')
    .replace(/prevailing torque|\bnyloc\b/, 'nylock')
    // 1/4-20 is 0.25-20
    .replace(/(\d+)\/(\d+)(?=-\d)/, (_, a, b) => String(Number(a) / Number(b)))
  // A metric size, its pitch dropped, and its length in mm: "m5x0.80 x 20", "m6x1", "m5 x 20"
  n = n.replace(/\bm(\d+(?:\.\d+)?)(?:\s*x\s*(0?\.\d+|1(?:\.\d+)?)(?=\s))?(?:\s*x\s*(\d+(?:\.\d+)?)(?:\s*mm)?(?=\s))?/, (_, d, pitch, long) => ` m${d} ${long ?? pitch ? `x ${long ?? ''}`.trimEnd() : ''}${long ? 'mm' : ''} `.replace(/ x +$/, ' '))
  const m = /washer/.test(n) && !/screw/.test(n) && !/\bod\b/.test(n) ? WASHER[/ m(\d+) /.exec(n)?.[1] ?? ''] : null
  if (m) n += `${/large/.test(n) ? m[2] : m[0]}mm od ${/large/.test(n) ? m[3] : m[1]}mm thick `
  return n.replace(/\s+/g, ' ')
}

/** Builds it, or null when the name doesn't say enough. */
export const screwSolid = (name: string): (() => Mesh) | null => catalogSolid('hardware', catalogWords(name))
