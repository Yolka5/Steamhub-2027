import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router-dom'
import { big, fly, pressedPic } from '../lab/fly'
import { fmtMm, partName, partNo, type Part } from '../lib/mfg'
import { reducedMotion } from '../lib/motion'
import { can3d, drawSolid, fitScale, restTurn, tintOf, turned, type Turn } from '../lib/solid/draw'
import { loadSolid } from '../lib/solid/load'
import type { Mesh } from '../lib/solid/mesh'
import { partThumb } from '../lib/thumb'
import { Icon } from './Icon'
import { Sheet } from './ui'
import { tr } from '../lib/i18n'

/** What a 3D view needs to know about a part. */
export interface SolidPart {
  geometry_path: string | null
  /** For stock, which has sizes instead of a file: builds it. `id` tells one from another. */
  make?: () => Mesh
  id?: string
  name: string
  material?: string | null
  machine?: string | null
}

const MAX_ZOOM = 12

/**
 * A part in 3D: drag to turn it, two fingers or the wheel to zoom, double tap to put it back.
 * On a page it leaves up and down to scrolling; `free` (the big view) takes every direction.
 */
export function SolidView({ part, free = false, className = '', onExpand }: { part: SolidPart; free?: boolean; className?: string; onExpand?: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [mesh, setMesh] = useState<Mesh | null>(null)
  const [failed, setFailed] = useState(false)
  const [line, setLine] = useState<string | null>(null)
  const [touched, setTouched] = useState(false)
  const path = part.geometry_path
  const source = path ?? (part.make ? `made:${part.id ?? part.name}` : null)
  const make = useRef(part.make)
  make.current = part.make
  const [tint, shine] = tintOf(part.material ?? '', part.machine ?? '')

  const v = useRef({ turn: null as Turn | null, zoom: 1, shift: [0, 0] as [number, number], spin: [0, 0] as [number, number], raf: 0, intro: 0, held: false })

  // Only once it's near the screen: a page of drawings doesn't load every shape at once
  useEffect(() => {
    const el = box.current
    if (!el || !source) return
    let stop = false
    setMesh(null)
    setFailed(false)
    setLine(null)
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return
        io.disconnect()
        // The line picture stands in while the shape loads, and stays when it can't be shown
        if (path) partThumb(path, part.name).then((s) => !stop && setLine(s))
        if (!can3d()) return setFailed(true)
        if (!path) return setMesh(make.current!())
        loadSolid(path).then(
          (m) => !stop && setMesh(m),
          () => !stop && setFailed(true),
        )
      },
      { rootMargin: '200px' },
    )
    io.observe(el)
    return () => {
      stop = true
      io.disconnect()
    }
  }, [source, path, part.name])

  const paint = useCallback(() => {
    const c = canvas.current
    const s = v.current
    if (!c || !mesh || !s.turn || !c.width) return
    const rest = restTurn(mesh)
    // Sized by how it first lies, and only smaller when a turn would push it over the edge
    // On a page, room for the words under it
    const room = c.height - (free ? 0 : 36 * (c.width / (c.clientWidth || 1)))
    const scale = Math.min(fitScale(mesh, rest, c.width, room), fitScale(mesh, s.turn, c.width, c.height, 0.94)) * s.zoom
    const d = c.width / (c.clientWidth || 1)
    if (!drawSolid(c, mesh, { turn: s.turn, scale, tint, shine, shift: [s.shift[0] * d, s.shift[1] * d] })) setFailed(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesh, tint.join(), shine, free])

  const ask = useCallback(() => {
    const s = v.current
    if (s.raf) return
    const step = (now: number) => {
      s.raf = 0
      let more = false
      if (s.intro && mesh) {
        const t = Math.min(1, (now - s.intro) / 900)
        const left = (1 - t) ** 4
        s.turn = turned(restTurn(mesh), -1.1 * left, -0.25 * left)
        if (t < 1) more = true
        else s.intro = 0
      } else if (!s.held && Math.abs(s.spin[0]) + Math.abs(s.spin[1]) > 0.0012 && s.turn) {
        s.turn = turned(s.turn, s.spin[0], s.spin[1])
        s.spin = [s.spin[0] * 0.94, s.spin[1] * 0.94]
        more = true
      }
      paint()
      if (more) s.raf = requestAnimationFrame(step)
    }
    s.raf = requestAnimationFrame(step)
  }, [mesh, paint])

  useEffect(() => {
    const el = box.current
    const c = canvas.current
    const s = v.current
    if (!el || !c || !mesh) return
    s.turn = restTurn(mesh)
    s.zoom = 1
    s.shift = [0, 0]
    s.spin = [0, 0]
    s.intro = reducedMotion() ? 0 : performance.now()
    const fit = () => {
      const d = Math.min(devicePixelRatio || 1, 2)
      c.width = Math.round(el.clientWidth * d)
      c.height = Math.round(el.clientHeight * d)
      ask()
    }
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    fit()
    return () => {
      ro.disconnect()
      cancelAnimationFrame(s.raf)
      s.raf = 0
    }
  }, [mesh, ask])

  const reset = () => {
    const s = v.current
    if (!mesh) return
    s.zoom = 1
    s.shift = [0, 0]
    s.spin = [0, 0]
    s.turn = restTurn(mesh)
    s.intro = 0
    ask()
  }
  const zoomBy = useCallback(
    (k: number) => {
      const s = v.current
      s.zoom = Math.min(MAX_ZOOM, Math.max(0.5, s.zoom * k))
      ask()
    },
    [ask],
  )

  // The wheel zooms the big view. On a page it keeps scrolling the page.
  useEffect(() => {
    const el = box.current
    if (!el || !free) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016)))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [free, zoomBy])

  const fingers = useRef(new Map<number, [number, number]>())
  const down = (e: React.PointerEvent) => {
    if (!mesh || (e.target as Element).closest('button')) return
    fingers.current.set(e.pointerId, [e.clientX, e.clientY])
    canvas.current?.setPointerCapture?.(e.pointerId)
    v.current.spin = [0, 0]
    v.current.intro = 0
    v.current.held = true
    setTouched(true)
  }
  const move = (e: React.PointerEvent) => {
    const all = fingers.current
    const was = all.get(e.pointerId)
    const s = v.current
    if (!was || !s.turn) return
    const dx = e.clientX - was[0]
    const dy = e.clientY - was[1]
    if (all.size > 1) {
      const other = [...all].find(([id]) => id !== e.pointerId)![1]
      const before = Math.hypot(was[0] - other[0], was[1] - other[1])
      const now = Math.hypot(e.clientX - other[0], e.clientY - other[1])
      s.shift = [s.shift[0] + dx / 2, s.shift[1] + dy / 2]
      if (before > 10) zoomBy(now / before)
    } else if (e.shiftKey || e.buttons === 2 || e.buttons === 4) {
      s.shift = [s.shift[0] + dx, s.shift[1] + dy]
    } else {
      const k = 0.0095 / Math.max(1, Math.sqrt(s.zoom))
      s.turn = turned(s.turn, dx * k, dy * k)
      s.spin = [s.spin[0] * 0.3 + dx * k * 0.7, s.spin[1] * 0.3 + dy * k * 0.7]
    }
    all.set(e.pointerId, [e.clientX, e.clientY])
    ask()
  }
  const lastMove = useRef(0)
  const up = (e: React.PointerEvent) => {
    if (!fingers.current.delete(e.pointerId)) return
    v.current.held = fingers.current.size > 0
    // Held still before letting go: it stays where it was put
    if (fingers.current.size || reducedMotion() || performance.now() - lastMove.current > 80) v.current.spin = [0, 0]
    ask()
  }

  if (!source) return null
  return (
    <div
      ref={box}
      className={`solid${free ? ' solid--free' : ''}${mesh ? ' is-ready' : ''} ${className}`}
      role="img"
      tabIndex={0}
      aria-label={`${part.name} in 3D. Arrow keys turn it.`}
      onPointerDown={down}
      onPointerMove={(e) => {
        lastMove.current = performance.now()
        move(e)
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onContextMenu={(e) => free && e.preventDefault()}
      onDoubleClick={reset}
      onKeyDown={(e) => {
        const s = v.current
        const to = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.2], ArrowDown: [0, 0.2] }[e.key]
        if (to && s.turn) {
          e.preventDefault()
          e.stopPropagation()
          s.intro = 0
          s.turn = turned(s.turn, to[0], to[1])
          ask()
        } else if (e.key === '+' || e.key === '=') zoomBy(1.25)
        else if (e.key === '-') zoomBy(0.8)
      }}
    >
      {line && !mesh && <span className="solid__line" dangerouslySetInnerHTML={{ __html: line }} />}
      <canvas ref={canvas} />
      {failed && <span className="solid__note">{can3d() ? "The 3D view didn't load" : "This device can't show 3D"}</span>}
      {mesh && !touched && <span className="solid__hint">{!free ? 'Drag to turn' : matchMedia('(pointer: coarse)').matches ? 'Drag to turn, pinch to zoom, double tap to reset' : 'Drag to turn, scroll to zoom, double click to reset'}</span>}
      {onExpand && mesh && (
        <button type="button" className="icon-btn solid__big" aria-label="Open the 3D view big" onClick={onExpand}>
          <Icon name="expand" size={18} />
        </button>
      )}
    </div>
  )
}

