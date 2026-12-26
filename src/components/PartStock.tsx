import { useEffect, useMemo, useState } from 'react'
import { ltr } from '../lib/i18n'
import { Working } from './Working'
import { plateFitWorking } from '../lib/workings'
import { Link } from 'react-router-dom'
import { putBack, releasePiece, reservePiece } from '../lib/actions'
import { useWho } from '../lib/auth'
import { bentThickness, stockLength, updatePart, type Part, type Subsystem } from '../lib/mfg'
import { cutFromPlate, fitGroups, leftText, plateArea, plateMaterialOf, STATE_WORD, tText, usePlates, type PlateState } from '../lib/plates'
import { findMatches, sizeLabel, type Query } from '../lib/stock'
import { holdFor, stockQuery, takenIds, TOL } from '../lib/stockLinks'
import { useStore } from '../lib/store'
import { useBusy, useToast } from './ui'
import type { Piece } from '../lib/stock'

// Where a part's material comes from: plates that fit for CNC parts, tube, rod or hex stock for
// the rest. Reserving a stock piece ties it to the part; Done on the part cuts it (see PartPage).

export function PartStock({ part, sub, onPart }: { part: Part; sub: Subsystem; onPart: (p: Part) => void }) {
  if (part.status === 'cancelled' || part.machine === 'Bought' || part.machine === '3D print') return null
  return part.machine === 'CNC' ? <PlatePick part={part} onPart={onPart} /> : <BarPick part={part} sub={sub} onPart={onPart} />
}

function PlatePick({ part, onPart }: { part: Part; onPart: (p: Part) => void }) {
  const { plates, setPlates } = usePlates()
  const who = useWho()
  const toast = useToast()
  // A bent part's box is the bent shape: match on its sheet thickness and leave the size to the
  // maker, who knows the flat blank.
  const bent = bentThickness(part)
  const fits = useMemo(
    () => (bent ? fitGroups(plates, [bent, bent, bent], plateMaterialOf(part.material)) : fitGroups(plates, part.size.map(Number), plateMaterialOf(part.material))),
    [plates, part.size, part.material, bent],
  )
  const used = plates.find((p) => p.id === part.plate_id)
  const thick = bent ?? Math.round(Math.min(...part.size.map(Number)) * 100) / 100
  const [busy, run] = useBusy()
  const [changing, setChanging] = useState(false)

  /** The wrong plate was picked: only what the part remembers changes, no plate is marked. */
  const pick = (id: string | null, said: string) =>
    run(async () => {
      const before = part.plate_id
      const res = await updatePart(part.id, { plate_id: id })
      if (res.error) return toast(res.error)
      onPart(res.data!)
      setChanging(false)
      toast(said, {
        undo: async () => {
          const back = await updatePart(part.id, { plate_id: before })
          if (back.data) onPart(back.data)
          else toast(back.error ?? 'Not saved')
        },
      })
    })

  const cutFrom = (plateId: string, state: PlateState) =>
    run(async () => {
      const plate = plates.find((x) => x.id === plateId)
      if (!who || !plate) return
      const res = await cutFromPlate(part, plate, state, who)
      if (res.error) return toast(res.error)
      setPlates((cur) => cur.map((x) => (x.id === plateId ? { ...x, state } : x)))
      onPart(res.part!)
      toast(state === 'gone' ? 'Plate marked gone' : 'Plate marked partly used', {
        undo: async () => {
          const back = await res.undo!()
          setPlates((cur) => cur.map((x) => (x.id === plateId ? { ...x, state: plate.state } : x)))
          if (back) onPart(back)
        },
      })
    })

  return (
    <section className="stock-pick">
      <h3>Plate</h3>
      {used ? (
        <div className="stock-pick__row">
          <span className="num">
            <strong>
              {used.code ? `${used.code} · ` : ''}
              {ltr(`${used.length} × ${used.width}`)}
            </strong>{' '}
            <span className="soft">
              {tText(used.thickness)} mm, {STATE_WORD[used.state].toLowerCase()}
            </span>
          </span>
          {used.state !== 'gone' && (
            <button type="button" className="q-btn q-btn--small" disabled={busy} onClick={() => cutFrom(used.id, 'gone')}>
              Used it up
            </button>
          )}
          <button type="button" className="q-btn q-btn--small" aria-expanded={changing} onClick={() => setChanging(!changing)}>
            {changing ? 'Keep it' : 'Change plate'}
          </button>
        </div>
      ) : fits.length === 0 ? (
        <p className="soft small num">
          No {tText(thick)} mm plate that fits. <Link to="/stock/plates">See plates</Link>
        </p>
      ) : (
        <>
          <p className="soft small num">
            {bent ? `Bent part: ${tText(thick)} mm plates, partly used first. Pick one big enough for the flat shape, then tap what's left after you cut.` : `${tText(thick)} mm plates that fit, partly used first. Tap what's left after you cut.`}
          </p>
          {fits.map(({ plate: pl, n }) => (
            <div key={pl.id} className="stock-pick__row">
              <span className="num">
                <strong>
                  {pl.code ? `${pl.code} · ` : ''}
                  {ltr(`${pl.length} × ${pl.width}`)}
                </strong>{' '}
                <span className="soft">
                  {pl.state === 'partly_used' ? (leftText(pl) ? `partly used, ${leftText(pl)}` : 'partly used, may have enough') : `${plateArea(pl).toFixed(2)} m²`}
                  {n > 1 ? ` · ${n} like it` : ''}
                </span>
              </span>
              <span className="stock-pick__btns">
                <button type="button" className="q-btn q-btn--small" disabled={busy} onClick={() => cutFrom(pl.id, 'partly_used')}>
                  Some left
                </button>
                <button type="button" className="q-btn q-btn--small" disabled={busy} onClick={() => cutFrom(pl.id, 'gone')}>
                  Used up
                </button>
              </span>
            </div>
          ))}
        </>
      )}
      {used && changing && (
        <>
          {fits
            .filter((x) => x.plate.id !== used.id)
            .map(({ plate: pl }) => (
              <div key={pl.id} className="stock-pick__row">
                <span className="num">
                  <strong>
                    {pl.code ? `${pl.code} · ` : ''}
                    {ltr(`${pl.length} × ${pl.width}`)}
                  </strong>{' '}
                  <span className="soft">{STATE_WORD[pl.state].toLowerCase()}</span>
                </span>
                <button type="button" className="q-btn q-btn--small" disabled={busy} onClick={() => pick(pl.id, `Cut from ${pl.code ?? `${pl.length} × ${pl.width}`}`)}>
                  This one
                </button>
              </div>
            ))}
          <button type="button" className="text-btn" onClick={() => pick(null, 'No plate picked')}>
            None of these
          </button>
          <p className="soft small">If the first plate was marked partly used by mistake, fix that in Plates.</p>
        </>
      )}
      {!used && <Working id="plate-fit" title="How plates are picked" lines={plateFitWorking(part.size.map(Number))} />}
    </section>
  )
}

