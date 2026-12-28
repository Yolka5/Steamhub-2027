import type { Figure } from './moves.js'
import type { Worked } from './motion.js'

export type WorkshopSpot = Exclude<Worked, 'cnc'>
/** 17:30 to midnight in Israel. */
export function evening(now: number): boolean
/** The workshop lead's evening visits: is one on at this time? Same answer on every screen. */
export function visiting(now: number): boolean
export class Roamer {
  /** Seconds on the stage's clock when they reach the PC to start a part, once asked to. */
  callToPc(t: number): number
  /** Done at a machine: put the part down and stay around. */
  release(m: WorkshopSpot, t: number, worked: number): void
  hide(): void
  get here(): boolean
  /** Where they are now. `inside`: a visit is on. `busy`: machines with someone at them. */
  frame(t: number, inside: boolean, busy: WorkshopSpot[]): Figure | null
}