// ---------- The big view, opened from any picture ----------

export type OpenPart = SolidPart & {
  /** Stock: its size in words, a note under it, and its own page. */
  line?: string
  note?: string
  to?: string
} & Partial<Pick<Part, 'id' | 'part_no' | 'size' | 'shown_name' | 'cls' | 'qty'>>

let shown: OpenPart | null = null
const listeners = new Set<() => void>()
let cameFrom: HTMLElement | null = null
const stage = () => document.querySelector<HTMLElement>('dialog[open] .solid-sheet .solid')
/** Opens a part big, over whatever is on screen: the picture that was pressed grows into it, and goes back on closing. */
export function openSolid(part: OpenPart | null) {
  if (part === shown) return
  const change = () => {
    shown = part
    listeners.forEach((f) => f())
  }
  if (part) {
    cameFrom = pressedPic()
    fly(cameFrom, change, stage)
  } else {
    const home = cameFrom
    cameFrom = null
    if (home?.isConnected && big(home)) fly(stage(), change, () => home)
    else change()
  }
}
const watch = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}

const titleOf = (p: OpenPart) => {
  const name = p.size ? partName(p as Part) : p.shown_name || p.name
  return p.part_no != null ? `${partNo(p as Part)} ${name}` : name
}

/** One for the whole site, in App. */
export function SolidSheet() {
  const part = useSyncExternalStore(watch, () => shown)
  const nav = useNavigate()
  const close = () => openSolid(null)
  const to = part?.make ? part.to : part?.id && `/manufacturing/p/${part.id}`
  return (
    <Sheet open={!!part} onClose={close} title={part ? titleOf(part) : ''} wide>
      {part && (
        <div className="solid-sheet">
          <SolidView part={part} free />
          <div className="solid-sheet__foot">
            <p className="num">
              {part.line && <strong>{part.line}</strong>}
              {part.size && part.size.length === 3 && <strong>{part.size.map(fmtMm).join(' × ')} mm</strong>}
              <span className="soft">{[part.material, tr(part.machine), part.qty ? `×${part.qty}` : ''].filter(Boolean).join(' · ')}</span>
              {part.note && <span className="soft">{part.note}</span>}
            </p>
            {to && location.pathname !== to && (
              <button
                type="button"
                className="q-btn q-btn--main"
                onClick={() => {
                  cameFrom = null
                  close()
                  nav(to)
                }}
              >
                {part.make ? 'Open piece' : 'Open part'}
              </button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  )
}
