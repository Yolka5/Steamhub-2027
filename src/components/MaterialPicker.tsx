import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useWho } from '../lib/auth'
import { materialText, readMaterial, type MaterialPick } from '../lib/mfg'
import { rememberMaterial, tidyMaterial, useMaterialKinds } from '../lib/partMaterials'
import { tr } from '../lib/i18n'

// The material field everywhere a part's material is set. Tapping it opens a small panel: a box to
// type in ("wood18" becomes "Wood · 18 mm", "foam" adds Foam for everyone), then chips: material,
// alloy, shape and thickness. It writes the same text Steamhub always used ("Aluminum 6061 · 5 mm").
// A new material or thickness is saved to the team's list (part_materials) for the next person.

export function MaterialPicker({
  value,
  onPick,
  label = 'Material',
  className = '',
  placeholder = 'Material',
}: {
  value: string
  /** Once, when a full material is picked. */
  onPick: (value: string) => void
  label?: string
  className?: string
  placeholder?: string
}) {
  const id = useId()
  const btn = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const kinds = useMaterialKinds()
  const who = useWho()
  const [pick, setPick] = useState<MaterialPick>(() => readMaterial(value, kinds))
  const [other, setOther] = useState('')
  const [typed, setTyped] = useState('')
  const tidy = useMemo(() => tidyMaterial(typed, kinds), [typed, kinds])
  const typeRef = useRef<HTMLInputElement>(null)
  const refs = useMemo(() => [btn, panel], [])
  // A tap anywhere else closes it.
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!refs.some((r) => r.current?.contains(e.target as Node))) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [open, refs])

  // Opens on what's saved now.
  useEffect(() => {
    if (open) {
      setPick(readMaterial(value, kinds))
      setOther('')
      setTyped('')
      // A keyboard is there: start typing straight away. Phones get the chips first.
      if (window.matchMedia('(pointer: fine)').matches) requestAnimationFrame(() => typeRef.current?.focus())
    }
    // Only when it opens: kinds arriving later mustn't wipe a half-made pick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value])

  // In the top layer, under the field (or above it when there's no room), like every menu.
  const placeRef = useRef<() => void>(() => {})
  useLayoutEffect(() => {
    const m = panel.current
    const a = btn.current
    if (!open || !m || !a) return
    const place = (placeRef.current = () => {
      const r = a.getBoundingClientRect()
      const below = window.innerHeight - r.bottom - 12
      const above = r.top - 12
      const up = below < Math.min(m.scrollHeight, 420) && above > below
      m.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - m.offsetWidth - 8))}px`
      m.style.maxHeight = `${Math.max(160, up ? above : below)}px`
      m.style.top = up ? 'auto' : `${r.bottom + 6}px`
      m.style.bottom = up ? `${window.innerHeight - r.top + 6}px` : 'auto'
    })
    if (m.showPopover && !m.matches(':popover-open')) m.showPopover()
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
      if (m.hidePopover && m.matches(':popover-open')) m.hidePopover()
    }
  }, [open])

  // Rows appear as you pick (shape, alloy, thickness): place it again so it still fits.
  useLayoutEffect(() => placeRef.current(), [pick])

  const kind = kinds.find((k) => k.name === pick.kind)
  const plate = pick.shape === 'Plate'
  const text = materialText(pick, kinds)

  const finish = (t: string) => {
    setOpen(false)
    btn.current?.focus()
    if (t === value) return
    onPick(t)
    // A new name or thickness goes on the team's list, in the background.
    void rememberMaterial(t, kinds, who)
  }
  const done = (p: MaterialPick) => {
    const t = materialText(p, kinds)
    if (t) finish(t)
  }
  const choose = (p: MaterialPick, finish: boolean) => {
    setPick(p)
    if (finish) done(p)
  }

  const otherT = Number(other.replace(',', '.'))

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`field select select--menu ${className}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${label}: ${value || placeholder}`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            e.preventDefault()
            setOpen(false)
          }
        }}
      >
        <span className="select__value" data-empty={!value || undefined}>
          {value || placeholder}
        </span>
        <span className="select__chev" aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={panel}
          id={id}
          className="menu-pop matpick"
          role="dialog"
          aria-label={label}
          popover="manual"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              setOpen(false)
              btn.current?.focus()
            }
          }}
        >
          <form
            className="matpick__type"
            onSubmit={(e) => {
              e.preventDefault()
              if (tidy) finish(tidy.text)
            }}
          >
            <input
              ref={typeRef}
              className="field"
              placeholder="Type one, like wood 18 or foam"
              aria-label="Type a material"
              autoComplete="off"
              enterKeyHint="done"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
            {tidy && (
              <button type="submit" className="chip matpick__use">
                {tidy.isNew ? `Add “${tidy.text}” for everyone` : `Use “${tidy.text}”`}
              </button>
            )}
          </form>
          {tidy?.newThick && !tidy.isNew && <p className="soft small matpick__note">{tidy.kind} gets a {tidy.text.split('·')[1]?.trim()} chip for everyone.</p>}

          <div className="matpick__row">
            <span className="matpick__h">Material</span>
            <div className="chips">
              {kinds.map((k) => (
                <button
                  key={k.name}
                  type="button"
                  className="chip"
                  aria-pressed={pick.kind === k.name}
                  // A printed material has nothing more to pick.
                  onClick={() => choose({ kind: k.name, alloy: null, shape: k.shapes.length === 1 ? k.shapes[0] : null, t: null }, !k.shapes.length)}
                >
                  {k.name}
                </button>
              ))}
            </div>
          </div>

          {kind && kind.shapes.length > 1 && (
            <div className="matpick__row">
              <span className="matpick__h">Shape</span>
              <div className="chips">
                {kind.shapes.map((s) => (
                  <button key={s} type="button" className="chip" aria-pressed={pick.shape === s} onClick={() => choose({ ...pick, shape: s, t: null }, s !== 'Plate')}>
                    {tr(s)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {kind?.alloys && plate && (
            <div className="matpick__row">
              <span className="matpick__h">Alloy</span>
              <div className="chips">
                {kind.alloys.map((a) => (
                  <button key={a} type="button" className="chip" aria-pressed={(pick.alloy ?? kind.alloys![0]) === a} onClick={() => choose({ ...pick, alloy: a }, false)}>
                    {a}
                  </button>
                ))}
              </div>
            </div>
          )}

          {kind && plate && (
            <div className="matpick__row">
              <span className="matpick__h">{kind.custom ? 'Thickness, mm (if it has one)' : 'Thickness, mm'}</span>
              <div className="chips">
                {kind.thick.map((t) => (
                  <button key={t} type="button" className="chip num" aria-pressed={pick.t === t} onClick={() => choose({ ...pick, t }, true)}>
                    {t}
                  </button>
                ))}
                <form
                  className="matpick__other"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (otherT > 0 && otherT < 200) choose({ ...pick, t: otherT }, true)
                  }}
                >
                  <input className="field num" inputMode="decimal" placeholder="Other" aria-label="Other thickness in mm" value={other} onChange={(e) => setOther(e.target.value)} />
                  <button type="submit" className="chip" disabled={!(otherT > 0 && otherT < 200)}>
                    Set
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Kinds with an optional shape (Delrin, Steel…) and the team's own can be set as just the material. */}
          {kind && ((kind.shapes.length > 1 && !pick.shape) || (kind.custom && !pick.t)) && text && (
            <div className="matpick__foot">
              <button type="button" className="q-btn" onClick={() => done(pick)}>
                Just “{text}”
              </button>
            </div>
          )}
        </div>
      )}
    </>
  )
}
