import type { P } from '../nest/dxf'

export interface Job {
  /** The plate on the bed, metres. */
  plate: [number, number]
  /** The plate's middle, when it isn't under the part's. */
  mid?: P
  /** The part's outline (convex), [up, forward] in the hand. */
  prop?: Prop
  /** How long one round takes, seconds. */
  total: number
  seg: { a: P; b: P; s: number; l: number; up: boolean }[]
}
/** A bar on a machine, metres: its cross-section ([across, up]), its hole, its length and the part's. */
export interface Bar {
  ring: P[]
  hole: P[] | null
  len: number
  made: number
}
/** Something carried: a convex outline run `len` along an axis (2 forward, 0 sideways). */
export interface Prop {
  axis: 0 | 2
  ring: P[]
  len: number
}
export interface Motions {
  lathe?: { spin: number; go: number; wheel: number; cut: number; pass: number; load?: boolean; bar?: Bar | null }
  mill?: { down: number; wheel: number; x: number; holes: number; load?: boolean; bar?: Bar | null }
  saw?: { down: number; fall: number; feed: number; load?: boolean; bar?: Bar | null }
  cnc?: { x: number; y: number; z: number; cut: number; load?: boolean; job?: Job | null }
}
export type Worked = keyof Motions
export const REST: Required<Motions>
export const MOVE: { [K in Worked]: (t: number, job?: Job | null) => NonNullable<Motions[K]> }
export function makeJob(strokes: P[][], plate: [number, number]): Job
export function cutSoFar(job: Job, t: number): { a: P; b: P }[]
export function leverTip(down: number): [number, number, number]
export function wheelKnob(m: { go: number; wheel: number }): [number, number, number]
export function sawGrip(down: number): [number, number, number]
