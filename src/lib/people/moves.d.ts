import type { Job, Prop, Worked } from './motion.js'

/** One person at one moment: where they stand, which way they face, the pose, how solid they are. */
export interface Figure {
  pos: [number, number]
  h: number
  q: unknown
  a: number
  sh?: number
  load?: string
  /** The real thing in their hand, in place of `load`'s plain one. */
  prop?: Prop
  lk?: number
  /** 1 at the machine, 0 on the way. */
  near?: number
}
/** Seconds from Start until they're at the machine and working. */
export function ready(m: Worked): number
/** Seconds from the workshop's door to standing at the PC. */
export const ENTER: number
/** t seconds after Start: in through the door, to the workshop PC, to the machine, then work. */
export function person(m: Worked, t: number, job?: Job | null): Figure
/** t seconds after Done: turn around and walk out with the part. Null once gone. */
export function leaving(m: Worked, t: number, worked: number, job?: Job | null): Figure | null
export function working(m: Worked, t: number, job?: Job | null): Figure
/** Forgot Done?: a faded person standing by. */
export function waiting(m: Worked, t: number): Figure
/** The same person, clumsy: trips on the way, and knocks a hand while working. */
export function clumsy(f: Figure, t: number): Figure