function BarPick({ part, sub, onPart }: { part: Part; sub: Subsystem; onPart: (p: Part) => void }) {
  const { pieces, byId, upsertLocal, removeLocal } = useStore()
  const [changing, setChanging] = useState(false)
  const who = useWho()
  const toast = useToast()
  const [q, setQ] = useState<Query | null | undefined>(undefined)
  useEffect(() => {
    let stop = false
    stockQuery(part).then((r) => !stop && setQ(r))
    return () => {
      stop = true
    }
  }, [part])

  const held = part.piece_id ? byId(part.piece_id) : undefined
  const matches = useMemo(() => (q ? findMatches(pieces, q, TOL(q)).slice(0, 4) : []), [pieces, q])
  // Already reserved for this subsystem, and no other part is cut from it
  const [taken, setTaken] = useState<Set<string> | null>(null)
  const reserved = useMemo(() => (q ? pieces.filter((p) => p.id !== part.piece_id && holdFor(p, part, q)) : []), [pieces, q, part])
  const ask = reserved.map((p) => p.id).join()
  useEffect(() => {
    if (!ask) return
    let stop = false
    takenIds(ask.split(',')).then((t) => !stop && setTaken(t))
    return () => {
      stop = true
    }
  }, [ask])
  const waiting = taken ? reserved.filter((p) => !taken.has(p.id)).slice(0, 4) : []
  const [busy, run] = useBusy()
  if (q === undefined || (q === null && !held)) return null
  const need = stockLength(part)

  // Only a piece still held for this subsystem goes back on the shelf; someone else's stays theirs.
  const ours = held?.status === 'reserved' && (!held.subsystem_id || held.subsystem_id === part.subsystem_id)

  const back = async (was: Piece | undefined, freed: Piece | undefined, taken?: Piece, from?: Piece) => {
    if (!who) return
    if (taken) {
      // One taken off a stack goes back on it.
      const r = from ? await putBack(from, taken, who) : await releasePiece(taken.id, who)
      if (r.error) return toast(r.error)
      if ('gone' in r && r.gone) removeLocal(r.gone)
      if (r.piece) upsertLocal(r.piece)
    }
    if (was && freed) {
      const r = await putBack(was, freed, who)
      if (r.error) return toast(r.error)
      if (r.piece) upsertLocal(r.piece)
    }
    const p = await updatePart(part.id, { piece_id: part.piece_id })
    if (p.data) onPart(p.data)
    toast(p.error ?? 'Back as it was')
  }
  const free = async () => {
    if (!who || !held || !ours) return undefined
    const r = await releasePiece(held.id, who)
    if (r.error) toast(r.error)
    if (r.piece) upsertLocal(r.piece)
    return r.piece
  }

  const reserve = (id: string) =>
    run(async () => {
      if (!who) return
      const from = byId(id)
      // The new one first: if someone just took it, the part keeps the piece it had.
      const res = await reservePiece(id, who, `${sub.number} ${sub.name}`, need, sub.id)
      if (res.error) return toast(res.error)
      upsertLocal(res.piece!)
      const got = res.piece!.id
      const r2 = await updatePart(part.id, { piece_id: got })
      if (r2.error) return toast(r2.error)
      const freed = await free()
      setChanging(false)
      onPart(r2.data!)
      toast(`${got} reserved. It gets cut when the part is done.`, { undo: () => back(held, freed, res.piece!, from) })
    })
  /** A piece the subsystem already holds: only the part changes. */
  const use = (id: string) =>
    run(async () => {
      const before = part.piece_id
      const r = await updatePart(part.id, { piece_id: id })
      if (r.error) return toast(r.error)
      setChanging(false)
      onPart(r.data!)
      toast(`Cut from ${id} when the part is done`, {
        undo: async () => {
          const p = await updatePart(part.id, { piece_id: before })
          if (p.data) onPart(p.data)
          toast(p.error ?? 'Back as it was')
        },
      })
    })
  const remove = () =>
    run(async () => {
      const r = await updatePart(part.id, { piece_id: null })
      if (r.error) return toast(r.error)
      const freed = await free()
      onPart(r.data!)
      toast(freed ? `${freed.id} is free again` : 'Taken off this part', { undo: () => back(held, freed) })
    })
  const open = part.status !== 'done'

  return (
    <section className="stock-pick">
      <h3>Stock</h3>
      {held ? (
        <div className="stock-pick__row">
          <span className="num">
            <Link to={`/stock/${held.id}`}>
              <strong>{held.id}</strong>
            </Link>{' '}
            <span className="soft">
              {sizeLabel(held)}, {held.length} mm{held.location ? `, ${held.location}` : ''}
            </span>
          </span>
          <span className="soft small">
            {!ours && held.status === 'reserved' ? 'Reserved for something else now' : held.status === 'reserved' && held.length < need ? `Too short: this needs ${need} mm` : held.status === 'reserved' ? `Cut ${need} mm when done` : held.status === 'used' ? 'Used' : 'Back in stock'}
          </span>
          {open && (
            <span className="stock-pick__btns">
              {matches.length + waiting.length > 0 && (
                <button type="button" className="q-btn q-btn--small" aria-expanded={changing} onClick={() => setChanging(!changing)}>
                  {changing ? 'Keep it' : 'Change'}
                </button>
              )}
              <button type="button" className="q-btn q-btn--small" disabled={busy} onClick={remove}>
                Remove
              </button>
            </span>
          )}
        </div>
      ) : null}
      {held && !(open && changing) ? null : matches.length + waiting.length === 0 ? (
        <p className="soft small num">
          No stock this size, {need} mm or longer. <Link to="/stock">Search stock</Link>
        </p>
      ) : (
        <>
          <p className="soft small num">
            Needs {need} mm{part.qty > 1 ? ` for all ${part.qty}` : ''}. Least waste first.
          </p>
          {waiting.map((p) => (
            <div key={p.id} className="stock-pick__row">
              <span className="num">
                <Link to={`/stock/${p.id}`}>
                  <strong>{p.id}</strong>
                </Link>{' '}
                <span className="soft">
                  {sizeLabel(p)}{p.material ? `, ${p.material}` : ''}, {p.length} mm, already reserved for this subsystem
                </span>
              </span>
              <button type="button" className="q-btn q-btn--small" disabled={busy} onClick={() => use(p.id)}>
                Use this one
              </button>
            </div>
          ))}
          {matches.map((m) => (
            <div key={m.piece.id} className="stock-pick__row">
              <span className="num">
                <Link to={`/stock/${m.piece.id}`}>
                  <strong>{m.piece.id}</strong>
                </Link>{' '}
                <span className="soft">
                  {sizeLabel(m.piece)}, {m.piece.length} mm{m.piece.location ? `, ${m.piece.location}` : ''}
                </span>
              </span>
              <button type="button" className="q-btn q-btn--small" disabled={busy} onClick={() => reserve(m.piece.id)}>
                Reserve
              </button>
            </div>
          ))}
        </>
      )}
    </section>
  )
}
