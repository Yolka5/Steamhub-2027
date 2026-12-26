import { useState } from 'react'
import { cutPiece, putBack } from '../lib/actions'
import { useWho } from '../lib/auth'
import { doneWithNote, partName, restoreParts, setStatus, stockLength, type Part } from '../lib/mfg'
import type { Piece } from '../lib/stock'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import { CutScene } from '../lab/CutScene'
import { Sheet, useBusy, useToast } from './ui'

// Done, wherever it's tapped: the workshop list, the board, the map, a person's list or the part's
// own page. It saves the part, cuts the stock that was reserved for it, and what's left goes back on
// the rack: the sheet says what to write on the piece.

interface Cut {
  part: Part
  id: string
  left: number
  /** The piece's length before, and the part's, in mm. */
  from: number
  cut: number
  undo: () => Promise<void>
}

type Put = (p: Part) => void

export function useFinish() {
  const who = useWho()
  const toast = useToast()
  const { byId, upsertLocal, removeLocal } = useStore()
  const [cut, setCut] = useState<Cut | null>(null)
  const [busy, run] = useBusy()

  /** The saved part, or null when it didn't save. With a note it's "Done, with a note". */
  const finish = async (part: Part, put: Put, note?: string): Promise<Part | null> => {
    if (!who) return null
    const res = note ? await doneWithNote(part, note, who) : await setStatus(part, 'done', who)
    if (res.error || !res.data) {
      toast(res.error ?? 'Not saved')
      return null
    }
    const after = res.data
    put(after)

    // Cut only once the part is saved as done, so a failed or repeated tap never cuts the stock.
    let was: Piece | undefined
    let now: Piece | undefined
    let left = 0
    let trouble = ''
    if (part.piece_id) {
      was = byId(part.piece_id) ?? ((await supabase.from('pieces').select('*').eq('id', part.piece_id).maybeSingle()).data as Piece | null) ?? undefined
      if (was?.status === 'reserved' && was.subsystem_id && was.subsystem_id !== part.subsystem_id) trouble = `${was.id} is reserved for something else now, so it wasn't cut.`
      else if (was?.status === 'reserved') {
        const c = await cutPiece(was, stockLength(part), who)
        if (c.error || !c.piece) trouble = `${was.id} wasn't cut: ${c.error}`
        else {
          now = c.piece
          left = c.leftover ?? 0
          upsertLocal(now)
        }
      }
    }

    const undo = async () => {
      const back = await restoreParts([part], ['status', 'maker_id', 'maker_name', 'made_differently', 'clearance_at'], who)
      if (back.data?.[0]) put(back.data[0])
      if (back.error) return toast(back.error)
      if (was && now) {
        const p = await putBack(was, now, who)
        if (p.error) return toast(p.error)
        if (p.gone) removeLocal(p.gone)
        if (p.piece) upsertLocal(p.piece)
      }
      toast(`${part.part_no} is back as it was`)
    }
    const name = `${part.part_no} ${partName(part)}`
    if (now && left > 0) setCut({ part: after, id: now.id, left, from: was!.length, cut: stockLength(part), undo })
    else if (trouble) toast(`${name} done. ${trouble}`)
    else if (after.clearance_at) toast(`${name} is made. The CAD changed on the way, so it waits for the CAD lead.`, { undo })
    else toast(now ? `${name} done. ${now.id} is used up.` : note ? `${name} done, note sent` : `${name} done`, { undo })
    return after
  }

  const sheet = (
    <Sheet open={!!cut} onClose={() => setCut(null)} title={cut ? `${cut.part.part_no} done` : ''}>
      {cut && (
        <div className="form">
          <CutScene from={cut.from} cut={cut.cut} left={cut.left} wait={350} />
          <div className="written">
            <span className="soft">{cut.id} goes back on the rack. Write on the piece:</span>
            <span className="written__id num">
              {cut.id} · {cut.left} mm
            </span>
          </div>
          <button type="button" className="q-btn q-btn--main q-btn--wide" onClick={() => setCut(null)}>
            Written
          </button>
          <button
            type="button"
            className="text-btn"
            onClick={() =>
              run(async () => {
                await cut.undo()
                setCut(null)
              })
            }
          >
            {busy ? 'Putting it back' : 'Undo, it isn’t cut yet'}
          </button>
        </div>
      )}
    </Sheet>
  )
  return { finish, sheet }
}
