import type { Cam } from '../roomKit'
import type { Figure } from './moves.js'

export interface Painter {
  /** The size of the picture around a person, metres. */
  BW: number
  BH: number
  cv: HTMLCanvasElement
  render(f: Figure, cam: Cam, pxPerM: number, dark: boolean): { x: number; y: number; feet: [number, number, number][] }
}
/** Null when the browser has no WebGL. */
export function makePainter(model: unknown): Painter | null
