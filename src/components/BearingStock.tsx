import { useMemo, useRef, useState } from 'react'
import { bearingSolid } from '../lib/solid/stockSolid'
import { SolidView } from './Solid'
import { CountField } from './CountField'
import { Icon } from './Icon'
import { BearingRender } from './BearingRender'
import { LoadError, Sheet, useToast } from './ui'
import { useWho } from '../lib/auth'
import { deleteLater } from '../lib/later'
import {
  askToBuy,
  deleteBearing,
  isLow,
  KNOWN,
  knownFor,
  mmText,
  saveBearing,
  setBearingPhoto,
  setBearingQty,
  sizeOf,
  toMm,
  useBearings,
  type Bearing,
  type KnownBearing,
} from '../lib/bearings'
import { Indicator } from './Indicator'

// Stock's Bearings button: every kind of bearing with its count. + and − change the count at once,
// a row under its minimum shows Low and can go on the Wishlist, and a tap on the size opens it.

/** Taps that fill a new bearing in one go: the sizes the team uses most. */
const QUICK = ['1/2" hex', 'R8 / FR8', '3/8" hex', 'R6 / FR6', '608 / F608', '6801 / F6801', '6802 / F6802', '6805 / F6805']

export function BearingStock({ bore, od, tol }: { bore?: number; od?: number; tol: number }) {
  const { bearings, loading, error, reload, setBearings } = useBearings()
  const who = useWho()
  const toast = useToast()
  const [open, setOpen] = useState<Bearing | 'new' | null>(null)

  const list = bearings.filter((b) => (!bore || Math.abs(b.bore - bore) <= tol) && (!od || Math.abs(b.od - od) <= tol))
  const total = list.reduce((s, b) => s + b.qty, 0)
  const low = list.filter(isLow).length

  // Counts from the latest tap, not the render the button was drawn in, so quick taps add up.
  const latest = useRef(bearings)
  latest.current = bearings
  const bump = async (b: Bearing, d: number) => {
    if (!who) return
    const qty = Math.max(0, (latest.current.find((x) => x.id === b.id)?.qty ?? b.qty) + d)
    latest.current = latest.current.map((x) => (x.id === b.id ? { ...x, qty } : x))
    setBearings(latest.current)
    const res = await setBearingQty(b.id, qty, who)
    if (res.error) {
      toast(res.error)
      reload()
    }
  }

  const shoot = async (b: Bearing, file: File | undefined) => {
    if (!file || !who) return
    toast('Uploading photo')
    const res = await setBearingPhoto(b.id, file, who)
    if (res.error) return toast(`Photo failed: ${res.error}`)
    setBearings((cur) => cur.map((x) => (x.id === b.id ? { ...x, photo_url: res.url! } : x)))
    toast('Photo saved')
  }

  const buy = async (b: Bearing) => {
    if (!who) return
    toast((await askToBuy(b, who)).said)
  }

  return (
    <section className="bearings">
      <div className="bearings__head">
        <p className="soft">
          {loading
            ? 'Loading bearings'
            : `${list.length} ${list.length === 1 ? 'kind' : 'kinds'}, ${total} bearings${low ? `, ${low} low` : ''}${bore || od ? ' that fit' : ''}.`}
        </p>
        <button type="button" className="q-btn q-btn--main" onClick={() => setOpen('new')}>
          Add bearing
        </button>
      </div>

      {error && !bearings.length && <LoadError onRetry={reload} />}
      {!loading && bearings.length > 0 && list.length === 0 && <p className="empty">No bearing that size.</p>}
      {!loading && bearings.length === 0 && !error && <p className="empty">No bearings yet. Add them as you count them.</p>}

      <ul className="rows">
        {list.map((b) => (
          <li key={b.id} className="row plate-row bearing-row" data-low={isLow(b) || undefined}>
            <button type="button" className="bearing-row__render" aria-label={`Open ${sizeOf(b)}`} onClick={() => setOpen(b)}>
              <BearingRender bearing={b} />
            </button>
            {b.photo_url ? (
              <button type="button" className="plate-row__photo" aria-label="See photo" onClick={() => setOpen(b)}>
                <img src={b.photo_url} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
              </button>
            ) : (
              <label className="plate-row__photo plate-row__photo--add" aria-label="Take a photo">
                <input type="file" accept="image/*" capture="environment" onChange={(e) => shoot(b, e.target.files?.[0])} />
                <Icon name="camera" size={18} />
              </label>
            )}
            <button type="button" className="plate-row__size num" onClick={() => setOpen(b)}>
              <strong>
                {sizeOf(b)}
                {!b.size_text && <span className="soft"> mm</span>}
                {isLow(b) && <span className="tag bearing-row__low">Low</span>}
              </strong>
              <span className="soft small">{details(b)}</span>
              {b.notes && <span className="soft small">{b.notes}</span>}
            </button>
            <span className="row__end bearing-row__end">
              {isLow(b) && (
                <button type="button" className="q-btn q-btn--small" onClick={() => buy(b)}>
                  Ask to buy
                </button>
              )}
              <span className="mill-qty">
                <button type="button" className="q-btn q-btn--small" aria-label={`One less ${sizeOf(b)}`} onClick={() => bump(b, -1)}>
                  −
                </button>
                <CountField value={b.qty} label={`How many ${sizeOf(b)}`} onChange={(n) => bump(b, n - b.qty)} />
                <button type="button" className="q-btn q-btn--small" aria-label={`One more ${sizeOf(b)}`} onClick={() => bump(b, 1)}>
                  +
                </button>
              </span>
            </span>
          </li>
        ))}
      </ul>

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open === 'new' ? 'Add bearing' : open ? `Bearing ${sizeOf(open)}` : ''}>
        {open && (
          <BearingForm
            key={open === 'new' ? 'new' : open.id}
            bearing={open === 'new' ? null : open}
            all={bearings}
            onSaved={(b) => setBearings((cur) => [...cur.filter((x) => x.id !== b.id), b].sort((x, y) => x.bore - y.bore || x.od - y.od))}
            onDeleted={(id) => setBearings((cur) => cur.filter((x) => x.id !== id))}
            onDone={() => setOpen(null)}
          />
        )}
      </Sheet>
    </section>
  )
}

