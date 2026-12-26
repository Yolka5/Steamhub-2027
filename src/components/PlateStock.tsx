import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { ltr } from '../lib/i18n'
import { Link } from 'react-router-dom'
import { SolidView } from './Solid'
import { pieceIn3d } from './stock3d'
import { Icon } from './Icon'
import { LeftKindPick, LeftPieces, PlateLeftForm, PlateShape } from './PlateLeft'
import { StockRender } from './StockRender'
import type { Piece } from '../lib/stock'
import { Select } from './Select'
import { LoadError, Sheet, useToast } from './ui'
import { uploadPhoto } from '../lib/actions'
import { useWho } from '../lib/auth'
import { deleteLater } from '../lib/later'
import { ago } from '../lib/mfg'
import { placeTyped, startPieces, typedProblem, type LeftKind, type TypedPiece } from '../lib/plateShape'
import { useStore } from '../lib/store'
import {
  addPlate,
  deletePlate,
  editPlate,
  normalCode,
  renamePlate,
  swapPlateCodes,
  localNextCode,
  MATERIALS,
  plateArea,
  leftText,
  plateAreaLeft,
  plateHolds,
  setPlatePhoto,
  spotsOutside,
  setPlateState,
  STATE_WORD,
  tText,
  usePlates,
  type Plate,
  type PlateState,
} from '../lib/plates'
import { Indicator } from './Indicator'

// CNC plates, shared by the Plates page and Stock's Plates button: the same plates, the same rows,
// the same Add plate form. A plate lives once, in the plates table, with the number written on it.

const STATES: PlateState[] = ['available', 'partly_used', 'gone']

/** A plate drawn the way Stock draws flat stock: its width and thickness, run out to its length. */
const asPiece = (p: Plate) =>
  ({ id: p.code ?? 'Plate', kind: 'flat', material: p.material, a: p.width, b: null, wall: p.thickness, inner_d: null, length: p.length }) as unknown as Piece

