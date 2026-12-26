import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { WORDS, type Lang } from './catalog'

// Kept out of the JSX: each language is written in itself, whatever language Steamhub is in
const SIDES: { lang: Lang; name: string }[] = [
  { lang: 'en', name: 'English' },
  { lang: 'he', name: 'עברית' },
]

/**
 * Both languages, each in its own letters, and one dark piece that slides between them. The words
 * under it turn white exactly along its edge. It can be pressed, dragged or moved with the arrows.
 */
export function Toggle({ lang, onFlip }: { lang: Lang; onFlip: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const from = useRef<{ x: number; at: number; now: number; moved: boolean } | null>(null)
  const at = lang === 'en' ? 0 : 1

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button) return
    from.current = { x: e.clientX, at, now: at, moved: false }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const f = from.current
    const el = box.current!
    if (!f) return
    const dx = e.clientX - f.x
    if (!f.moved && Math.abs(dx) < 5) return
    // Captured, so letting go of a drag doesn't also press a word
    if (!f.moved) el.setPointerCapture(e.pointerId)
    f.moved = true
    f.now = Math.min(1, Math.max(0, f.at + dx / (el.clientWidth / 2)))
    el.dataset.held = ''
    el.style.setProperty('--a', String(f.now))
    el.style.setProperty('--b', String(f.now))
  }
  const go = (to: number) => {
    if (to === at) return
    box.current!.dataset.at = String(to)
    onFlip()
  }
  const up = () => {
    const f = from.current
    const el = box.current!
    from.current = null
    if (!f?.moved) return
    delete el.dataset.held
    el.style.removeProperty('--a')
    el.style.removeProperty('--b')
    go(Math.round(f.now))
  }
  const key = (e: KeyboardEvent) => {
    const to = { ArrowLeft: 0, ArrowRight: 1 }[e.key]
    if (to === undefined || to === at) return
    e.preventDefault()
    go(to)
    box.current!.querySelectorAll('button')[to].focus()
  }
  return (
    <div ref={box} className="hbx-toggle" role="radiogroup" aria-label={WORDS[lang].lang} dir="ltr" data-at={at} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
      {SIDES.map((s, i) => (
        <button key={s.lang} type="button" role="radio" lang={s.lang} aria-checked={i === at} tabIndex={i === at ? 0 : -1} onClick={() => go(i)}>
          {s.name}
        </button>
      ))}
      <span className="hbx-toggle__over" aria-hidden="true">
        {SIDES.map((s) => <span key={s.lang} lang={s.lang}>{s.name}</span>)}
      </span>
    </div>
  )
}
