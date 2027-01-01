import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { colorPair, colorWarning, PALETTE, secStyle } from '../lib/cal'
import { tr } from '../lib/i18n'

// Picking a colour in the Calendar. ColorGrid is the choices themselves: the palette, checked for
// light and dark, and your own colour with a warning when it's hard to see. ColorField is one row
// in a form (an event's or a task's own colour) that opens the same choices.

export function ColorGrid({ value, start, usedBy, onPick, small = false }: { value: string | null; start: string; usedBy?: (key: string) => string; onPick: (color: string) => void; small?: boolean }) {
  const [custom, setCustom] = useState(value?.startsWith('#') ? value : colorPair(start).light)
  const warning = colorWarning(custom)
  return (
    <>
      <div className={`cal-colors__grid${small ? ' cal-colors__grid--small' : ''}`} role="radiogroup" aria-label="Colour">
        {PALETTE.map((p) => {
          const by = usedBy?.(p.key)
          return (
            <button key={p.key} type="button" role="radio" aria-checked={value === p.key} aria-label={small ? tr(p.name) : undefined} title={small ? tr(p.name) : undefined} className="cal-colors__one sec" style={secStyle(p.key)} onClick={() => onPick(p.key)}>
              <span className="cal-swatch" aria-hidden="true" />
              {!small && <span className="small">{tr(p.name)}</span>}
              {by && <span className="soft small cal-colors__by">{by}</span>}
            </button>
          )
        })}
      </div>
      <details className="finder__more cal-colors__more" open={!!value?.startsWith('#')}>
        <summary>Your own colour</summary>
        <div className="cal-colors__custom sec" style={secStyle(custom)}>
          <input type="color" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Pick a colour" />
          <span className="cal-colors__preview">
            <span className={`cal-bar-item cal-bar-item--event sec${small ? ' cal-bar-item--solid' : ''}`}>How a bar looks</span>
          </span>
          <button type="button" className="q-btn q-btn--small" onClick={() => onPick(custom.toLowerCase())}>
            Use it
          </button>
        </div>
        {warning && <p className="small cal-colors__warn">{warning}</p>}
      </details>
    </>
  )
}

/** `inherited`: the colour it has without its own, and `from`: whose that is ("Intake"). */
export function ColorField({ value, inherited, from, onChange }: { value: string | null; inherited: string; from: string; onChange: (color: string | null) => void }) {
  const [open, setOpen] = useState(false)
  const pop = useRef<HTMLDivElement>(null)
  // Low in a form, the choices would open under the edge.
  useEffect(() => {
    if (open) pop.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [open])
  const own = value ? (tr(PALETTE.find((p) => p.key === value)?.name) ?? value) : null
  const pick = (c: string | null) => {
    setOpen(false)
    if (c !== value) onChange(c)
  }
  return (
    <div className="cal-colorfield" data-open={open || undefined}>
      <button type="button" className="field cal-colorfield__btn sec" style={secStyle(value ?? inherited)} aria-expanded={open} aria-label="Colour" onClick={() => setOpen(!open)}>
        <span className="cal-swatch cal-swatch--small" aria-hidden="true" />
        <span className="cal-colorfield__name">
          {own ?? (
            <>
              Same as <bdi dir="auto">{from}</bdi>
            </>
          )}
        </span>
        <Icon name={open ? 'up' : 'down'} size={16} />
      </button>
      {open && (
        <div ref={pop} className="cal-colorfield__pop">
          {value && (
            <button type="button" className="q-btn q-btn--small cal-colorfield__back sec" style={secStyle(inherited)} onClick={() => pick(null)}>
              <span className="cal-swatch cal-swatch--small" aria-hidden="true" />
              <span>
                Same as <bdi dir="auto">{from}</bdi>
              </span>
            </button>
          )}
          <ColorGrid value={value} start={inherited} onPick={pick} small />
        </div>
      )}
    </div>
  )
}
