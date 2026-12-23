import { numIn } from '../lib/units'
import { UnitInput } from './UnitInput'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { deletePiece, updatePiece } from '../lib/actions'
import { deleteLater } from '../lib/later'
import { KINDS, KIND_ORDER, type Kind, type Piece } from '../lib/stock'
import { useStore } from '../lib/store'
import { useBusy, useToast } from './ui'
import { Select } from './Select'
import { SplinePick } from './SplinePick'
import { Indicator } from './Indicator'

const num = (s: string) => (s.trim() === '' ? null : (numIn(s, 'mm') ?? NaN))
const str = (n: number | null) => (n == null ? '' : String(n))

/** Fix anything about a piece: size, length, material, note. Deleting asks twice and can be undone. */
export function PieceEditor({ piece, who, onDone }: { piece: Piece; who: { userId: string; name: string }; onDone: () => void }) {
  const { materials, upsertLocal, removeLocal } = useStore()
  const toast = useToast()
  const navigate = useNavigate()
  const [kind, setKind] = useState<Kind>(piece.kind)
  const [dims, setDims] = useState({ a: str(piece.a), b: str(piece.b), wall: str(piece.wall), inner_d: str(piece.inner_d) })
  const [length, setLength] = useState(String(piece.length))
  const [qty, setQty] = useState(String(piece.qty ?? 1))
  const [material, setMaterial] = useState(piece.material ?? '')
  const [notes, setNotes] = useState(piece.notes ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, run] = useBusy()

  const fields = KINDS[kind].fields

  const save = () => run(saveNow)
  const saveNow = async () => {
    const len = num(length)
    if (!len || len <= 0) return toast('Length has to be a number')
    const n = Number(qty)
    if (!Number.isInteger(n) || n < 1) return toast('Quantity has to be a whole number, 1 or more')
    if (n > 1 && piece.status !== 'available') return toast('Only an available piece can be a stack')
    const a = num(dims.a)
    const inner = fields.some((f) => f.key === 'inner_d') ? num(dims.inner_d) : null
    const patch: Partial<Piece> = {
      kind: kind === 'round_tube' && inner == null ? 'round_rod' : kind,
      a,
      b: fields.some((f) => f.key === 'b') ? num(dims.b) : null,
      wall: kind === 'round_tube' && a != null && inner != null ? +((a - inner) / 2).toFixed(2) : fields.some((f) => f.key === 'wall') ? num(dims.wall) : null,
      inner_d: inner,
      length: len,
      qty: n,
      material: material || null,
      notes: notes.trim() || null,
    }
    const res = await updatePiece(piece.id, patch, who)
    if (res.error) return toast(res.error)
    upsertLocal(res.piece!)
    toast('Saved')
    onDone()
  }

  const remove = () => {
    const id = piece.id
    const undo = deleteLater([id], () => deletePiece(id), { gone: () => removeLocal(id), failed: toast })
    toast(`${id} deleted`, { undo: () => toast(undo() ? `${id} is back` : `${id} was already deleted`) })
    navigate('/stock')
  }

  return (
    <form
      className="form piece-edit"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="picks picks--seg picks--wrap" role="radiogroup" aria-label="Shape">
        <Indicator />
        {KIND_ORDER.filter((k) => k !== 'round_rod').map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            className="pick"
            aria-checked={kind === k || (k === 'round_tube' && kind === 'round_rod')}
            onClick={() => setKind(k)}
          >
            {k === 'round_tube' ? 'Round' : KINDS[k].label}
          </button>
        ))}
      </div>
      {kind === 'spline' && <SplinePick value={dims.a} onPick={(od) => setDims((d) => ({ ...d, a: od }))} />}
      <div className="dims">
        {kind !== 'spline' && fields.map((f) => (
          <label key={f.key} className="ctl">
            <span className="ctl__name">
              {f.label} (mm){f.key === 'inner_d' && kind !== 'hex' ? ', empty if solid' : ''}
            </span>
            <UnitInput unit="mm" value={dims[f.key]} onChange={(t) => setDims((d) => ({ ...d, [f.key]: t }))} />
          </label>
        ))}
        <label className="ctl">
          <span className="ctl__name">Length (mm)</span>
          <UnitInput unit="mm" value={length} onChange={setLength} />
        </label>
        <label className="ctl">
          <span className="ctl__name">Quantity</span>
          <input className="field num" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d]/g, ''))} />
        </label>
      </div>
      <label className="ctl">
        <span className="ctl__name">Material</span>
        <Select value={material} onChange={setMaterial} options={[{ value: '', label: 'Unknown' }, ...materials.map((m) => ({ value: m.name, label: m.name }))]} />
      </label>
      <label className="ctl">
        <span className="ctl__name">Note</span>
        <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div className="piece-edit__actions">
        <button type="submit" className="q-btn q-btn--main" disabled={busy}>
          Save changes
        </button>
        <button type="button" className="q-btn" onClick={onDone}>
          Cancel
        </button>
        {confirmDelete ? (
          <button type="button" className="q-btn q-btn--danger" disabled={busy} onClick={remove}>
            Delete {piece.id}
          </button>
        ) : (
          <button type="button" className="text-btn text-btn--danger" onClick={() => setConfirmDelete(true)}>
            Delete piece
          </button>
        )}
      </div>
    </form>
  )
}
