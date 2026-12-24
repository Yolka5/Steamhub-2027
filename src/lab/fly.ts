import { flushSync } from 'react-dom'
import { labOn, press } from './state'

export const big = (el: Element | null | undefined) => {
  if (!el) return false
  const r = el.getBoundingClientRect()
  return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight
}

/** The picture the last press was on, if it was just now. */
export const pressedPic = () => (performance.now() - press.at < 1200 ? (press.target?.closest<HTMLElement>('.thumb, .solid, .card__visual, .piece__visual') ?? null) : null)

/** `change` opens or closes a window; the picture flies from where it is to where it ends up. */
export function fly(from: HTMLElement | null, change: () => void, to: () => HTMLElement | null) {
  const root = document.documentElement
  if (!from || !big(from) || !document.startViewTransition || !labOn() || root.dataset.nav || root.dataset.fly) return change()
  from.style.viewTransitionName = 'lab-pic'
  root.dataset.fly = ''
  let end: HTMLElement | null = null
  const t = document.startViewTransition(() => {
    flushSync(change)
    from.style.viewTransitionName = ''
    end = to()
    if (big(end)) end!.style.viewTransitionName = 'lab-pic'
  })
  t.ready.catch(() => {})
  t.finished
    .catch(() => {})
    .finally(() => {
      from.style.viewTransitionName = ''
      if (end) end.style.viewTransitionName = ''
      delete root.dataset.fly
    })
}
