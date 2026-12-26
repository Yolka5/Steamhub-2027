import { useCallback, useRef, useState } from 'react'
import { ltr } from '../lib/i18n'
import { PartThumb } from './PartThumb'
import { useWho } from '../lib/auth'
import { plateThickness, updatePart, type Part } from '../lib/mfg'
import { cutFromPlate, fitGroups, leftText, plateArea, plateMaterialOf, platesAt, plateRow, tText, type Plate, type PlateState } from '../lib/plates'
import { supabase } from '../lib/supabase'
import { Sheet, useToast } from './ui'

// CNC parts and plates. Start asks which plate goes on the machine, so the right one is checked
// before cutting, and the part remembers it. Done then only asks whether that plate is used up.
// A part started without a plate (nothing in stock fit, or "Not from these") gets the old question
// at Done: which plate was it cut from, and what's left of it.

type Ask =
  | { kind: 'start'; part: Part; fits: { plate: Plate; n: number }[] }
  | { kind: 'which'; part: Part; fits: { plate: Plate; n: number }[] }
  | { kind: 'left'; part: Part; plate: Plate }

const plateWord = (pl: Plate) => pl.code ?? `Plate ${pl.length} × ${pl.width}`

async function fitsFor(part: Part) {
  const size = part.size.map(Number)
  return fitGroups(await platesAt(plateThickness(size)), size, plateMaterialOf(part.material))
}

