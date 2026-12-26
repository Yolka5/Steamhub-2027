import { useEffect, useState } from 'react'
import type { Piece } from '../lib/stock'
import { exportPicks, loadStockData, stockFile, stockFileName, type ExportType, type StockData } from '../lib/stockExport'
import { tr } from '../lib/i18n'
import { download } from '../lib/xlsx'
import { Sheet, useToast } from './ui'

// Pick which types of stock go into the Excel file. Starts from the shape the Stock page is showing.

export function ExportSheet({ open, pieces, shape, onClose }: { open: boolean; pieces: Piece[]; shape: string; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Export stock">
      <ExportBody pieces={pieces} shape={shape} onClose={onClose} />
    </Sheet>
  )
}

function ExportBody({ pieces, shape, onClose }: { pieces: Piece[]; shape: string; onClose: () => void }) {
  const toast = useToast()
  const [data, setData] = useState<StockData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [gone, setGone] = useState(false)
  // null: nothing touched yet, so what's ticked follows the page's shape.
  const [picked, setPicked] = useState<Set<ExportType> | null>(null)

  useEffect(() => {
    let live = true
    loadStockData(pieces).then((res) => {
      if (!live) return
      setData(res.data ?? null)
      setError(res.error ?? null)
    })
    return () => {
      live = false
    }
  }, [pieces])

  if (error) return <p className="error" role="alert">Couldn't load the stock: {error}</p>
  if (!data) return <p className="soft">Loading</p>

  const picks = exportPicks(data, gone)
  const on = picked ?? new Set(picks.some((p) => p.type === shape) ? [shape as ExportType] : picks.map((p) => p.type))
  const chosen = picks.filter((p) => on.has(p.type))

  const toggle = (t: ExportType) => {
    const next = new Set(on)
    if (next.has(t)) next.delete(t)
    else next.add(t)
    setPicked(next)
  }

  const save = () => {
    if (!chosen.length) return toast('Pick at least one type first')
    download(stockFile(data, new Set(chosen.map((p) => p.type)), gone), stockFileName(chosen.length === picks.length && picks.length > 1 ? [] : chosen.map((p) => p.label)))
    onClose()
  }

  if (!exportPicks(data, true).length) return <p className="soft">There's no stock to export yet.</p>

  return (
    <div className="form">
      <p className="soft small">An Excel file with a tab for each type. It opens in Google Sheets too.</p>
      <div className="print-pick" role="group" aria-label="Types to export">
        <label className="check">
          <input type="checkbox" checked={chosen.length === picks.length} onChange={(e) => setPicked(new Set(e.target.checked ? picks.map((p) => p.type) : []))} />
          All types
        </label>
        {picks.map((p) => (
          <label key={p.type} className="check print-pick__row">
            <input type="checkbox" checked={on.has(p.type)} onChange={() => toggle(p.type)} />
            <span className="print-pick__name">{tr(p.label)}</span>
            <span className="soft small num">{p.count.toLocaleString('en-US')}</span>
          </label>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={gone} onChange={(e) => setGone(e.target.checked)} />
        Include used and gone
      </label>
      <div className="page__actions">
        <button type="button" className="q-btn q-btn--main" onClick={save}>
          Download Excel
        </button>
      </div>
    </div>
  )
}
