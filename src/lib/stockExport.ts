// Stock to a spreadsheet: one tab for tubes, profiles and other pieces, one for plates.
// Opens in Excel and Google Sheets (File → Import, or just drag it into Drive).

import { selectAll, supabase } from './supabase'
import { KINDS, sizeLabel, type Piece } from './stock'
import { STATE_WORD, type Plate } from './plates'
import { download, writeXlsx, type Cell } from './xlsx'

const STATUS: Record<Piece['status'], string> = { available: 'Available', reserved: 'Reserved', used: 'Used' }
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '')
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export async function exportStock(pieces: Piece[]): Promise<{ error?: string }> {
  const { data: plates, error } = await selectAll<Plate>(() => supabase.from('plates').select('*').order('material').order('thickness').order('id'))
  if (error) return { error: `Couldn't load the plates: ${error.message}` }

  const pieceRows: Cell[][] = [
    ['ID', 'Shape', 'Size', 'Material', 'Length (mm)', 'Qty', 'Status', 'Location', 'Reserved by', 'Reserved for', 'Planned length (mm)', 'Notes', 'Added', 'Added by'],
    ...[...pieces]
      .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
      .map((p) => [
        p.id,
        KINDS[p.kind]?.label ?? p.kind,
        sizeLabel(p),
        p.material,
        Number(p.length),
        p.qty ?? 1,
        STATUS[p.status] ?? p.status,
        p.location,
        p.reserved_by_name,
        p.reserved_for,
        p.planned_length != null ? Number(p.planned_length) : null,
        p.notes,
        day(p.created_at),
        p.created_by_name,
      ]),
  ]
  const plateRows: Cell[][] = [
    ['Code', 'Material', 'Thickness (mm)', 'Length (mm)', 'Width (mm)', 'Area (m²)', 'State', 'Notes', 'Updated', 'Updated by'],
    ...(plates ?? []).map((p) => {
      const t = Number(p.thickness), l = Number(p.length), w = Number(p.width)
      return [p.code, p.material, t, l, w, +((l * w) / 1e6).toFixed(3), STATE_WORD[p.state] ?? p.state, p.notes, day(p.updated_at), p.updated_by_name]
    }),
  ]

  download(
    writeXlsx([
      { name: 'Pieces', rows: pieceRows, widths: [10, 13, 20, 12, 12, 6, 11, 14, 16, 18, 14, 30, 11, 16] },
      { name: 'Plates', rows: plateRows, widths: [8, 11, 14, 12, 11, 10, 12, 30, 11, 16] },
    ]),
    `Steamhub stock ${today()}.xlsx`,
  )
  return {}
}
