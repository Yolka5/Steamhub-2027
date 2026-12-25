// Types for free.js, the freehand drawing layouts Claude makes through the connector.
import type { DrawingOps, Framed, Info, TitleBlock } from './engine'

export type ViewKey = 'front' | 'back' | 'top' | 'bottom' | 'right' | 'left'
export interface FreeView { view: ViewKey; x?: number; y?: number; pos?: 'main' | 'above' | 'right' | 'left' | 'below'; hidden?: boolean; section?: boolean; cut?: number[] | number[][]; break?: boolean | number[]; length?: number; scale?: string | number }
export interface FreeDim {
  type: 'h' | 'v' | 'baseline' | 'hole' | 'diameter' | 'radius' | 'chamfer' | 'ordinate' | 'zero' | 'symmetric' | 'stock' | 'leader' | 'text'
  view?: ViewKey
  from?: number | string
  to?: number | string | (number | string)[]
  at?: number | (number | null)[]
  side?: 'top' | 'bottom' | 'left' | 'right'
  offset?: number
  text_side?: 'left' | 'right'
  corner?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'
  dia?: boolean
  thread?: string
  thread_depth?: number
  prefix?: string
  suffix?: string
  count?: boolean
  plain?: boolean
  axis?: 'x' | 'y'
  points?: number[][]
  text?: string
  text_at?: number[]
  x?: number
  y?: number
  size?: number
}
export interface FreeSpec {
  version?: number
  scale?: string | number
  template?: 'T1' | 'T2'
  views: FreeView[]
  dims?: FreeDim[]
  special?: string
  tolerance?: string
  iso?: false | { x: number; y: number; w: number; h: number; scale?: string | number }
  qty?: false | { x: number; y: number; w?: number; h?: number }
}
export interface FreeDrawing {
  doc: DrawingOps
  svg: string
  scale: number
  cls: string
  template: string
  warnings: string[]
  /** Sizes of the part that no dimension gives yet. */
  missing: string[]
  spec: FreeSpec
  values: { n: number; text: string }[]
  boxes: { name: string; box: number[] }[]
}
export const FREE_VERSION: number
export const SHEET_AREAS: Record<'border' | 'title_block' | 'notes', number[]>
export function drawingFacts(G: Framed, info: Info): Record<string, unknown>
export function makeFreeDrawing(G: Framed, info: Info, tb: TitleBlock, spec: FreeSpec): FreeDrawing
export function engineLayout(G: Framed, info: Info, pre: unknown): FreeSpec
export class FreeLayoutError extends Error {}
