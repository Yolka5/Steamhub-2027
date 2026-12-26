import { useEffect, useRef } from 'react'
import { DRAWER, labOn } from './state'
import { sparks } from './sparks'

const TEETH = 20
const blade = (() => {
  const p = (r: number, a: number) => `${(24 + r * Math.cos(a)).toFixed(2)} ${(24 + r * Math.sin(a)).toFixed(2)}`
  const step = (2 * Math.PI) / TEETH
  // Raked teeth: a slow rise, then straight back down
  return Array.from({ length: TEETH }, (_, i) => `${i ? 'L' : 'M'}${p(20, i * step)}L${p(23.5, (i + 0.72) * step)}L${p(20, (i + 0.86) * step)}`).join('') + 'Z'
})()

/**
 * The piece in proportion: the saw comes down where the part ends, the two pieces come apart and the
 * length on what's left runs down to what to write on it. All in mm.
 */
export function CutScene({ from, cut, left, wait = 0 }: { from: number; cut: number; left: number; wait?: number }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el || !labOn()) return
    const [got, rest, saw] = [...el.children] as HTMLElement[]
    const count = rest.firstElementChild as HTMLElement
    const DOWN = 620
    const APART = wait + 240 + DOWN // The saw is back up at 1200, after the number has run down
    const h = got.offsetHeight
    saw.style.left = `${got.offsetLeft + got.offsetWidth}px`
    const all = [
      saw.animate(
        [
          { transform: `translate(-50%, ${-h * 1.5}px)`, opacity: 0, easing: DRAWER },
          { transform: `translate(-50%, ${-h * 0.95}px)`, opacity: 1, offset: 0.2, easing: 'cubic-bezier(0.45, 0, 0.55, 1)' },
          { transform: `translate(-50%, ${h * 0.35}px)`, opacity: 1, offset: 0.72, easing: DRAWER },
          { transform: `translate(-50%, ${-h * 1.3}px)`, opacity: 0 },
        ],
        { duration: 1200, delay: wait, fill: 'both' },
      ),
      saw.firstElementChild!.animate({ transform: ['none', 'rotate(1440deg)'] }, { duration: 1300, delay: wait }),
      got.animate({ transform: ['translateX(3px)', 'none'] }, { duration: 420, delay: APART, easing: DRAWER, fill: 'backwards' }),
      rest.animate({ transform: ['translateX(-3px)', 'none'] }, { duration: 420, delay: APART, easing: DRAWER, fill: 'backwards' }),
      got.lastElementChild!.animate({ opacity: [0, 1] }, { duration: 320, delay: APART, easing: 'ease', fill: 'backwards' }),
      got.firstElementChild!.animate({ opacity: [0, 1] }, { duration: 320, delay: APART, easing: 'ease', fill: 'backwards' }),
    ]
    let raf = 0
    count.textContent = String(from)
    const step = () => {
      const t = (all[0].currentTime as number | null) ?? 0
      if (t > wait + 330 && t < APART) {
        const r = saw.getBoundingClientRect()
        const bar = got.getBoundingClientRect()
        sparks(r.left + r.width / 2, Math.min(r.bottom, bar.bottom), 3, { angle: Math.PI * 0.85, spread: 0.9, speed: 330 })
      }
      const p = Math.max(0, Math.min(1, (t - APART) / 320))
      count.textContent = String(p < 1 ? Math.round(from + (left - from) * (1 - (1 - p) ** 3)) : left)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
      all.forEach((a) => a.cancel())
      count.textContent = String(left)
    }
  }, [from, cut, left, wait])

  return (
    <div ref={box} className="cutscene num" aria-hidden="true">
      <div className="cutscene__got" style={{ flexGrow: cut }}>
        <span>{cut}</span>
        <i />
      </div>
      <div className="cutscene__left" style={{ flexGrow: left }}>
        <span>{left}</span>
      </div>
      <div className="cutscene__saw">
        <svg viewBox="0 0 48 48">
          <path d={blade} />
          <circle cx="24" cy="24" r="11" />
          <circle cx="24" cy="24" r="3" />
        </svg>
      </div>
    </div>
  )
}
