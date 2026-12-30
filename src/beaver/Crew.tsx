import { useEffect, useRef } from 'react'
import type { Mate, Store } from './store'
import { usePeople } from '../lib/useMfg'
import type { View } from './view'
import { goodPicture } from './who'

// Everyone else's cursors. Positions arrive a few times a second and a spring carries each cursor
// between them, softer the further apart they come. Drawn straight to the page, not through React.

interface Spring {
  x: number
  v: number
}
interface Drawn {
  el: HTMLElement
  tag: HTMLElement
  words: HTMLElement
  x: Spring
  y: Spring
  tx: Spring
  ty: Spring
  off: Map<string, [number, number]>
  fresh: boolean
  quiet: number
}
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const pull = (s: Spring, to: number, w: number, c: number, dt: number) => {
  for (let i = 0; i < 4; i++) {
    s.v += ((w * w * (to - s.x) - c * s.v) * dt) / 4
    s.x += (s.v * dt) / 4
  }
  if (Math.abs(to - s.x) < 0.05 && Math.abs(s.v) < 1) {
    s.x = to
    s.v = 0
    return false
  }
  return true
}

export function Crew({ store, view }: { store: Store; view: View }) {
  const layer = useRef<HTMLDivElement>(null)
  const { people: team } = usePeople()
  const faces = useRef(new Map<string, string>())
  useEffect(() => {
    faces.current = new Map(team.flatMap((p) => (goodPicture(p.avatar) ? [[p.id, p.avatar!]] : [])))
  }, [team])
  useEffect(() => {
    const box = layer.current!
    const drawn = new Map<string, Drawn>()
    let raf = 0
    let last = 0

    const make = (m: Mate): Drawn => {
      const el = document.createElement('div')
      el.className = 'bb-who quiet'
      el.style.setProperty('--who', m.color)
      el.innerHTML = `<svg viewBox="0 0 32 32"><path class="rim" d="M6 6L25.5 12.8L16 16L12.8 25.5Z"/><path class="body" d="M6 6L25.5 12.8L16 16L12.8 25.5Z"/></svg><div class="bb-tag"><div><span class="bb-tagname"><bdi></bdi></span><div class="bb-words"><span dir="auto"></span></div></div></div>`
      el.querySelector('bdi')!.textContent = m.name
      const face = m.uid && faces.current.get(m.uid)
      if (face) {
        const img = new Image()
        img.referrerPolicy = 'no-referrer'
        img.alt = ''
        img.onerror = () => img.remove()
        img.src = face
        el.querySelector('.bb-tagname')!.prepend(img)
      }
      box.append(el)
      return { el, tag: el.querySelector('.bb-tag')!, words: el.querySelector('.bb-words')!, x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, tx: { x: 0, v: 0 }, ty: { x: 0, v: 0 }, off: new Map(), fresh: true, quiet: 0 }
    }
    const people = () => {
      for (const [id, d] of drawn)
        if (!store.mates.has(id)) {
          clearTimeout(d.quiet)
          d.el.remove()
          drawn.delete(id)
        }
      stir()
    }
    const cursors = () => {
      for (const m of store.mates.values()) {
        if (Number.isNaN(m.x)) continue
        let d = drawn.get(m.id)
        if (!d) drawn.set(m.id, (d = make(m)))
        if (d.fresh) {
          d.x.x = d.tx.x = m.x
          d.y.x = d.ty.x = m.y
          d.fresh = false
        }
        for (const id of d.off.keys()) if (!m.hold.includes(id)) d.off.delete(id)
        for (const id of m.hold)
          if (!d.off.has(id)) {
            const p = store.pos(id)
            d.off.set(id, [p[0] - d.x.x, p[1] - d.y.x])
          }
        d.el.classList.toggle('touch', m.touch)
        d.el.classList.toggle('holds', m.hold.length > 0)
        if (m.say) d.words.firstElementChild!.textContent = m.say
        d.words.classList.toggle('on', !!m.say)
        if (performance.now() - m.at < 100) {
          d.el.classList.remove('quiet')
          clearTimeout(d.quiet)
          if (!m.say) d.quiet = window.setTimeout(() => d!.el.classList.add('quiet'), 3500)
        }
      }
      stir()
    }
    const stir = () => {
      if (raf) return
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
    const frame = (now: number) => {
      raf = 0
      const dt = Math.min(0.034, Math.max(0, now - last) / 1000)
      last = now
      const r = box.getBoundingClientRect()
      let busy = false
      for (const [id, d] of drawn) {
        const m = store.mates.get(id)
        if (!m) continue
        const w = 2050 / m.every
        if (still()) {
          d.x.x = d.tx.x = m.x
          d.y.x = d.ty.x = m.y
        } else {
          const a = pull(d.x, m.x, w, 2 * w, dt)
          const b = pull(d.y, m.y, w, 2 * w, dt)
          const c = pull(d.tx, d.x.x, 15.5, 23, dt)
          const e = pull(d.ty, d.y.x, 15.5, 23, dt)
          busy ||= a || b || c || e
        }
        for (const [card, o] of d.off) store.carry(card, [d.x.x + o[0], d.y.x + o[1]])
        const sx = d.x.x * view.z + view.x
        const sy = d.y.x * view.z + view.y
        const cx = Math.max(6, Math.min(r.width - 14, sx))
        const cy = Math.max(64, Math.min(r.height - 84, sy))
        // Off the screen: the name waits at the edge, on their side
        d.el.classList.toggle('away', Math.abs(cx - sx) > 20 || Math.abs(cy - sy) > 20)
        d.el.style.transform = `translate3d(${cx}px,${cy}px,0)`
        const lx = Math.max(-14, Math.min(14, (d.tx.x - d.x.x) * view.z))
        const ly = Math.max(-10, Math.min(10, (d.ty.x - d.y.x) * view.z))
        d.tag.style.transform = `translate3d(${Math.min(14 + lx, r.width - cx - d.tag.offsetWidth - 6)}px,${Math.min(15 + ly, r.height - cy - d.tag.offsetHeight - 6)}px,0)`
      }
      if (busy) raf = requestAnimationFrame(frame)
    }
    const offs = [store.on('people', people), store.on('cursors', cursors), view.on(stir)]
    cursors()
    return () => {
      offs.forEach((f) => f())
      cancelAnimationFrame(raf)
      for (const d of drawn.values()) clearTimeout(d.quiet)
      box.replaceChildren()
    }
  }, [store, view])
  return <div className="bb-people" ref={layer} aria-hidden="true" />
}
