import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Ic, type BbIcon } from './icons'
import { come, go } from './motion'

/** Esc, arrows and a press outside, for an open menu. */
function useMenu(open: boolean, box: RefObject<HTMLElement | null>, shut: () => void, back?: () => void) {
  const now = useRef({ shut, back })
  useLayoutEffect(() => {
    now.current = { shut, back }
  })
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && now.current.shut()
    // Before the board gets the key
    const key = (e: KeyboardEvent) => {
      const all = [...(box.current?.querySelectorAll<HTMLElement>('.bb-pop:not(.bb-ghost) button') ?? [])]
      const i = all.indexOf(document.activeElement as HTMLElement)
      if (e.key === 'Escape') {
        now.current.shut()
        now.current.back?.()
      } else if (e.key === 'ArrowDown') all[(i + 1) % all.length]?.focus()
      else if (e.key === 'ArrowUp') all[(i - 1 + all.length) % all.length]?.focus()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('keydown', key, true)
    }
  }, [open, box])
}

/** The list itself. It grows out of its button or the mouse, and goes back there. */
function Panel({ label, children }: { label: string; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const e = el.current!
    come(e, { opacity: 0, scale: 0.88 }, 240)
    return () => go(e, { opacity: 0, scale: 0.92 }, 120)
  }, [])
  return <div ref={el} className="bb-pop" role="menu" aria-label={label}>{children}</div>
}

/** A button at the top that opens a small list under it. */
export function Pop({ icon, label, className, children }: { icon: BbIcon; label: string; className?: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useMenu(open, box, () => setOpen(false), () => button.current?.focus())
  return (
    <div className="bb-popper" ref={box}>
      <button ref={button} type="button" className={className} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Ic name={icon} /></button>
      {open && <Panel label={label}>{children(() => setOpen(false))}</Panel>}
    </div>
  )
}

/** The same list where the right button was pressed. */
export function MenuAt({ x, y, label, onClose, children }: { x: number; y: number; label: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useMenu(true, box, onClose)
  useLayoutEffect(() => {
    // Beside the mouse, on whichever side has room
    const e = box.current!
    const m = e.querySelector<HTMLElement>('.bb-pop')!
    const room = e.parentElement!
    const [w, h, W, H] = [m.offsetWidth, m.offsetHeight, room.clientWidth, room.clientHeight]
    const left = Math.max(8, x + w + 8 > W ? x - w : x)
    const top = Math.max(8, Math.min(y, H - h - 8))
    e.style.translate = `${left}px ${top}px`
    m.style.transformOrigin = `${x - left}px ${y - top}px`
  }, [x, y])
  return <div className="bb-at" ref={box}><Panel label={label}>{children}</Panel></div>
}

export function PopItem({ icon, onClick, children, hint }: { icon: BbIcon; onClick: () => void; children: ReactNode; hint?: string }) {
  return <button type="button" role="menuitem" className="bb-popitem" onClick={onClick}><Ic name={icon} /><span>{children}</span>{hint && <small>{hint}</small>}</button>
}
