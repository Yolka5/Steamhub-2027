import { numIn } from '../lib/units'
import { UnitInput } from './UnitInput'
import { useState } from 'react'
import { cutPiece, putBack } from '../lib/actions'
import { useAuth } from '../lib/auth'
import { KERF, sizeLabel, type Piece } from '../lib/stock'
import { useStore } from '../lib/store'
import { CutScene } from '../lab/CutScene'
import { Sheet, useBusy, useToast } from './ui'

// The part is made. The final length comes from the drawing, never from the reservation,
// so the field starts empty. Afterwards the new length is shown big so it gets rewritten on the piece.

export function CutSheet({ piece, onClose }: { piece: Piece | null; onClose: () => void }) {
  const { userId, name } = useAuth()
  const { upsertLocal, reload } = useStore()
  const toast = useToast()
  const [text, setText] = useState('')
  const [busy, run] = useBusy()
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ id: string; leftover: number; from: number; cut: number } | null>(null)

  const final = numIn(text, 'mm') ?? NaN
  const valid = text.trim() !== '' && Number.isFinite(final) && final > 0 && piece != null && final <= piece.length
  const leftover = piece && valid ? Math.max(0, Math.round((piece.length - final - KERF) * 10) / 10) : null

  const close = () => {
    setText('')
    setError(null)
    setDone(null)
    onClose()
  }

  const submit = () =>
    run(async () => {
      if (!piece || !valid || !userId || !name) return
      setError(null)
      const res = await cutPiece(piece, final, { userId, name })
      if (res.error) return setError(res.error)
      const [before, after, who] = [piece, res.piece!, { userId, name }]
      upsertLocal(after)
      setDone({ id: after.id, leftover: res.leftover!, from: before.length, cut: final })
      // The wrong length typed: the piece goes back to how it was, reservation and all.
      toast(`${after.id} cut`, {
        undo: async () => {
          const back = await putBack(before, after, who)
          if (back.error) return toast(back.error)
          upsertLocal(back.piece!)
          if (back.gone) reload()
          setDone(null)
          toast(`Not cut. ${back.piece!.id} is ${back.piece!.length} mm again.`)
        },
      })
    })

  return (
    <Sheet open={!!piece} onClose={close} title={done ? `${done.id} is cut` : piece ? `Cut ${piece.id}` : ''}>
      {done ? (
        <div className="form">
          {done.leftover > 0 ? (
            <>
              <CutScene from={done.from} cut={done.cut} left={done.leftover} />
              <p>Cross out the old length and write this on the piece:</p>
              <p className="cut__big num">
                {done.id} · {done.leftover} mm
              </p>
              <p className="soft small">It's back in stock as Available.</p>
            </>
          ) : (
            <p>Nothing left over, so {done.id} is marked used.</p>
          )}
          <button type="button" className="q-btn q-btn--main q-btn--wide" onClick={close}>
            Done
          </button>
        </div>
      ) : (
        piece && (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <p className="soft num">
              {sizeLabel(piece)} · {piece.length} mm{piece.reserved_for ? ` · for ${piece.reserved_for}` : ''}
            </p>
            {(piece.qty ?? 1) > 1 && <p className="soft small">One of the {piece.qty} comes off the stack and gets its own ID.</p>}
            <label className="ctl">
              <span className="ctl__name">Final length from the drawing (mm)</span>
              <UnitInput
                unit="mm"
                value={text}
                onChange={setText}
                placeholder={piece.planned_length ? `Planned ${piece.planned_length}` : undefined}
                data-autofocus
              />
            </label>
            <p className="soft small">
              {leftover == null
                ? `${KERF} mm is taken off for the saw cut.`
                : leftover > 0
                  ? `${leftover} mm goes back to stock${(piece.qty ?? 1) > 1 ? '' : ` as ${piece.id}`} (after ${KERF} mm for the saw cut).`
                  : 'Nothing left over, so the piece is marked used.'}
            </p>
            {text.trim() !== '' && !valid && <p className="error">That's longer than the piece.</p>}
            {error && <p className="error">{error}</p>}
            <button type="submit" className="q-btn q-btn--main q-btn--wide" disabled={busy || !valid}>
              {busy ? 'Saving' : 'Cut it'}
            </button>
          </form>
        )
      )}
    </Sheet>
  )
}