/** Plate rows: photo, number and size, and Available / Partly used / Gone. A tap opens the plate. */
export function PlateRows({ list, setPlates }: { list: Plate[]; setPlates: Dispatch<SetStateAction<Plate[]>> }) {
  const who = useWho()
  const toast = useToast()
  const [viewing, setViewing] = useState<Plate | null>(null)

  const shoot = async (p: Plate, file: File | undefined) => {
    if (!file || !who) return
    toast('Uploading photo')
    const res = await setPlatePhoto(p.id, file, who)
    if (res.error) return toast(`Photo failed: ${res.error}`)
    setPlates((cur) => cur.map((x) => (x.id === p.id ? { ...x, photo_url: res.data!.photo_url } : x)))
    toast('Photo saved')
  }

  const change = async (p: Plate, state: PlateState) => {
    if (!who || p.state === state) return
    const res = await setPlateState(p.id, state, who)
    if (res.error) return toast(res.error)
    setPlates((cur) => cur.map((x) => (x.id === p.id ? { ...res.data!, thickness: x.thickness, length: x.length, width: x.width } : x)))
    // A plate marked Gone leaves the list, so a slip needs a way back.
    toast(`${p.code ?? `${Number(p.length)} × ${Number(p.width)}`} marked ${STATE_WORD[state].toLowerCase()}`, { undo: () => change({ ...p, state }, p.state) })
  }

  return (
    <>
          <ul className="rows">
            {list.map((p) => (
              <li key={p.id} className="row plate-row" data-state={p.state}>
                <button type="button" className="bearing-row__render" aria-label={`Open ${p.code ?? 'plate'}`} onClick={() => setViewing(p)}>
                  {p.used.length ? <PlateShape plate={p} /> : <StockRender piece={asPiece(p)} />}
                </button>
                {p.photo_url ? (
                  <button type="button" className="plate-row__photo" aria-label="See photo" onClick={() => setViewing(p)}>
                    <img src={p.photo_url} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                  </button>
                ) : (
                  <label className="plate-row__photo plate-row__photo--add" aria-label="Take a photo">
                    <input type="file" accept="image/*" capture="environment" onChange={(e) => shoot(p, e.target.files?.[0])} />
                    <Icon name="camera" size={18} />
                  </label>
                )}
                <button type="button" className="plate-row__size num" onClick={() => setViewing(p)}>
                  <strong>
                    {p.code && <span className="plate-row__code">{p.code}</span>}
                    {ltr(`${Number(p.length)} × ${Number(p.width)}`)}
                  </strong>
                  <span className="soft small">
                    {tText(p.thickness)} mm {p.material} · {leftText(p) ?? `${plateArea(p).toFixed(2)} m²`}
                    {p.location ? ` · ${p.location}` : ''}
                    {p.state !== 'available' && p.updated_by_name ? ` · ${p.updated_by_name}, ${ago(p.updated_at)}` : ''}
                  </span>
                  {p.notes && <span className="soft small">{p.notes}</span>}
                </button>
                <span className="picks picks--seg row__end" role="radiogroup" aria-label="State">
                  <Indicator />
                  {STATES.map((s) => (
                    <button key={s} type="button" role="radio" className="pick" aria-checked={p.state === s} onClick={() => change(p, s)}>
                      {STATE_WORD[s]}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
      <Sheet
        open={!!viewing}
        onClose={() => setViewing(null)}
        title={viewing ? `${viewing.code ? `${viewing.code} · ` : ''}${Number(viewing.length)} × ${Number(viewing.width)} · ${tText(viewing.thickness)} mm ${viewing.material}` : ''}
      >
        {viewing && (
          <PlateSheet
            key={viewing.id}
            plate={viewing}
            onPhoto={async (file) => {
              await shoot(viewing, file)
              setViewing(null)
            }}
            onDelete={() => {
              const [id, name] = [viewing.id, viewing.code ?? 'The plate']
              const undo = deleteLater([id], () => deletePlate(id), { gone: () => setPlates((cur) => cur.filter((x) => x.id !== id)), failed: toast })
              setViewing(null)
              toast(`${name} deleted`, { undo: () => toast(undo() ? `${name} is back` : `${name} was already deleted`) })
            }}
            onChanged={(rows) => {
              setPlates((cur) => cur.map((x) => rows.find((r) => r.id === x.id) ?? x))
              const me = rows.find((r) => r.id === viewing.id)
              if (me) setViewing(me)
            }}
          />
        )}
      </Sheet>
    </>
  )
}

/**
 * Stock's Plates button: plates that fit what's typed in the Stock boxes (thickness within the
 * tolerance, at least the length and width either way round), in the same rows as the Plates page.
 */
export function PlateStock({ thickness, length, width, tol }: { thickness?: number; length?: number; width?: number; tol: number }) {
  const { plates, loading, error, setPlates, reload } = usePlates()
  const [adding, setAdding] = useState(false)
  // One size typed: the plate's long side must reach it. Both: long to long, short to short.
  const sizes = [length, width].filter((v): v is number => v != null && v > 0)
  const big = sizes.length ? Math.max(...sizes) : 0
  const small = sizes.length === 2 ? Math.min(...sizes) : 0
  const list = plates
    .filter((p) => p.state !== 'gone')
    .filter((p) => thickness == null || Math.abs(p.thickness - thickness) <= tol)
    .filter((p) => plateHolds(p, big, small))
    .sort((a, b) => a.thickness - b.thickness || plateArea(a) - plateArea(b) || (a.code ?? '').localeCompare(b.code ?? ''))
  const asked = thickness != null || !!big
  const m2 = list.reduce((s, p) => s + plateAreaLeft(p), 0)

  return (
    <section className="bearings">
      <div className="bearings__head">
        <p className="soft">
          {loading
            ? 'Loading plates'
            : `${list.length} ${list.length === 1 ? 'plate' : 'plates'}${asked ? ' that fit' : ''}, ${m2.toFixed(2)} m². `}
          {!loading && (
            <Link to="/stock/plates" className="text-btn">
              By thickness
            </Link>
          )}
        </p>
        <button type="button" className="q-btn q-btn--main" onClick={() => setAdding(true)}>
          Add plate
        </button>
      </div>
      {error && !plates.length && <LoadError onRetry={reload} />}
      {!loading && !error && list.length === 0 && <p className="empty">{plates.length ? 'No plate that size.' : 'No plates yet.'}</p>}
      <PlateRows list={list} setPlates={setPlates} />
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add plates">
        {adding && (
          <AddPlate
            plates={plates}
            start="Aluminum"
            onSaved={(p) => setPlates((cur) => [...cur.filter((x) => x.id !== p.id), p])}
            onRemoved={(id) => setPlates((cur) => cur.filter((x) => x.id !== id))}
            onDone={() => setAdding(false)}
          />
        )}
      </Sheet>
    </section>
  )
}

/**
 * One plate, opened from its row: photo, note, and Delete for a plate that shouldn't be in the list
 * at all (a typo, a duplicate, a test). A used-up plate is Gone instead, which keeps its history.
 */
export function PlateSheet({
  plate,
  onPhoto,
  onDelete,
  onChanged,
}: {
  plate: Plate
  onPhoto: (file: File | undefined) => void
  onDelete: () => void
  onChanged: (rows: Plate[]) => void
}) {
  const toast = useToast()
  const who = useWho()
  const [confirm, setConfirm] = useState(false)
  const name = plate.code ?? `${Number(plate.length)} × ${Number(plate.width)}`

  const setPhoto = async (url: string | null, done: string) => {
    if (!who) return
    const was = plate.photo_url
    const res = await editPlate(plate.id, { photo_url: url }, who)
    if (res.error || !res.data) return toast(res.error ?? 'Not saved')
    onChanged([res.data])
    toast(done, url ? undefined : { undo: () => void setPhoto(was, 'Photo back') })
  }

  return (
    <div className="form">
      {plate.photo_url && <img className="plate-photo" src={plate.photo_url} alt="" />}
      {/* The 3D view only knows whole sheets; a cut one is drawn with what's left, below. */}
      {!(plate.state === 'partly_used' && plate.used.length) && <SolidView part={pieceIn3d(asPiece(plate))} />}
      <label className="photo-btn">
        <input type="file" accept="image/*" capture="environment" onChange={(e) => onPhoto(e.target.files?.[0])} />
        <Icon name="camera" size={22} />
        <span>{plate.photo_url ? 'New photo' : 'Add a photo'}</span>
      </label>
      {plate.photo_url && (
        <button type="button" className="text-btn" onClick={() => setPhoto(null, 'Photo removed')}>
          Remove photo
        </button>
      )}
      <p className={plate.notes ? undefined : 'soft'}>{plate.notes || 'No notes.'}</p>
      <p className="soft small">
        {STATE_WORD[plate.state]}
        {plate.location ? ` · ${plate.location}` : ''}
        {plate.updated_by_name ? ` · ${plate.updated_by_name}, ${ago(plate.updated_at)}` : ''}
      </p>

      {plate.state === 'partly_used' && <PlateLeftForm key={`${plate.length}x${plate.width}`} plate={plate} onSaved={(p) => onChanged([p])} />}

      <PlateNumber plate={plate} onChanged={onChanged} who={who} toast={toast} />

      <PlateEdit plate={plate} onChanged={onChanged} />

      <div className="plate-sheet__delete">
        {confirm ? (
          <>
            <p className="small">
              {plate.source === 'sheet'
                ? `${name} came from the Google Sheet. Delete it there too, or the next sync brings it back.`
                : `Only for a plate that shouldn't be listed at all. A used-up plate is Gone instead.`}
            </p>
            <div className="piece-edit__actions">
              <button type="button" className="q-btn q-btn--danger" onClick={onDelete}>
                Delete {name}
              </button>
              <button type="button" className="q-btn" onClick={() => setConfirm(false)}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <button type="button" className="text-btn" onClick={() => setConfirm(true)}>
            Delete plate
          </button>
        )}
      </div>
    </div>
  )
}

/** Where the plate stands: the same places as the pieces, so both are found the same way. */
function PlacePick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { locations } = useStore()
  const all = value && !locations.includes(value) ? [value, ...locations] : locations
  return (
    <label className="ctl">
      <span className="ctl__name">Place</span>
      <Select label="Place" value={value} onChange={onChange} options={[{ value: '', label: 'Not set' }, ...all.map((l) => ({ value: l, label: l }))]} />
    </label>
  )
}

/** Change the number written on a plate (the team fixes the order); swaps when the new one is taken. */
function PlateNumber({
  plate,
  onChanged,
  who,
  toast,
}: {
  plate: Plate
  onChanged: (rows: Plate[]) => void
  who: ReturnType<typeof useWho>
  toast: ReturnType<typeof useToast>
}) {
  const [text, setText] = useState(plate.code ?? '')
  const [taken, setTaken] = useState<Plate | null>(null)
  const [busy, setBusy] = useState(false)
  const code = normalCode(text, plate.code)

  const save = async () => {
    if (busy) return
    if (!code) return toast('Write a plate number, like AL19.')
    if (code === plate.code) return toast(`It's already ${code}.`)
    if (!who) return toast('Sign in first.')
    setBusy(true)
    const res = await renamePlate(plate.id, code, who)
    setBusy(false)
    if (res.taken) return setTaken(res.taken)
    if (res.error || !res.data) return toast(res.error ?? 'Not saved')
    toast(`${plate.code ?? 'Plate'} is now ${code}. Write the new number on it.`)
    onChanged([res.data])
  }

  const swap = async () => {
    if (busy || !taken || !who) return
    setBusy(true)
    const res = await swapPlateCodes(plate, taken, who)
    setBusy(false)
    setTaken(null)
    if (res.error || !res.data) return toast(res.error ?? 'Not swapped')
    toast(`Swapped: this plate is ${taken.code}, the other one is ${plate.code}. Fix the numbers written on both.`)
    onChanged(res.data)
  }

  return (
    <div className="plate-sheet__number">
      <label className="small" htmlFor={`plate-no-${plate.id}`}>
        Plate number
      </label>
      <div className="plate-sheet__number-row">
        <input
          id={`plate-no-${plate.id}`}
          className="field"
          value={text}
          autoCapitalize="characters"
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value)
            setTaken(null)
          }}
          onKeyDown={(e) => e.key === 'Enter' && save()}
        />
        <button type="button" className="q-btn" onClick={save}>
          {busy ? 'Saving' : 'Change'}
        </button>
      </div>
      {taken && (
        <div className="plate-sheet__taken">
          <p className="small">
            {taken.code} is another plate ({ltr(`${Number(taken.length)} × ${Number(taken.width)}`)} · {tText(taken.thickness)} mm). Swap the two numbers?
          </p>
          <div className="piece-edit__actions">
            <button type="button" className="q-btn" onClick={swap}>
              {busy ? 'Swapping' : `Swap with ${taken.code}`}
            </button>
            <button type="button" className="q-btn" onClick={() => setTaken(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * One plate at a time, like Add stock: the button shows the number it will get, and after saving
 * the number to write on the plate stays up. Material, thickness, place and new/used carry over to the next
 * plate; size and photo start empty.
 */
export function AddPlate({
  plates,
  start,
  onSaved,
  onRemoved,
  onDone,
}: {
  plates: Plate[]
  start: string
  onSaved: (p: Plate) => void
  onRemoved: (id: string) => void
  onDone: () => void
}) {
  const who = useWho()
  const toast = useToast()
  const [material, setMaterial] = useState(start)
  const [used, setUsed] = useState(false)
  const [thickness, setThickness] = useState('')
  const [length, setLength] = useState('')
  const [width, setWidth] = useState('')
  const [notes, setNotes] = useState('')
  const [place, setPlace] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const photoUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo])
  useEffect(() => () => void (photoUrl && URL.revokeObjectURL(photoUrl)), [photoUrl])
  // A used plate that isn't a plain rectangle: its clean pieces. Null: what's typed above is all clean.
  const [kind, setKind] = useState<LeftKind>('one')
  const [pieces, setPieces] = useState<TypedPiece[] | null>(null)
  /** The plate size those pieces were made for, long side first. */
  const [piecesFor, setPiecesFor] = useState<[number, number]>([0, 0])
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<Plate[]>([])

  const code = localNextCode(plates, material)
  const [th, l, w] = [thickness, length, width].map((v) => Number(v.replace(',', '.')))
  const [long, short] = [Math.max(l, w), Math.min(l, w)]
  const sized = l > 0 && w > 0
  const odd = used ? pieces : null
  const problem = !(th > 0) ? 'Type the thickness' : !(l > 0) ? 'Type the length' : !(w > 0) ? 'Type the width' : odd ? typedProblem(odd, long, short) : null

  const pickKind = (k: LeftKind) => {
    setKind(k)
    setPieces(k === 'one' ? null : startPieces(k, long, short))
    setPiecesFor([long, short])
  }
  // The strips of an L run the plate's full length and width, so they follow a corrected size.
  const resize = (nl: string, nw: string) => {
    setLength(nl)
    setWidth(nw)
    const [a, b] = [nl, nw].map((v) => Number(v.replace(',', '.')))
    if (!pieces || !(a > 0 && b > 0)) return
    const [L2, W2] = [Math.max(a, b), Math.min(a, b)]
    setPieces(pieces.map((p) => ({ ...p, length: p.length === String(piecesFor[0]) ? String(L2) : p.length, width: p.width === String(piecesFor[1]) ? String(W2) : p.width })))
    setPiecesFor([L2, W2])
  }

  const save = async () => {
    if (problem) return toast(problem)
    if (busy || !who) return
    setBusy(true)
    try {
      let photo_url: string | null = null
      if (photo) {
        const up = await uploadPhoto(`plate-${code}`, photo).catch((e) => ({ url: undefined, error: e instanceof Error ? e.message : String(e) }))
        if (up.url) photo_url = up.url
        else toast(`The photo failed (${up.error}), saving without it`)
      }
      const res = await addPlate(
        {
          material,
          thickness: th,
          length: Math.max(l, w),
          width: Math.min(l, w),
          state: used ? 'partly_used' : 'available',
          source: 'manual',
          ...(odd ? { used: spotsOutside(long, short, odd.map((p) => placeTyped(p, long, short)), who.name) } : {}),
          photo_url,
          notes: notes.trim() || null,
          location: place || null,
          updated_by: who.userId,
          updated_by_name: who.name,
        } as Partial<Plate>,
        code,
      )
      if (res.error || !res.plate) return toast(res.error ?? 'Could not save')
      onSaved(res.plate)
      setSaved((cur) => [res.plate!, ...cur])
      setLength('')
      setWidth('')
      setKind('one')
      setPieces(null)
      setNotes('')
      setPhoto(null)
      const made = res.plate
      // Undo deletes the plate just saved: a slip is fixed on the spot, not hunted down later.
      const undo = async () => {
        const del = await deletePlate(made.id)
        if (del.error) return toast(del.error)
        onRemoved(made.id)
        setSaved((cur) => cur.filter((x) => x.id !== made.id))
        toast(`${made.code} deleted`)
      }
      toast(
        made.code === code ? `${made.code} saved` : `Someone took ${code} a moment ago. This plate is ${made.code}: fix the number written on it`,
        { undo },
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="picks picks--seg" role="radiogroup" aria-label="Material">
        <Indicator />
        {MATERIALS.map((m) => (
          <button key={m} type="button" role="radio" className="pick" aria-checked={material === m} onClick={() => setMaterial(m)}>
            {m}
          </button>
        ))}
      </div>
      <div className="picks picks--seg" role="radiogroup" aria-label="New or used">
        <Indicator />
        {[false, true].map((u) => (
          <button key={String(u)} type="button" role="radio" className="pick" aria-checked={used === u} onClick={() => setUsed(u)}>
            {u ? 'Already used' : 'New'}
          </button>
        ))}
      </div>
      <div className="dims">
        <label className="ctl">
          <span className="ctl__name">Thickness (mm)</span>
          <input className="field num" inputMode="decimal" data-autofocus value={thickness} onChange={(e) => setThickness(e.target.value)} />
        </label>
        <label className="ctl">
          <span className="ctl__name">Length</span>
          <input className="field num" inputMode="decimal" value={length} onChange={(e) => resize(e.target.value, width)} />
        </label>
        <label className="ctl">
          <span className="ctl__name">Width</span>
          <input className="field num" inputMode="decimal" value={width} onChange={(e) => resize(length, e.target.value)} />
        </label>
      </div>
      {used && (
        <div className="plate-left">
          <LeftKindPick value={odd ? (odd.length > 2 ? null : kind) : 'one'} onChange={pickKind} />
          {odd && <p className="small">Length and width above are the whole plate, at its widest.</p>}
          {odd && sized && <LeftPieces L={long} W={short} pieces={odd} onChange={setPieces} />}
        </div>
      )}
      <label className="photo-btn">
        <input type="file" accept="image/*" capture="environment" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
        {photoUrl ? <img src={photoUrl} alt="New plate" className="photo-btn__preview" /> : <Icon name="camera" size={22} />}
        <span>
          {photo ? 'Retake photo' : 'Add a photo'} <span className="soft">optional</span>
        </span>
      </label>
      <PlacePick value={place} onChange={setPlace} />
      <label className="ctl">
        <span className="ctl__name">
          Notes <span className="soft">optional</span>
        </span>
        <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Scratched on one side, bent corner…" />
      </label>

      {/* One number on screen: the plate being added. Write it, then save, and both move on. */}
      <div className="written">
        <span className="written__do">Write it on the plate now</span>
        <span className="written__id num">{code}</span>
      </div>
      <button type="submit" className="q-btn q-btn--main q-btn--wide q-btn--big" data-waiting={problem ? true : undefined} disabled={busy}>
        {busy ? 'Saving' : `Save as ${code}`}
      </button>
      {saved.length > 0 && (
        <button type="button" className="q-btn q-btn--wide" onClick={onDone}>
          Done
        </button>
      )}
      {saved.length > 0 && (
        <section className="section">
          <h2 className="section__title">Added just now</h2>
          <ul className="rows">
            {saved.map((p) => (
              <li key={p.id} className="row">
                <span className="num strong">{p.code}</span>
                <span className="num soft">
                  {tText(p.thickness)} mm {p.material}
                </span>
                <span className="num row__end">
                  {ltr(`${Number(p.length)} × ${Number(p.width)}`)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </form>
  )
}

/** Fix a plate's material, thickness, size, place or notes. Undo puts the old values back. */
function PlateEdit({ plate, onChanged }: { plate: Plate; onChanged: (rows: Plate[]) => void }) {
  const toast = useToast()
  const who = useWho()
  const [open, setOpen] = useState(false)
  const [material, setMaterial] = useState(plate.material)
  const [thickness, setThickness] = useState(String(plate.thickness))
  const [length, setLength] = useState(String(plate.length))
  const [width, setWidth] = useState(String(plate.width))
  const [notes, setNotes] = useState(plate.notes ?? '')
  const [place, setPlace] = useState(plate.location ?? '')
  const [busy, setBusy] = useState(false)
  const name = plate.code ?? `${Number(plate.length)} × ${Number(plate.width)}`

  if (!open)
    return (
      <button type="button" className="q-btn" onClick={() => setOpen(true)}>
        Edit plate
      </button>
    )

  const save = async () => {
    if (busy) return
    if (!who) return toast('Sign in to edit the plate.')
    const t = Number(thickness.replace(',', '.'))
    const l = Number(length.replace(',', '.'))
    const w = Number(width.replace(',', '.'))
    if (!(t > 0) || !(l > 0) || !(w > 0)) return toast('Type the thickness, length and width in mm.')
    const before = { material: plate.material, thickness: plate.thickness, length: plate.length, width: plate.width, notes: plate.notes, location: plate.location ?? null }
    setBusy(true)
    const res = await editPlate(plate.id, { material, thickness: t, length: l, width: w, notes: notes.trim() || null, location: place || null }, who)
    setBusy(false)
    if (res.error || !res.data) return toast(res.error ?? 'Saving failed')
    onChanged([res.data])
    setOpen(false)
    const sized = l !== plate.length || w !== plate.width || t !== plate.thickness || material !== plate.material
    toast(plate.source === 'sheet' && sized ? `${name} saved. Change it in the Google Sheet too, or the next sync puts the old size back.` : `${name} saved`, {
      undo: async () => {
        const r = await editPlate(plate.id, before, who)
        if (r.data) onChanged([r.data])
        else if (r.error) toast(r.error)
      },
    })
  }

  return (
    <form
      className="form plate-edit"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="picks picks--seg" role="radiogroup" aria-label="Material">
        {[...new Set([...MATERIALS, plate.material])].map((m) => (
          <button key={m} type="button" role="radio" className="pick" aria-checked={material === m} onClick={() => setMaterial(m)}>
            {m}
          </button>
        ))}
      </div>
      <div className="dims">
        <label className="ctl">
          <span className="ctl__name">Thickness (mm)</span>
          <input className="field num" inputMode="decimal" value={thickness} onChange={(e) => setThickness(e.target.value)} />
        </label>
        <label className="ctl">
          <span className="ctl__name">Length</span>
          <input className="field num" inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} />
        </label>
        <label className="ctl">
          <span className="ctl__name">Width</span>
          <input className="field num" inputMode="decimal" value={width} onChange={(e) => setWidth(e.target.value)} />
        </label>
      </div>
      <PlacePick value={place} onChange={setPlace} />
      <label className="ctl">
        <span className="ctl__name">
          Notes <span className="soft">optional</span>
        </span>
        <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Scratched on one side, bent corner…" />
      </label>
      {plate.source === 'sheet' && <p className="soft small">This plate came from the Google Sheet. A new size needs changing there too, or the next sync puts the old one back.</p>}
      <div className="piece-edit__actions">
        <button type="submit" className="q-btn q-btn--main">
          {busy ? 'Saving' : 'Save'}
        </button>
        <button type="button" className="q-btn" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  )
}