/** "R8 / FR8 · flanged · hex bore · 7.94 wide · flange 31.12 × 1.58". */
function details(b: Bearing) {
  const out = [
    b.name,
    b.flanged ? 'Flanged' : 'No flange',
    b.hex ? 'Hex bore' : null,
    b.width ? `${mmText(b.width)} wide` : null,
    b.flanged && b.flange_od ? `flange ${mmText(b.flange_od)}${b.flange_width ? ` × ${mmText(b.flange_width)}` : ''}` : null,
    `min ${b.min_qty}`,
  ]
  return out.filter(Boolean).join(' · ')
}

const inchy = (s: string) => /("|''|in\b|\/)/.test(s)

/**
 * Add or edit one kind of bearing. Typing a size Steamhub knows offers its name, width and flange;
 * a size that's already listed adds the count to it instead of making a second row.
 */
function BearingForm({
  bearing,
  all,
  onSaved,
  onDeleted,
  onDone,
}: {
  bearing: Bearing | null
  all: Bearing[]
  onSaved: (b: Bearing) => void
  onDeleted: (id: string) => void
  onDone: () => void
}) {
  const who = useWho()
  const toast = useToast()
  const b = bearing
  const typed = b?.size_text?.split(/\s+x\s+/i)
  const [boreT, setBore] = useState(typed?.length === 2 ? typed[0] : b ? mmText(b.bore) : '')
  const [odT, setOd] = useState(typed?.length === 2 ? typed[1] : b ? mmText(b.od) : '')
  const [flanged, setFlanged] = useState(b?.flanged ?? false)
  const [hex, setHex] = useState(b?.hex ?? false)
  const [qty, setQty] = useState(b ? String(b.qty) : '1')
  const [width, setWidth] = useState(mmText(b?.width))
  const [flangeOd, setFlangeOd] = useState(mmText(b?.flange_od))
  const [flangeW, setFlangeW] = useState(mmText(b?.flange_width))
  const [name, setName] = useState(b?.name ?? '')
  const [min, setMin] = useState(String(b?.min_qty ?? 4))
  const [notes, setNotes] = useState(b?.notes ?? '')
  const [photo, setPhoto] = useState<File | null>(null)
  const photoUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo])
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)

  const bore = toMm(boreT)
  const od = toMm(odT)
  const known = knownFor(bore, od, hex)
  // Offer the known sizes only while they'd change something.
  const offer =
    known &&
    (name !== known.name ||
      (known.width != null && width !== mmText(known.width)) ||
      (flanged && known.flange_od != null && flangeOd !== mmText(known.flange_od)))
      ? known
      : null
  const same = !b && bore && od ? all.find((x) => Math.abs(x.bore - bore) < 0.05 && Math.abs(x.od - od) < 0.05 && x.flanged === flanged && x.hex === hex) : undefined

  const fill = (k: KnownBearing, whole: boolean) => {
    if (whole) {
      const t = k.text?.split(' x ')
      setBore(t ? t[0] : mmText(k.bore))
      setOd(t ? t[1] : mmText(k.od))
      setHex(!!k.hex)
    }
    setName(k.name)
    setWidth(mmText(k.width))
    setFlangeOd(mmText(k.flange_od))
    setFlangeW(mmText(k.flange_width))
  }

  const n = (s: string) => {
    const v = toMm(s)
    return v && v > 0 ? v : null
  }

  const save = async () => {
    if (!bore) return toast('Type the bore, like 12 or 1/2"')
    if (!od) return toast('Type the outer diameter, like 21 or 1-1/8"')
    if (od <= bore) return toast('The outer diameter has to be bigger than the bore')
    if (busy || !who) return
    const count = Math.max(0, Math.round(Number(qty) || 0))
    setBusy(true)
    try {
      if (same) {
        const res = await saveBearing(same.id, { qty: same.qty + count }, who)
        if (res.error || !res.bearing) return toast(res.error ?? 'Could not save')
        onSaved(res.bearing)
        toast(`${sizeOf(same)}: now ${same.qty + count}`)
        return onDone()
      }
      const row: Partial<Bearing> = {
        bore,
        od,
        size_text: inchy(boreT) || inchy(odT) ? `${boreT.trim()} x ${odT.trim()}` : null,
        flanged,
        hex,
        qty: count,
        width: n(width),
        flange_od: flanged ? n(flangeOd) : null,
        flange_width: flanged ? n(flangeW) : null,
        name: name.trim() || null,
        min_qty: Math.max(0, Math.round(Number(min) || 0)),
        notes: notes.trim() || null,
      }
      const res = await saveBearing(b?.id ?? null, row, who)
      if (res.error || !res.bearing) return toast(res.error ?? 'Could not save')
      let saved = res.bearing
      if (photo) {
        const up = await setBearingPhoto(saved.id, photo, who)
        if (up.error) toast(`Saved, but the photo failed: ${up.error}`)
        else saved = { ...saved, photo_url: up.url! }
      }
      onSaved(saved)
      toast(b ? 'Saved' : `${sizeOf(saved)} added`)
      onDone()
    } finally {
      setBusy(false)
    }
  }

  const remove = () => {
    if (!b) return
    const undo = deleteLater([b.id], () => deleteBearing(b.id), { gone: () => onDeleted(b.id), failed: toast })
    toast(`${sizeOf(b)} deleted`, { undo: () => toast(undo() ? `${sizeOf(b)} is back` : `${sizeOf(b)} was already deleted`) })
    onDone()
  }

  const dropPhoto = async () => {
    if (!b?.photo_url || !who) return
    const was = b.photo_url
    const put = async (url: string | null, done: string, undo?: () => void) => {
      const res = await saveBearing(b.id, { photo_url: url }, who)
      if (res.error || !res.bearing) return toast(res.error ?? 'Not saved')
      onSaved(res.bearing)
      toast(done, { undo })
    }
    await put(null, 'Photo removed', () => void put(was, 'Photo back'))
    onDone()
  }

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      {!b && (
        <div className="picks picks--wrap bearing-quick" aria-label="Common bearings">
          {QUICK.map((q) => {
            const k = KNOWN.find((x) => x.name === q)!
            return (
              <button key={q} type="button" className="pick" onClick={() => fill(k, true)}>
                {q}
              </button>
            )
          })}
        </div>
      )}
      {bore && od && od > bore ? (
        <div className="add-preview bearing-preview">
          <BearingRender
            bearing={{ bore, od, hex, flanged, width: n(width), flange_od: flanged ? n(flangeOd) : null, flange_width: flanged ? n(flangeW) : null }}
          />
        </div>
      ) : null}
      {b && <SolidView part={{ geometry_path: null, id: [b.id, b.bore, b.od, b.width, b.flanged, b.flange_od, b.flange_width, b.hex].join('|'), name: b.name ?? 'Bearing', material: 'Steel', make: () => bearingSolid(b) }} />}
      <div className="dims">
        <label className="ctl">
          <span className="ctl__name">Bore</span>
          <input className="field num" data-autofocus={!b || undefined} value={boreT} onChange={(e) => setBore(e.target.value)} placeholder='12 or 1/2"' />
        </label>
        <label className="ctl">
          <span className="ctl__name">Outer diameter</span>
          <input className="field num" value={odT} onChange={(e) => setOd(e.target.value)} placeholder='21 or 1-1/8"' />
        </label>
        <label className="ctl">
          <span className="ctl__name">How many</span>
          <input className="field num" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
      </div>
      <p className="soft small">mm, or inches with a " (3/8", 1-1/8").{bore && od ? ` Reads as ${mmText(bore)} × ${mmText(od)} mm.` : ''}</p>
      <div className="picks picks--seg" role="radiogroup" aria-label="Flange">
        <Indicator />
        {[false, true].map((f) => (
          <button key={String(f)} type="button" role="radio" className="pick" aria-checked={flanged === f} onClick={() => setFlanged(f)}>
            {f ? 'Flanged' : 'No flange'}
          </button>
        ))}
      </div>
      <div className="picks picks--seg" role="radiogroup" aria-label="Bore shape">
        <Indicator />
        {[false, true].map((h) => (
          <button key={String(h)} type="button" role="radio" className="pick" aria-checked={hex === h} onClick={() => setHex(h)}>
            {h ? 'Hex bore' : 'Round bore'}
          </button>
        ))}
      </div>

      {same && (
        <div className="mfg-note">
          <p>
            You already have <strong>{same.qty}</strong> of these. Saving adds {Math.max(0, Math.round(Number(qty) || 0))} to them.
          </p>
        </div>
      )}
      {!same && offer && (
        <div className="mfg-note">
          <p>
            Looks like <strong>{offer.name}</strong>
            {offer.width ? `: ${mmText(offer.width)} wide` : ''}
            {offer.flange_od ? `, flange ${mmText(offer.flange_od)} × ${mmText(offer.flange_width)}` : ''}.
          </p>
          <span>
            <button type="button" className="q-btn q-btn--small" onClick={() => fill(offer, false)}>
              Use these
            </button>
          </span>
        </div>
      )}

      {!same && (
        <details className="bearing-more" open={!!b}>
          <summary>Width, flange, name, minimum</summary>
          <div className="dims">
            <label className="ctl">
              <span className="ctl__name">Width</span>
              <input className="field num" inputMode="decimal" value={width} onChange={(e) => setWidth(e.target.value)} />
            </label>
            {flanged && (
              <>
                <label className="ctl">
                  <span className="ctl__name">Flange OD</span>
                  <input className="field num" inputMode="decimal" value={flangeOd} onChange={(e) => setFlangeOd(e.target.value)} />
                </label>
                <label className="ctl">
                  <span className="ctl__name">Flange width</span>
                  <input className="field num" inputMode="decimal" value={flangeW} onChange={(e) => setFlangeW(e.target.value)} />
                </label>
              </>
            )}
          </div>
          <div className="dims">
            <label className="ctl">
              <span className="ctl__name">Name</span>
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="R8, 608, 6801" />
            </label>
            <label className="ctl">
              <span className="ctl__name">Low under</span>
              <input className="field num" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} />
            </label>
          </div>
          <label className="ctl">
            <span className="ctl__name">
              Notes <span className="soft">optional</span>
            </span>
            <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Which drawer, sealed or open…" />
          </label>
        </details>
      )}

      {!same && (
        <>
          {b?.photo_url && !photoUrl && <img className="plate-photo" src={b.photo_url} alt="" />}
          <label className="photo-btn">
            <input type="file" accept="image/*" capture="environment" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
            {photoUrl ? <img src={photoUrl} alt="" className="photo-btn__preview" /> : <Icon name="camera" size={22} />}
            <span>
              {photo || b?.photo_url ? 'New photo' : 'Add a photo'} <span className="soft">optional</span>
            </span>
          </label>
          {b?.photo_url && !photo && (
            <button type="button" className="text-btn" onClick={dropPhoto}>
              Remove photo
            </button>
          )}
        </>
      )}

      <button type="submit" className="q-btn q-btn--main q-btn--wide q-btn--big" disabled={busy}>
        {busy ? 'Saving' : same ? `Add ${Math.max(0, Math.round(Number(qty) || 0))} to them` : b ? 'Save' : 'Add bearing'}
      </button>

      {b && (
        <div className="plate-sheet__delete">
          {confirm ? (
            <div className="piece-edit__actions">
              <button type="button" className="q-btn q-btn--danger" onClick={remove}>
                Delete {sizeOf(b)}
              </button>
              <button type="button" className="q-btn" onClick={() => setConfirm(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" className="text-btn" onClick={() => setConfirm(true)}>
              Delete bearing
            </button>
          )}
        </div>
      )}
    </form>
  )
}
