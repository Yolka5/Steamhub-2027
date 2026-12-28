import type { Figure } from './moves.js'
import type { Worked } from './motion.js'

export type WorkshopSpot = Exclude<Worked, 'cnc'>
/** A part being made, or made today. Times in seconds since 1970. */
export interface Made {
  key: string
  /** Where in this room; null: elsewhere. */
  spot: WorkshopSpot | null
  /** Made by the workshop lead. */
  lead: boolean
  start: number
  end: number | null
}
/** Where the workshop lead is, the same on every screen. All times in seconds since 1970. */
export class Roamer {
  set(log: Made[]): void
  get here(): boolean
  /** The part they're at a machine with: `at` is when they were at the PC for it. */
  get work(): { key: string; at: number } | null
  /** The next time there's something to see, from t on. */
  soon(t: number): number
  /** Where they are at t; null when not here, or at a machine (`work`). */
  frame(t: number): Figure | null
}
