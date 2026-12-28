import { Component, type ReactNode } from 'react'
import { DRAWER, labOn, press } from './state'

// Groups that fold: the card closes over its rows and what's under it follows, instead of the page
// jumping. A folding section carries data-fold with its id, and its first child is the line that stays.

type Was = Map<string, { h: number; rows: Element[] }>
const MS = 380
const pressed = () => performance.now() - press.at < 1200 && !!press.target?.closest('[data-folds]')

/** `folded` holds the ids that are closed. Only a press on something with data-folds moves: a jump to a group scrolls. */
export class Fold extends Component<{ folded: Set<string>; children: ReactNode }> {
  getSnapshotBeforeUpdate(prev: { folded: Set<string> }): Was | null {
    const { folded } = this.props
    if (prev.folded === folded || !labOn() || !pressed()) return null
    const was: Was = new Map()
    for (const el of document.querySelectorAll<HTMLElement>('[data-fold]')) {
      const id = el.dataset.fold!
      if (prev.folded.has(id) === folded.has(id)) continue
      const r = el.getBoundingClientRect()
      if (r.bottom > 0 && r.top < innerHeight) was.set(id, { h: r.height, rows: folded.has(id) ? [...el.children].slice(1).filter((c) => !c.classList.contains('lab-folding')) : [] })
    }
    return was
  }

  componentDidUpdate(_: unknown, __: unknown, was: Was | null) {
    if (!was?.size) return
    const now = [...document.querySelectorAll<HTMLElement>('[data-fold]')].filter((el) => was.has(el.dataset.fold!)).map((el) => ({ el, r: el.getBoundingClientRect() }))
    for (const { el, r } of now) {
      const { h, rows } = was.get(el.dataset.fold!)!
      const closing = r.height < h
      el.querySelector(':scope > .lab-folding')?.remove()
      let ghost: HTMLElement | null = null
      if (closing) {
        ghost = document.createElement('div')
        ghost.className = 'lab-folding'
        ghost.setAttribute('aria-hidden', 'true')
        ghost.setAttribute('inert', '')
        // What's past the bottom of the screen isn't seen closing
        ghost.append(...rows.map((c) => c.cloneNode(true)))
        for (const x of ghost.querySelectorAll('[id], [data-fold], [data-glide]')) for (const a of ['id', 'data-fold', 'data-glide']) x.removeAttribute(a)
        el.append(ghost)
      }
      // A long group only has to cover what's left of the screen
      const most = Math.max(60, innerHeight - r.top + 40)
      const [from, to] = [Math.min(h, closing ? most : h), Math.min(r.height, closing ? r.height : most)]
      const timing = { duration: MS, easing: DRAWER }
      el.classList.add('is-folding')
      el.animate({ height: [`${from}px`, `${to}px`] }, timing)
        .finished.catch(() => {})
        .finally(() => {
          ghost?.remove()
          if (!el.querySelector(':scope > .lab-folding')) el.classList.remove('is-folding')
        })
      if (ghost) ghost.animate({ opacity: [1, 0], transform: ['none', 'translateY(-10px)'] }, { ...timing, fill: 'forwards' })
      else [...el.children].slice(1).forEach((c) => c.animate({ opacity: [0, 1], transform: ['translateY(-14px)', 'none'] }, timing))
      el.querySelector('[data-folds] svg')?.animate({ transform: ['rotate(180deg)', 'none'] }, timing)
    }
  }

  render() {
    return this.props.children
  }
}
