import type { P } from '../nest/dxf'

export interface Job {
  /** The plate on the bed, metres. */
  plate: [number, number]
  /** How long one round takes, seconds. */
  total: number
  seg: { a: P; b: P; s: number; l: number; up: boolean }[]
}
export interface Motions {
  lathe?: { spin: number; go: number; wheel: number; load?: boolean }
  mill?: { down: number; wheel: number; load?: boolean }
  saw?: { down: number; load?: boolean }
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
