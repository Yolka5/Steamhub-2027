import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { SolidView, openSolid } from '../components/Solid'
import { pieceIn3d } from '../components/stock3d'
import { Gone } from '../components/Gone'
import { CutSheet } from '../components/CutSheet'
import { Icon } from '../components/Icon'
import { Photo, StatusTag } from '../components/PieceCard'
import { PieceEditor } from '../components/PieceEditor'
import { ReserveSheet } from '../components/ReserveSheet'
import { Copy, useBusy, useToast } from '../components/ui'
import { markUsed, putBack, releasePiece, reservePiece, updatePiece, uploadPhoto } from '../lib/actions'
import { useAuth } from '../lib/auth'
import { KINDS, area, sizeLabel, weight } from '../lib/stock'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import { Select } from '../components/Select'
import { Working } from '../components/Working'
import { StockRender } from '../components/StockRender'
import { weightWorking } from '../lib/workings'

interface Event {
  id: number
  action: string
  by_name: string | null
  at: string
  details: Record<string, unknown> | null
}

const WORDS: Record<string, string> = {
  added: 'Added',
  reserved: 'Reserved',
  released: 'Released',
  used: 'Marked used',
  edited: 'Edited',
  cut: 'Cut',
  split: 'Taken off a stack',
  photo_copied: 'Photo copied from Drive',
  undone: 'Undone',
}

