import { numIn } from '../lib/units'
import { ltr } from '../lib/i18n'
import { UnitInput } from './UnitInput'
import { useMemo, useState } from 'react'
import { editReservation, reservePiece } from '../lib/actions'
import { useAuth } from '../lib/auth'
import { sizeLabel, type Piece } from '../lib/stock'
import { useStore } from '../lib/store'
import { useRobots } from '../lib/useMfg'
import { Sheet, useBusy, useToast } from './ui'
import { Combo, Select } from './Select'

/** Reserve a piece, or with `edit` change who a reserved one is for and its length. Key it by piece. */
export function ReserveSheet({
  piece,
  plannedLength,
  edit = false,
  onClose,
}: {
  piece: Piece | null
  plannedLength: number | null
  edit?: boolean
  onClose: () => void
}) {
  const { userId, name } = useAuth()
  const { pieces, upsertLocal } = useStore()
  const toast = useToast()
  const [forWhat, setForWhat] = useState(() => {
    if (edit) return piece?.reserved_for ?? ''
    try {
      return localStorage.getItem('reserve-for') ?? ''
    } catch {
      return ''
    }
  })
  const [len, setLen] = useState(plannedLength ? String(plannedLength) : '')
  // The subsystem comes from Manufacturing's list, so stock, weight and parts all agree on names.
  const { robots, subs } = useRobots()
  const active = robots.filter((r) => !r.archived)
  const [subId, setSubId] = useState(() => {
    if (edit) return piece?.subsystem_id ?? ''
    try {
      return localStorage.getItem('reserve-sub') ?? ''
    } catch {
      return ''
    }
  })
  const sub = subs.find((s) => s.id === subId && active.some((r) => r.id === s.robot_id))
  const [busy, run] = useBusy()
  const [error, setError] = useState<string | null>(null)

  // Mechanisms people already reserve for, so the name is one tap away.
  const recent = useMemo(
    () => [...new Set(pieces.map((p) => p.reserved_for).filter(Boolean) as string[])].slice(0, 12),
    [pieces],
  )

  const submit = () => run(() => reserve())
  const reserve = async () => {
    if (!piece || !userId || !name) return
    setError(null)
    const label = sub ? `${sub.number} ${sub.name}` : forWhat.trim()
    const planned = len ? (numIn(len, 'mm') ?? NaN) : null
    const length = planned != null && Number.isFinite(planned) && planned > 0 ? planned : null
    if (edit) {
      const before = piece
      const res = await editReservation(piece.id, { userId, name }, label, length, sub?.id ?? null)
      if (res.error) return setError(res.error)
      upsertLocal(res.piece!)
      toast('Reservation saved', {
        undo: async () => {
          const back = await editReservation(before.id, { userId, name }, before.reserved_for ?? '', before.planned_length, before.subsystem_id ?? null)
          if (back.piece) upsertLocal(back.piece)
          else toast(back.error!)
        },
      })
      return onClose()
    }
    const res = await reservePiece(piece.id, { userId, name }, label, length, sub?.id ?? null)
    if (res.error) return setError(res.error)
    try {
      localStorage.setItem('reserve-for', forWhat.trim())
      localStorage.setItem('reserve-sub', sub?.id ?? '')
    } catch {
      /* ignore */
    }
    upsertLocal(res.piece!)
    toast(res.piece!.id !== piece.id ? `${res.piece!.id} reserved: one off ${piece.id}, write ${res.piece!.id} on it` : `${piece.id} reserved`)
    onClose()
  }

  return (
    <Sheet open={!!piece} onClose={onClose} title={piece ? (edit ? `${piece.id}'s reservation` : `Reserve ${piece.id}`) : ''}>
      {piece && (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <p className="soft num">
            {sizeLabel(piece)} · {piece.length} mm · {piece.material}
          </p>
          {active.length > 0 && (
            <label className="ctl">
              <span className="ctl__name">For which subsystem</span>
              <Select
                value={sub ? sub.id : ''}
                onChange={setSubId}
                autoFocus
                options={[
                  { value: '', label: 'Something else' },
                  ...active.flatMap((r) => subs.filter((s) => s.robot_id === r.id).map((s) => ({ value: s.id, label: ltr(`${s.number} ${s.name}`), group: r.name }))),
                ]}
              />
            </label>
          )}
          {!sub && (
            <label className="ctl">
              <span className="ctl__name">{active.length ? 'What for' : 'For which mechanism'}</span>
              <Combo value={forWhat} onChange={setForWhat} options={recent} placeholder="Elevator, intake, arm..." />
            </label>
          )}
          <label className="ctl">
            <span className="ctl__name">Planned length (mm), optional</span>
            <UnitInput unit="mm" value={len} onChange={setLen} />
          </label>
          <p className="soft small">The final length comes from the drawing when the part is made.</p>
          {error && <p className="error">{error}</p>}
          <button type="submit" className="q-btn q-btn--main q-btn--wide" disabled={busy}>
            {edit ? (busy ? 'Saving' : 'Save') : busy ? 'Reserving' : `Reserve ${piece.id}`}
          </button>
        </form>
      )}
    </Sheet>
  )
}
