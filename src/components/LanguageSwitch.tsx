import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { currentLang, isRtl, LANGS, languageOf, loadLang, tr, type Lang } from '../lib/i18n'
import { reducedMotion, wipePage } from '../lib/motion'
import { Flag } from './Flag'
import { Globe, type Place, type Travel } from './Globe'
import { Icon } from './Icon'
import { Indicator } from './Indicator'

// The language changer: the current language's flag, round like a ball. It opens a menu with a
// dotted globe that turns to where each language is spoken, and a choice wipes the page over to the
// new language in the direction it reads: Hebrew comes in from the right, the others from the left.

/** London, Paris, Oslo, Moscow and Haifa. Same order as LANGS. */
const PLACES: Place[] = [
  { lat: 51.5, lon: -0.1 },
  { lat: 48.9, lon: 2.4 },
  { lat: 59.9, lon: 10.7 },
  { lat: 55.7, lon: 37.6 },
  { lat: 32.8, lon: 35 },
]
const indexOf = (code: Lang) => LANGS.findIndex((l) => l.code === code)

/** The flag shown before the last change. Pages are drawn again in the new language, and the ball rolls on from here. */
let shown = indexOf(currentLang())

/** The round flag. After a change the old one rolls out of the ball and the new one rolls in. */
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
    <span className="flag-ball lang-mark" aria-hidden="true">
      {LANGS.map((l, i) => (
        <span key={l.code} className="lang-mark__flag" data-side={i === at ? undefined : i < at ? 'before' : 'after'}>
          <Flag lang={l.code} />
        </span>
      ))}
    </span>
  )
}

/** `rail` is a line in the sidebar, `bar` an icon in the top bar, `gate` a small button on the sign-in page. */
export function LanguageSwitch({ look }: { look: 'rail' | 'bar' | 'gate' }) {
  // While it closes the menu is still there, on its way back into the flag
  const [menu, setMenu] = useState<'open' | 'closing' | null>(null)
  const open = menu === 'open'
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const now = languageOf(currentLang())
  const close = useCallback((focus = true) => {
    setMenu((m) => m && 'closing')
    if (focus) trigger.current?.focus({ preventScroll: true })
  }, [])
  const gone = useCallback(() => setMenu(null), [])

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
        onClick={() => setMenu((m) => (m === 'open' ? 'closing' : 'open'))}
      >
        <LanguageMark />
        {look !== 'bar' && (
          <span className="rail__label" lang={now.code}>
            {now.name}
          </span>
        )}
      </button>
      {menu && <LanguageMenu id={id} anchor={trigger} look={look} closing={!open} onClose={close} onGone={gone} />}
    </>
  )
}

interface MenuProps {
  id: string
  anchor: { current: HTMLButtonElement | null }
  look: 'rail' | 'bar' | 'gate'
  closing: boolean
  onClose: (focus?: boolean) => void
  /** It has closed, so it can be taken away. */
  onGone: () => void
}

function LanguageMenu({ id, anchor, look, closing, onClose, onGone }: MenuProps) {
  const panel = useRef<HTMLDivElement>(null)
  const current = indexOf(currentLang())
  // What the globe looks at: the language under the pointer or the keyboard, else the current one
  const [aim, setAim] = useState(current)
  const [chosen, setChosen] = useState(current)
  const [failed, setFailed] = useState<string | null>(null)
  const busy = useRef(false)
  const travel = useRef<Travel>(async () => {})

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

  // Closing: the menu rounds off like the ball and shrinks into the flag, which takes it with a small
  // bounce. Pressed again on the way, it turns round and opens from where it is.
  const leaving = useRef<Animation | null>(null)
  useLayoutEffect(() => {
    const m = panel.current
    if (!m || (!closing && !leaving.current)) return
    const still = reducedMotion()
    const a = (leaving.current ??= m.animate(
      still
        ? [{ opacity: 0 }]
        : [
            { clipPath: 'inset(-48px round 48px)', offset: 0 },
            { opacity: 1, offset: 0.78 },
            { clipPath: 'inset(8% 20% round 50%)', transform: 'scale(0.12)', opacity: 0 },
          ],
      { duration: still ? 150 : 300, easing: still ? 'ease' : 'cubic-bezier(0.35, 0.1, 0.2, 1)', fill: 'forwards' },
    ))
    a.playbackRate = closing ? 1 : -1
    a.onfinish = () => {
      if (!closing) {
        a.cancel()
        leaving.current = null
        return
      }
      if (!still) anchor.current?.querySelector('.lang-mark')?.animate({ scale: ['1', '1.18', '1'] }, { duration: 280, easing: 'ease-out' })
      onGone()
    }
    a.play()
  }, [closing, anchor, onGone])

  useEffect(() => {
    if (closing) return
    const onDown = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) onClose(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [anchor, closing, onClose])

  const pick = async (i: number) => {
    if (busy.current) return
    const to = LANGS[i]
    if (i === current) return onClose()
    busy.current = true
    setFailed(null)
    setChosen(i)
    setAim(i)
    // The globe gets there first, then the page changes. The texts load on the way.
    try {
      const [use] = await Promise.all([loadLang(to.code), travel.current(i)])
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
    <div ref={panel} id={id} className="lang-menu" inert={closing} role="menu" aria-label={tr('Language')} popover="manual" onKeyDown={onKey} onPointerLeave={() => !busy.current && setAim(chosen)}>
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
              <span className="flag-ball lang-menu__flag" aria-hidden="true">
                <Flag lang={l.code} />
              </span>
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
      <Globe places={PLACES} at={aim} from={current} travel={travel} />
      {failed && (
        <p className="error small lang-menu__error" role="alert">
          {failed} didn't load. Check the connection and try again.
        </p>
      )}
    </div>
  )
}
