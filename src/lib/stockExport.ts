// Stock to a spreadsheet: the types picked, one tab each with the columns that fit it, sorted like
// the rack (by size, longest first), and a Summary tab with one line per size.
// Opens in Excel and Google Sheets (File → Import, or just drag it into Drive).

import type { Bearing } from './bearings'
import { STATE_WORD, type EndMill, type Plate } from './plates'
import { kindLabel, specsText, type ShelfItem } from './shelf'
import { sizeLabel, splineOf, type Kind, type Piece } from './stock'
import { selectAll, supabase } from './supabase'
import { writeXlsx, type Cell, type Sheet } from './xlsx'
import { inEnglish } from './i18n'

/** The same keys as the Stock page's shape filter, so the export can start from what's shown there. */
export type ExportType = 'round' | 'rect_tube' | 'angle' | 'hex' | 'spline' | 'flat' | 'other' | 'plate' | 'bearing' | 'shelf' | 'endmill'

export interface StockData {
  pieces: Piece[]
  plates: Plate[]
  bearings: Bearing[]
  shelf: ShelfItem[]
  mills: EndMill[]
}

/** Everything the store doesn't already hold. */
export async function loadStockData(pieces: Piece[]): Promise<{ data?: StockData; error?: string }> {
  const [plates, bearings, shelf, mills] = await Promise.all([
    selectAll<Plate>(() => supabase.from('plates').select('*').order('id')),
    selectAll<Bearing>(() => supabase.from('bearings').select('*').order('id')),
    selectAll<ShelfItem>(() => supabase.from('shelf_items').select('*').order('id')),
    selectAll<EndMill>(() => supabase.from('end_mills').select('*').order('id')),
  ])
  const error = plates.error ?? bearings.error ?? shelf.error ?? mills.error
  if (error) return { error: error.message }
  return { data: { pieces, plates: plates.data ?? [], bearings: bearings.data ?? [], shelf: shelf.data ?? [], mills: mills.data ?? [] } }
}

const STATUS: Record<Piece['status'], string> = { available: 'Available', reserved: 'Reserved', used: 'Used' }
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '')
/** Numbers can arrive as text; an empty size stays empty. */
const num = (v: number | null | undefined) => (v == null ? null : +Number(v).toFixed(3))

/** Sorts by the first of these that differs. Empty sizes go last. */
const by =
  <T,>(...keys: ((x: T) => string | number | null | undefined)[]) =>
  (a: T, b: T) => {
    for (const k of keys) {
      const x = k(a)
      const y = k(b)
      if (x === y) continue
      if (x == null) return 1
      if (y == null) return -1
      const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })
      if (d) return d
    }
    return 0
  }

type Col<T> = [head: string, width: number, value: (x: T) => Cell]
const table = <T,>(name: string, cols: Col<T>[], items: T[]): Sheet => ({
  name,
  rows: [cols.map((c) => c[0]), ...items.map((x) => cols.map((c) => c[2](x)))],
  widths: cols.map((c) => c[1]),
  filter: true,
})

// ---------- Cut stock ----------

const a: Col<Piece>[2] = (p) => num(p.a)
const b: Col<Piece>[2] = (p) => num(p.b)
const wall: Col<Piece>[2] = (p) => num(p.wall)
const inner: Col<Piece>[2] = (p) => num(p.inner_d)

const PIECES: { type: ExportType; label: string; kinds: Kind[]; cols: Col<Piece>[] }[] = [
  {
    type: 'round',
    label: 'Round',
    kinds: ['round_tube', 'round_rod'],
    cols: [
      ['Shape', 8, (p) => (p.kind === 'round_rod' ? 'Rod' : 'Tube')],
      ['OD (mm)', 9, a],
      ['ID (mm)', 9, (p) => (p.kind === 'round_rod' ? null : num(p.inner_d))],
    ],
  },
  { type: 'rect_tube', label: 'Profiles', kinds: ['rect_tube'], cols: [['Width (mm)', 12, a], ['Height (mm)', 12, b], ['Wall (mm)', 11, wall]] },
  { type: 'angle', label: 'Angles', kinds: ['angle'], cols: [['Leg A (mm)', 12, a], ['Leg B (mm)', 12, b], ['Thickness (mm)', 15, wall]] },
  { type: 'hex', label: 'Hex', kinds: ['hex'], cols: [['Across flats (mm)', 17, a], ['Bore (mm)', 11, inner]] },
  { type: 'spline', label: 'Spline', kinds: ['spline'], cols: [['Type', 12, (p) => splineOf(p.a)?.name ?? 'Spline'], ['OD (mm)', 9, a]] },
  { type: 'flat', label: 'Flat bar', kinds: ['flat'], cols: [['Width (mm)', 12, a], ['Thickness (mm)', 15, wall]] },
  { type: 'other', label: 'Other', kinds: ['other'], cols: [['Size', 12, (p) => sizeLabel(p)]] },
]