export function usePlateAsk() {
  const who = useWho()
  const toast = useToast()
  const [asking, setAsking] = useState<Ask | null>(null)
  const [busy, setBusy] = useState(false)
  const onPart = useRef<((p: Part) => void) | null>(null)
  // Start waits on the answer: a plate, undefined to start without one, null to not start.
  const answer = useRef<((p: Plate | undefined | null) => void) | null>(null)

  /**
   * Before Start on a CNC part: which plate goes on the machine? Resolves with the plate, with
   * undefined to start without one (nothing fits, or not from these), or null when the sheet was
   * closed, which means don't start.
   */
  const choose = useCallback(async (part: Part): Promise<Plate | undefined | null> => {
    if (part.machine !== 'CNC' || !part.size?.length) return undefined
    if (part.plate_id) {
      // Already picked (started before, or cut from a nest): keep it unless it's gone.
      const { data } = await supabase.from('plates').select('state').eq('id', part.plate_id).maybeSingle()
      if (data && data.state !== 'gone') return undefined
    }
    const fits = await fitsFor(part)
    if (!fits.length) return undefined
    return new Promise((resolve) => {
      answer.current = resolve
      setAsking({ kind: 'start', part, fits })
    })
  }, [])

  /** After Start: the part remembers the plate it's being cut from. */
  const link = useCallback(
    async (part: Part, plate: Plate | undefined | null, put?: (p: Part) => void) => {
      if (!plate) return
      const r = await updatePart(part.id, { plate_id: plate.id })
      if (r.error) return toast(`Started, but the plate wasn't saved: ${r.error}`)
      if (r.data) put?.(r.data)
    },
    [toast],
  )

  /** Call after a part is saved as done. `put` gets the part once it remembers its plate. */
  const after = useCallback(async (part: Part, put?: (p: Part) => void) => {
    if (part.machine !== 'CNC' || part.status !== 'done' || !part.size?.length) return
    onPart.current = put ?? null
    if (part.plate_id) {
      const { data } = await supabase.from('plates').select('*').eq('id', part.plate_id).maybeSingle()
      if (!data || data.state === 'gone') return
      setAsking({ kind: 'left', part, plate: plateRow(data as Plate) })
      return
    }
    const fits = await fitsFor(part)
    if (!fits.length) return
    setAsking({ kind: 'which', part, fits })
  }, [])

  const close = () => {
    // Closing the Start question means don't start.
    if (asking?.kind === 'start') answer.current?.(null)
    answer.current = null
    setAsking(null)
    setBusy(false)
  }

  const startWith = (plate: Plate | undefined) => {
    answer.current?.(plate)
    answer.current = null
    setAsking(null)
  }

  const mark = async (plate: Plate, state: PlateState) => {
    if (!asking || asking.kind === 'start' || !who || busy) return
    setBusy(true)
    const res = await cutFromPlate(asking.part, plate, state, who)
    setAsking(null)
    setBusy(false)
    if (res.error) return toast(res.error)
    if (res.part) onPart.current?.(res.part)
    const put = onPart.current
    toast(state === 'gone' ? `${plateWord(plate)} marked gone` : `${plateWord(plate)} marked partly used`, {
      undo: async () => {
        const back = await res.undo!()
        if (back) put?.(back)
      },
    })
  }

  const rowText = (pl: Plate, n: number) => (
    <span className="num">
      <strong>
        {pl.code ? `${pl.code} · ` : ''}
        {ltr(`${pl.length} × ${pl.width}`)}
      </strong>{' '}
      <span className="soft">
        {pl.state === 'partly_used' ? (leftText(pl) ? `partly used, ${leftText(pl)}` : 'partly used') : `${plateArea(pl).toFixed(2)} m²`}
        {n > 1 ? ` · ${n} like it` : ''}
      </span>
    </span>
  )

  const t = asking ? tText(plateThickness(asking.part.size.map(Number))) : ''
  const title = !asking
    ? ''
    : asking.kind === 'start'
      ? `Which plate are you cutting ${asking.part.part_no} from?`
      : asking.kind === 'left'
        ? `Is ${plateWord(asking.plate)} used up?`
        : `Which plate was ${asking.part.part_no} cut from?`

  const sheet = (
    <Sheet open={!!asking} onClose={close} title={title}>
      {asking?.kind === 'start' && (
        <div className="plate-ask">
          <div className="plate-ask__part">
            {asking.part.geometry_path && <PartThumb part={asking.part} still />}
            <p className="soft small num">Check it's this plate on the machine before you start. {t} mm plates that fit, partly used first.</p>
          </div>
          <ul className="plate-ask__list">
            {asking.fits.map(({ plate: pl, n }) => (
              <li key={pl.id} className="stock-pick__row plate-ask__row">
                {pl.photo_url && <img className="plate-ask__photo" src={pl.photo_url} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = 'none')} />}
                {rowText(pl, n)}
                <span className="stock-pick__btns">
                  <button type="button" className="q-btn q-btn--small" onClick={() => startWith(pl)}>
                    This one
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <button type="button" className="q-btn plate-ask__skip" onClick={() => startWith(undefined)}>
            Not from these, start anyway
          </button>
        </div>
      )}
      {asking?.kind === 'left' && (
        <div className="plate-ask">
          <p className="soft small num">
            {asking.part.part_no} was cut from {plateWord(asking.plate)} ({ltr(`${asking.plate.length} × ${asking.plate.width}`)}). Tap what's left of it, so Plates stays right.
          </p>
          <div className="plate-ask__end">
            <button type="button" className="q-btn" onClick={() => mark(asking.plate, 'partly_used')}>
              No, some is left
            </button>
            <button type="button" className="q-btn" onClick={() => mark(asking.plate, 'gone')}>
              Yes, used up
            </button>
          </div>
        </div>
      )}
      {asking?.kind === 'which' && (
        <div className="plate-ask">
          <p className="soft small num">{t} mm plates that fit, partly used first. Tap what's left of it, so Plates stays right.</p>
          <ul className="plate-ask__list">
            {asking.fits.map(({ plate: pl, n }) => (
              <li key={pl.id} className="stock-pick__row">
                {rowText(pl, n)}
                <span className="stock-pick__btns">
                  <button type="button" className="q-btn q-btn--small" onClick={() => mark(pl, 'partly_used')}>
                    Some left
                  </button>
                  <button type="button" className="q-btn q-btn--small" onClick={() => mark(pl, 'gone')}>
                    Used up
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <button type="button" className="q-btn plate-ask__skip" onClick={close}>
            Skip, not from these
          </button>
        </div>
      )}
    </Sheet>
  )

  return { choose, link, after, sheet }
}
