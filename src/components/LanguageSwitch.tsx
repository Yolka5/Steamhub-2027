import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { currentLang, isRtl, LANGS, languageOf, loadLang, tr, type Lang } from '../lib/i18n'
import { reducedMotion, wipePage } from '../lib/motion'
import { Globe, type Place } from './Globe'
import { Icon } from './Icon'
import { Indicator } from './Indicator'

// The language changer: a small globe with the current language's letter on it. It opens a menu with a
// dotted globe that turns to where each language is spoken, and a choice wipes the page over to the
// new language in the direction it reads: Hebrew comes in from the right, the others from the left.

/** London, Oslo, Moscow and Haifa. Same order as LANGS. */
const PLACES: Place[] = [
  { lat: 51.5, lon: -0.1 },
  { lat: 59.9, lon: 10.7 },
  { lat: 55.7, lon: 37.6 },
  { lat: 32.8, lon: 35 },
]
const indexOf = (code: Lang) => LANGS.findIndex((l) => l.code === code)

/** The letter shown before the last change. Pages are drawn again in the new language, and the globe turns on from here. */
let shown = indexOf(currentLang())

/** The globe icon: its letter goes round the back and the next language's comes out the other side. */
export function LanguageMark() {
  const target = indexOf(currentLang())
  const [at, setAt] = useState(shown)
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      shown = target
      setAt(target)
    })
    return () => cancelAnimationFrame(frame)
  }, [target])
  return (
    <span className="lang-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="24" height="24">
        <circle cx="12" cy="12" r="10" />
        <path d="M6.4 3.7c3.2 1.5 8 1.5 11.2 0M6.4 20.3c3.2-1.5 8-1.5 11.2 0" />
      </svg>
      <span className="lang-mark__band">
        {LANGS.map((l, i) => (
          <b key={l.code} data-side={i === at ? undefined : i < at ? 'before' : 'after'}>
            {l.letter}
          </b>
        ))}
      </span>
    </span>
  )
}

/** `rail` is a line in the sidebar, `bar` an icon in the top bar, `gate` a small button on the sign-in page. */
export function LanguageSwitch({ look }: { look: 'rail' | 'bar' | 'gate' }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const now = languageOf(currentLang())
  const close = useCallback((focus = true) => {
    setOpen(false)
    if (focus) trigger.current?.focus({ preventScroll: true })
  }, [])

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={look === 'rail' ? 'pick lang-btn' : look === 'bar' ? 'icon-btn lang-btn' : 'q-btn lang-btn lang-btn--gate'}
        data-lang-switch={look}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${tr('Language')}: ${now.name}`}
        title={look === 'gate' ? undefined : tr('Language')}
        onClick={() => setOpen((o) => !o)}
      >
        <LanguageMark />
        {look !== 'bar' && (
          <span className="rail__label" lang={now.code}>
            {now.name}
          </span>
        )}
      </button>
      {open && <LanguageMenu id={id} anchor={trigger} look={look} onClose={close} />}
    </>
  )
}

function LanguageMenu({ id, anchor, look, onClose }: { id: string; anchor: { current: HTMLButtonElement | null }; look: 'rail' | 'bar' | 'gate'; onClose: (focus?: boolean) => void }) {
  const panel = useRef<HTMLDivElement>(null)
  const current = indexOf(currentLang())
  // What the globe looks at: the language under the pointer or the keyboard, else the current one
  const [aim, setAim] = useState(current)
  const [chosen, setChosen] = useState(current)
  const [failed, setFailed] = useState<string | null>(null)
  const busy = useRef(false)

  useLayoutEffect(() => {
    const m = panel.current
    const a = anchor.current
    if (!m || !a) return
    const place = () => {
      const r = a.getBoundingClientRect()
      const w = m.offsetWidth
      const h = m.offsetHeight
      const gap = 8
      const clampX = (x: number) => Math.max(gap, Math.min(x, window.innerWidth - w - gap))
      let x: number
      let y: number
      if (look === 'rail') {
        // Beside the sidebar, its foot in line with the button
        const rail = (a.closest('.rail') ?? a).getBoundingClientRect()
        x = clampX(isRtl() ? rail.left - w - gap : rail.right + gap)
        y = Math.max(gap, Math.min(r.bottom - h + 12, window.innerHeight - h - gap))
      } else {
        x = clampX(isRtl() ? r.left : r.right - w)
        y = Math.min(r.bottom + gap, Math.max(gap, window.innerHeight - h - gap))
      }
      m.style.left = `${x}px`
      m.style.top = `${y}px`
      m.style.transformOrigin = `${r.left + r.width / 2 - x}px ${r.top + r.height / 2 - y}px`
    }
    if (m.showPopover && !m.matches(':popover-open')) m.showPopover()
    place()
    m.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true })
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [anchor, look])

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) onClose(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [anchor, onClose])

  const pick = async (i: number) => {
    if (busy.current) return
    const to = LANGS[i]
    if (i === current) return onClose()
    busy.current = true
    setFailed(null)
    setChosen(i)
    setAim(i)
    // While the texts load the globe turns there. Under a finger it hasn't turned yet, so it gets a moment.
    const turned = new Promise((done) => setTimeout(done, reducedMotion() ? 0 : aim === i ? 120 : 420))
    try {
      const [use] = await Promise.all([loadLang(to.code), turned])
      const y = window.scrollY
      wipePage(() => {
        flushSync(use)
        window.scrollTo(0, y)
        // The page was drawn again: the keyboard goes back to the same button
        document.querySelector<HTMLElement>(`[data-lang-switch="${look}"]`)?.focus({ preventScroll: true })
      }, to.dir === 'rtl')
    } catch {
      setChosen(current)
      setFailed(to.name)
    }
    busy.current = false
  }

  const onKey = (e: KeyboardEvent) => {
    const items = [...(panel.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    const to = e.key === 'ArrowDown' ? (i + 1) % items.length : e.key === 'ArrowUp' ? (i - 1 + items.length) % items.length : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null
    if (to != null) {
      e.preventDefault()
      items[to].focus()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    } else if (e.key === 'Tab') onClose(false)
  }

  return (
    <div ref={panel} id={id} className="lang-menu" role="menu" aria-label={tr('Language')} popover="manual" onKeyDown={onKey} onPointerLeave={() => !busy.current && setAim(chosen)}>
      <div className="picks picks--stack lang-menu__list">
        <Indicator />
        {LANGS.map((l, i) => {
          const english = tr(l.english)
          return (
            <button
              key={l.code}
              type="button"
              role="menuitemradio"
              className="pick lang-menu__item"
              aria-checked={i === chosen}
              tabIndex={i === chosen ? 0 : -1}
              onPointerEnter={(e) => e.pointerType === 'mouse' && !busy.current && setAim(i)}
              onFocus={() => !busy.current && setAim(i)}
              onClick={() => void pick(i)}
            >
              <span className="lang-menu__words">
                <span className="lang-menu__name" lang={l.code}>
                  <bdi>{l.name}</bdi>
                </span>
                {english !== l.name && <small className="soft">{english}</small>}
              </span>
              <span className="lang-menu__tick" aria-hidden="true">
                <Icon name="check" size={18} />
              </span>
            </button>
          )
        })}
      </div>
      <Globe places={PLACES} at={aim} from={current} />
      {failed && (
        <p className="error small lang-menu__error" role="alert">
          {failed} didn't load. Check the connection and try again.
        </p>
      )}
    </div>
  )
}