const qty = (p: Piece) => p.qty ?? 1
const bySize = by<Piece>((p) => num(p.a), (p) => num(p.b), (p) => num(p.wall), (p) => num(p.inner_d), (p) => p.material, (p) => -Number(p.length), (p) => p.id)

const pieceTab = (label: string, cols: Col<Piece>[], items: Piece[]) =>
  table<Piece>(
    label,
    [
      ['ID', 9, (p) => p.id],
      ...cols,
      ['Length (mm)', 13, (p) => num(p.length)],
      ['Qty', 7, qty],
      ['Material', 18, (p) => p.material],
      ['Location', 14, (p) => p.location],
      ['Status', 11, (p) => STATUS[p.status] ?? p.status],
      ['Reserved by', 16, (p) => p.reserved_by_name],
      ['Reserved for', 18, (p) => p.reserved_for],
      ['Planned length (mm)', 20, (p) => num(p.planned_length)],
      ['Notes', 30, (p) => p.notes],
      ['Added', 12, (p) => day(p.created_at)],
      ['Added by', 16, (p) => p.created_by_name],
    ],
    items,
  )

// ---------- Plates and counted things ----------

const PLATE: Col<Plate>[] = [
  ['Code', 9, (p) => p.code],
  ['Material', 12, (p) => p.material],
  ['Thickness (mm)', 15, (p) => num(p.thickness)],
  ['Length (mm)', 13, (p) => num(p.length)],
  ['Width (mm)', 12, (p) => num(p.width)],
  ['Full area (m²)', 15, (p) => plateArea(p)],
  ['Place', 14, (p) => p.location ?? null],
  ['Status', 12, (p) => STATE_WORD[p.state] ?? p.state],
  ['Notes', 30, (p) => p.notes],
  ['Updated', 12, (p) => day(p.updated_at)],
  ['Updated by', 16, (p) => p.updated_by_name],
]
const plateArea = (p: Plate) => +((Number(p.length) * Number(p.width)) / 1e6).toFixed(3)

const BEARING: Col<Bearing>[] = [
  ['Name', 14, (x) => x.name],
  ['Size', 20, (x) => x.size_text],
  ['Bore (mm)', 11, (x) => num(x.bore)],
  ['Bore shape', 12, (x) => (x.hex ? 'Hex' : 'Round')],
  ['OD (mm)', 10, (x) => num(x.od)],
  ['Width (mm)', 12, (x) => num(x.width)],
  ['Flanged', 10, (x) => (x.flanged ? 'Yes' : 'No')],
  ['Qty', 7, (x) => x.qty],
  ['Low at', 9, (x) => x.min_qty || null],
  ['Notes', 30, (x) => x.notes],
  ['Updated', 12, (x) => day(x.updated_at)],
  ['Updated by', 16, (x) => x.updated_by_name],
]

const SHELF: Col<ShelfItem>[] = [
  ['Type', 14, (x) => kindLabel(x.kind)],
  ['Name', 44, (x) => x.name],
  ['Specs', 32, (x) => specsText(x.kind, x.specs ?? {})],
  ['Printed', 9, (x) => (x.printed ? 'Yes' : 'No')],
  ['Qty', 7, (x) => x.qty],
  ['Low at', 9, (x) => x.min_qty || null],
  ['Notes', 30, (x) => x.notes],
  ['Updated', 12, (x) => day(x.updated_at)],
  ['Updated by', 16, (x) => x.updated_by_name],
]

const MILL: Col<EndMill>[] = [
  ['Diameter (mm)', 15, (x) => num(x.diameter)],
  ['Flutes', 8, (x) => x.flutes],
  ['Qty', 7, (x) => x.qty],
]

// ---------- What there is to pick ----------

export interface ExportPick {
  type: ExportType
  label: string
  /** How many things: a stack of 50 spacers counts 50. */
  count: number
}

/** `gone` adds what's no longer on the rack: used pieces, plates marked gone, counts at zero. */
function rowsOf(d: StockData, gone: boolean) {
  const left = <T extends { qty: number }>(xs: T[]) => (gone ? xs : xs.filter((x) => x.qty > 0))
  return {
    pieces: (kinds: Kind[]) => d.pieces.filter((p) => kinds.includes(p.kind) && (gone || p.status !== 'used')).sort(bySize),
    plates: d.plates
      .filter((p) => gone || p.state !== 'gone')
      .sort(by((p) => p.material, (p) => num(p.thickness), (p) => -plateArea(p), (p) => p.code)),
    bearings: left(d.bearings).sort(by((x) => num(x.bore), (x) => num(x.od), (x) => num(x.width), (x) => Number(x.flanged))),
    shelf: left(d.shelf).sort(by((x) => kindLabel(x.kind), (x) => x.name)),
    mills: left(d.mills).sort(by((x) => num(x.diameter), (x) => x.flutes)),
  }
}

