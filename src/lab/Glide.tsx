import { Component, type ReactNode } from 'react'
import { DRAWER, labOn, OUT, press, seen } from './state'

// When a list changes order, or a card moves to another list, every row glides from where it was to
// where it is now, so you see where the thing you pressed went. Rows carry data-glide with their id.

type Was = Map<string, { el: HTMLElement; list: Element | null; r: DOMRect }>

/** How long a finished row stays, ticked, before it goes and the others close up. */
const STAY = 170

let up = { x: 0, y: 0 }
addEventListener('pointerup', (e) => (up = { x: e.clientX, y: e.clientY }), { capture: true, passive: true })

const near = (r: DOMRect) => r.bottom > -60 && r.top < innerHeight + 60
/** Results that change under a search field aren't a move: typing shouldn't set the list flying. */
const typing = () => !!document.activeElement?.matches('input:not([type=checkbox], [type=radio]), textarea')

/** A card that no longer fits the filter shrinks away where it was. */
function vanish(card: HTMLElement, list: Element, r: DOMRect) {
  const el = card.cloneNode(true) as HTMLElement
  el.removeAttribute('data-glide')
  el.setAttribute('aria-hidden', 'true')
  el.setAttribute('inert', '')
  Object.assign(el.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', transform: 'none', pointerEvents: 'none' })
  seen.add(el)
  list.prepend(el)
  el.animate({ opacity: [1, 0], transform: ['none', 'scale(0.9)'] }, { duration: 220, easing: OUT, fill: 'both' })
    .finished.catch(() => {})
    .finally(() => el.remove())
}

function leave(row: HTMLElement, list: Element, r: DOMRect) {
  const el = row.cloneNode(true) as HTMLElement
  el.removeAttribute('data-glide')
  el.removeAttribute('id')
  el.setAttribute('aria-hidden', 'true')
  el.setAttribute('inert', '')
  for (const box of el.querySelectorAll<HTMLInputElement>('input[type=checkbox]')) box.checked = true
  Object.assign(el.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', zIndex: '4', pointerEvents: 'none' })
  seen.add(el)
  list.append(el)
  const away = document.documentElement.dir === 'rtl' ? -40 : 40
  el.animate({ opacity: [1, 0], transform: ['none', `translateX(${away}px)`] }, { duration: 260, delay: STAY, easing: OUT, fill: 'both' })
    .finished.catch(() => {})
    .finally(() => el.remove())
  return true
}

/**
 * `order` says which rows are where. Positions are only read when it changes.
 * `sift`: another filter was picked, so many cards go and come at once.
 */
export class Glide extends Component<{ order: string; sift?: boolean; children: ReactNode }> {
  getSnapshotBeforeUpdate(prev: { order: string }): Was | null {
    if (prev.order === this.props.order || !labOn() || typing()) return null
    const was: Was = new Map()
    for (const el of document.querySelectorAll<HTMLElement>('[data-glide]')) {
      const r = el.getBoundingClientRect()
      if (this.props.sift || near(r)) was.set(el.dataset.glide!, { el, list: el.parentElement, r })
    }
    return was
  }

  componentDidUpdate(_: unknown, __: unknown, was: Was | null) {
    if (!was?.size) return
    if (this.props.sift) return this.sift(was)
    const pulled = performance.now() - press.at < 8000 && Math.hypot(up.x - press.x, up.y - press.y) > 40
    // The row that was pressed and is off the list now: it shows its tick, then slides away
    const pressed = performance.now() - press.at < 6000 ? press.target?.closest<HTMLElement>('[data-glide]')?.dataset.glide : undefined
    const gone = pressed && !document.querySelector(`[data-glide="${CSS.escape(pressed)}"]`) ? was.get(pressed) : undefined
    const left = !!gone?.list?.isConnected && leave(gone.el, gone.list, gone.r)
    const held = pulled ? press.target?.closest<HTMLElement>('[data-glide]')?.dataset.glide : undefined
    const moves: [HTMLElement, number, number, boolean][] = []
    for (const el of document.querySelectorAll<HTMLElement>('[data-glide]')) {
      const id = el.dataset.glide!
      const old = was.get(id)
      if (!old) continue
      const r = el.getBoundingClientRect()
      // Dragged: it comes from the finger, not from the place it left
      const from = held === id ? new DOMRect(up.x - r.width / 2, up.y - r.height / 2, r.width, r.height) : old.r
      const dx = from.left - r.left
      const dy = from.top - r.top
      // To another list React makes a new row
      const crossed = old.el !== el
      if (crossed) seen.add(el)
      if (Math.abs(dx) + Math.abs(dy) > 2 && (near(r) || crossed)) moves.push([el, dx, dy, crossed || held === id])
    }
    for (const [el, dx, dy, lead] of moves) {
      const at = `translate(${dx}px, ${dy}px)`
      if (!lead) {
        el.animate({ transform: [at, 'none'] }, { duration: 380, delay: left ? STAY : 0, easing: DRAWER, fill: 'backwards' })
        continue
      }
      // The one that changed lists is lifted over the others and set down
      el.classList.add('lab-lifted')
      el.animate([{ transform: at }, { transform: `translate(${dx * 0.35}px, ${dy * 0.35 - 6}px) scale(1.03)`, offset: 0.45 }, { transform: 'none' }], { duration: 560, easing: DRAWER })
        .finished.catch(() => {})
        .finally(() => el.classList.remove('lab-lifted'))
    }
  }

  sift(was: Was) {
    const now = [...document.querySelectorAll<HTMLElement>('[data-glide]')].map((el) => ({ el, id: el.dataset.glide!, r: el.getBoundingClientRect() }))
    const here = new Set(now.map((n) => n.id))
    const list = now[0]?.el.parentElement
    if (list) for (const [id, old] of was) if (!here.has(id) && near(old.r)) vanish(old.el, list, old.r)
    let i = 0
    for (const { el, id, r } of now) {
      const old = was.get(id)
      if (!old || !near(r)) continue
      const dx = old.r.left - r.left
      const dy = old.r.top - r.top
      if (Math.abs(dx) + Math.abs(dy) < 2) continue
      const timing = { duration: 520, delay: Math.min(i++, 10) * 22, easing: DRAWER, fill: 'backwards' as const }
      // From far down the list it only comes the last bit
      if (near(old.r)) el.animate({ transform: [`translate(${dx}px, ${dy}px)`, 'none'] }, timing)
      else el.animate({ opacity: [0, 1], transform: [`translateY(${Math.sign(dy) * 160}px)`, 'none'] }, timing)
    }
  }

  render() {
    return this.props.children
  }
}