export default function PiecePage() {
  const { id = '' } = useParams()
  const { byId, densities, locations, loading, upsertLocal, reload } = useStore()
  const navigate = useNavigate()
  const { userId, name } = useAuth()
  const toast = useToast()
  const piece = byId(id.toUpperCase())
  const [reserving, setReserving] = useState(false)
  const [changing, setChanging] = useState(false)
  const [cutting, setCutting] = useState(false)
  const [events, setEvents] = useState<Event[]>([])
  const [editing, setEditing] = useState(false)
  const [busy, guard] = useBusy()

  useEffect(() => {
    supabase
      .from('piece_events')
      .select('id, action, by_name, at, details')
      .eq('piece_id', id.toUpperCase())
      .order('at', { ascending: false })
      .limit(20)
      .then(({ data }) => setEvents((data as Event[]) ?? []))
  }, [id, piece?.updated_at])

  if (!piece && loading) return <div className="page page--narrow"><p className="soft">Loading</p></div>
  if (!piece)
    return (
      <Gone to="/stock" label="Stock">
        There's no piece called {id} in Stock. It may have been used up or deleted.
      </Gone>
    )

  const who = userId && name ? { userId, name } : null
  const grams = weight(piece, densities)
  const gPerM = area(piece) && piece.material ? (area(piece)! * (densities.get(piece.material) ?? 0)) : null

  const run = (fn: () => Promise<{ piece?: typeof piece; error?: string }>, done: string, undo?: () => void) =>
    guard(async () => {
      const res = await fn()
      if (res.error) return toast(res.error)
      if (res.piece) upsertLocal(res.piece)
      toast(done, { undo })
    })

  /** Release by mistake: put the same reservation back. */
  const release = () => {
    if (!who) return
    const before = piece
    run(
      () => releasePiece(piece.id, who),
      'Released',
      () =>
        run(
          () => reservePiece(before.id, who, before.reserved_for ?? '', before.planned_length, before.subsystem_id ?? null),
          `${before.id} reserved again`,
        ),
    )
  }

  /** One off a stack gets its own ID, so say which one to take. */
  const used = () =>
    who &&
    guard(async () => {
      const before = piece
      const res = await markUsed(before.id, who)
      if (res.error) return toast(res.error)
      const after = res.piece!
      upsertLocal(after)
      if (after.id !== before.id) reload()
      toast(after.id === before.id ? `${after.id} marked used` : `One off the stack marked used, as ${after.id}`, {
        undo: async () => {
          const back = await putBack(before, after, who)
          if (back.error) return toast(back.error)
          upsertLocal(back.piece!)
          if (back.gone) reload()
          toast('Back as it was')
        },
      })
    })

  const setPhoto = (url: string | null, done: string) => {
    const was = piece.photo_url
    if (who) run(() => updatePiece(piece.id, { photo_url: url }, who), done, url ? undefined : () => setPhoto(was, 'Photo back'))
  }

  return (
    <div className="page page--narrow">
      <div className="piece">
        <div className="piece__info">
          <div className="card__top">
            <h1 className="piece__id num">
              <Copy value={piece.id} />
            </h1>
            <StatusTag piece={piece} />
          </div>
          <p className="piece__size num">
            {KINDS[piece.kind].label} <Copy value={sizeLabel(piece)} />
          </p>
          <p className="piece__len">
            <Copy value={piece.length}>
              <span className="card__mm">{piece.length}</span> mm
            </Copy>
            {(piece.qty ?? 1) > 1 && <span className="card__qty num"> × {piece.qty} pieces</span>}
          </p>
          {(piece.qty ?? 1) > 1 && piece.status === 'available' && (
            <p className="soft small">A stack of {piece.qty} the same. Reserving, cutting or using one takes it off and gives it its own ID.</p>
          )}
          <div className="piece__actions">
            {piece.status === 'available' && (
              <button type="button" className="q-btn q-btn--main" onClick={() => setReserving(true)}>
                Reserve
              </button>
            )}
            {piece.status !== 'used' && who && (
              <button type="button" className={`q-btn${piece.status === 'reserved' ? ' q-btn--main' : ''}`} onClick={() => setCutting(true)}>
                Cut
              </button>
            )}
            {piece.status === 'reserved' && who && (
              <button type="button" className="q-btn" onClick={release}>
                Release
              </button>
            )}
            {piece.status !== 'used' && who && (
              <button type="button" className="q-btn" onClick={used}>
                Mark used
              </button>
            )}
            {piece.status === 'used' && who && (
              <button type="button" className="q-btn" disabled={busy} onClick={() => run(() => releasePiece(piece.id, who), 'Back in stock')}>
                Back in stock
              </button>
            )}
            {who && (
              <>
                <label className="q-btn">
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    hidden
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (!file) return
                      const notes = piece.notes && /reshoot|blurry|no photo/i.test(piece.notes) ? null : piece.notes
                      run(async () => {
                        const up = await uploadPhoto(piece.id, file).catch((err) => ({ url: undefined, error: err instanceof Error ? err.message : "That photo couldn't be read" }))
                        if (up.error || !up.url) return { error: up.error ?? 'Upload failed' }
                        return updatePiece(piece.id, { photo_url: up.url, notes }, who)
                      }, 'Photo saved')
                    }}
                  />
                  <Icon name="camera" size={18} /> {piece.photo_url ? 'New photo' : 'Add photo'}
                </label>
                {piece.photo_url && (
                  <button type="button" className="q-btn" onClick={() => setPhoto(null, 'Photo removed')}>
                    Remove photo
                  </button>
                )}
                <button type="button" className="q-btn" onClick={() => navigate(`/stock/add?like=${piece.id}`)}>
                  Add another like this
                </button>
                <button type="button" className="q-btn" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>
                  Edit details
                </button>
              </>
            )}
          </div>


          <dl className="facts num">
            <dt>Material</dt>
            <dd>{piece.material ?? 'Unknown'}</dd>
            {piece.wall != null && (
              <>
                <dt>{piece.kind === 'angle' || piece.kind === 'flat' ? 'Thickness' : 'Wall'}</dt>
                <dd>{piece.wall} mm</dd>
              </>
            )}
            <dt>Weight</dt>
            <dd>
              {grams ? `${Math.round(grams)} g (${Math.round(gPerM!)} g/m)` : 'Unknown material'}
              {grams && (piece.qty ?? 1) > 1 ? `, ${(grams * piece.qty / 1000).toFixed(2)} kg for all ${piece.qty}` : ''}
            </dd>
            <dt>Location</dt>
            <dd>
              <Select
                className="field--inline"
                label="Location"
                value={piece.location ?? ''}
                onChange={(v) => who && run(() => updatePiece(piece.id, { location: v || null }, who), 'Location saved')}
                options={[{ value: '', label: 'Not set' }, ...locations.map((l) => ({ value: l, label: l }))]}
              />
            </dd>
            {piece.status === 'reserved' && (
              <>
                <dt>Reserved by</dt>
                <dd>
                  {piece.reserved_by_name}{' '}
                  <button type="button" className="text-btn" onClick={() => setChanging(true)}>
                    Edit reservation
                  </button>
                </dd>
                {piece.reserved_for && (
                  <>
                    <dt>For</dt>
                    <dd>{piece.reserved_for}</dd>
                  </>
                )}
                {piece.planned_length && (
                  <>
                    <dt>Planned length</dt>
                    <dd>{piece.planned_length} mm</dd>
                  </>
                )}
              </>
            )}
            {piece.notes && (
              <>
                <dt>Note</dt>
                <dd>{piece.notes}</dd>
              </>
            )}
          </dl>
          <Working id="piece-weight" title="How the weight is worked out" lines={weightWorking(piece, densities)} />

          {editing && who && <PieceEditor piece={piece} who={who} onDone={() => setEditing(false)} />}
        </div>
        {/* What it looks like comes after what you came to do: reserve, cut, release. */}
        <div className="piece__pics">
          <div className="piece__visual">
            <StockRender piece={piece} />
          </div>
          {piece.kind !== 'other' && <SolidView part={pieceIn3d(piece)} onExpand={() => openSolid(pieceIn3d(piece))} />}
          {/* Photos are optional: no empty "No photo yet" box when there isn't one. */}
          {piece.photo_url && <Photo piece={piece} width={1200} className="piece__photo" />}
        </div>
      </div>

      {events.length > 0 && (
        <section className="section">
          <h2 className="section__title">History</h2>
          <ul className="rows">
            {events.map((e) => (
              <li key={e.id} className="row">
                <span>{WORDS[e.action] ?? e.action}</span>
                <span className="soft">
                  {e.by_name}
                  {e.action === 'reserved' && e.details?.for ? ` for ${e.details.for}` : ''}
                  {e.action === 'split' && e.details?.from ? ` from ${e.details.from}` : ''}
                  {e.action === 'cut' && e.details ? ` ${e.details.final} mm${e.details.for ? ` for ${e.details.for}` : ''}, ${e.details.leftover} mm left` : ''}
                </span>
                <span className="soft num row__end">{new Date(e.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ReserveSheet piece={reserving ? piece : null} plannedLength={null} onClose={() => setReserving(false)} />
      {changing && <ReserveSheet edit piece={piece} plannedLength={piece.planned_length} onClose={() => setChanging(false)} />}
      <CutSheet piece={cutting ? piece : null} onClose={() => setCutting(false)} />
    </div>
  )
}