const total = (xs: { qty: number }[]) => xs.reduce((n, x) => n + (x.qty ?? 1), 0)

/** The types with something in them, for the tick boxes. */
export function exportPicks(d: StockData, gone: boolean): ExportPick[] {
  const r = rowsOf(d, gone)
  const picks: (ExportPick & { rows: number })[] = [
    ...PIECES.map((k) => {
      const xs = r.pieces(k.kinds)
      return { type: k.type, label: k.label, count: total(xs), rows: xs.length }
    }),
    { type: 'plate', label: 'Plates', count: r.plates.length, rows: r.plates.length },
    { type: 'bearing', label: 'Bearings', count: total(r.bearings), rows: r.bearings.length },
    { type: 'shelf', label: 'COTS', count: total(r.shelf), rows: r.shelf.length },
    { type: 'endmill', label: 'End mills', count: total(r.mills), rows: r.mills.length },
  ]
  return picks.filter((p) => p.rows > 0).map(({ type, label, count }) => ({ type, label, count }))
}

// ---------- The file ----------

/** One line per size: how many, how much altogether, the longest. Never counts what's used or gone. */
function summary(d: StockData, types: Set<ExportType>): Sheet | null {
  const r = rowsOf(d, false)
  const rows: Cell[][] = []
  for (const k of PIECES) {
    if (!types.has(k.type)) continue
    const groups = new Map<string, Piece[]>()
    for (const p of r.pieces(k.kinds)) {
      const key = `${sizeLabel(p)}|${p.material ?? ''}`
      groups.set(key, [...(groups.get(key) ?? []), p])
    }
    for (const g of groups.values()) {
      rows.push([
        k.label,
        sizeLabel(g[0]),
        g[0].material,
        total(g),
        total(g.filter((p) => p.status === 'reserved')) || null,
        +(g.reduce((n, p) => n + Number(p.length) * qty(p), 0) / 1000).toFixed(2),
        Math.max(...g.map((p) => Number(p.length))),
        null,
      ])
    }
  }
  if (types.has('plate')) {
    const groups = new Map<string, Plate[]>()
    for (const p of r.plates) {
      const key = `${p.material}|${num(p.thickness)}`
      groups.set(key, [...(groups.get(key) ?? []), p])
    }
    for (const g of groups.values())
      rows.push(['Plates', `${num(g[0].thickness)} mm`, g[0].material, g.length, null, null, null, +g.reduce((n, p) => n + plateArea(p), 0).toFixed(2)])
  }
  if (!rows.length) return null
  return {
    name: 'Summary',
    rows: [['Type', 'Size', 'Material', 'Pieces', 'Reserved', 'Total length (m)', 'Longest (mm)', 'Full area (m²)'], ...rows],
    widths: [11, 20, 18, 9, 11, 17, 14, 15],
    filter: true,
  }
}

/** The tabs, in the order of the tick boxes. */
export function stockSheets(d: StockData, types: Set<ExportType>, gone: boolean): Sheet[] {
  const r = rowsOf(d, gone)
  const out: (Sheet | null)[] = [summary(d, types)]
  for (const k of PIECES) if (types.has(k.type)) out.push(pieceTab(k.label, k.cols, r.pieces(k.kinds)))
  if (types.has('plate')) out.push(table('Plates', PLATE, r.plates))
  if (types.has('bearing')) out.push(table('Bearings', BEARING, r.bearings))
  if (types.has('shelf')) out.push(table('COTS', SHELF, r.shelf))
  if (types.has('endmill')) out.push(table('End mills', MILL, r.mills))
  return out.filter((s): s is Sheet => s != null)
}

/** "Steamhub profiles 2026-12-23.xlsx"; three types or more is just "stock". */
export function stockFileName(labels: string[], now = new Date()) {
  const what = labels.length === 1 || labels.length === 2 ? labels.map((l) => (l === 'COTS' ? l : l.toLowerCase())).join(' and ') : 'stock'
  return `Steamhub ${what} ${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.xlsx`
}

/** In English whatever the language: the file goes to the whole team. */
export const stockFile = (d: StockData, types: Set<ExportType>, gone: boolean) => writeXlsx(inEnglish(() => stockSheets(d, types, gone)))
