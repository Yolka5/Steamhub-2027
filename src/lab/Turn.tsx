import { Component, createRef, type ReactNode } from 'react'
import { isRtl } from '../lib/i18n'
import { DRAWER, labOn } from './state'

/** A calendar page: another month slides in from the side it lies on, and pushes this one out. */
export class Turn extends Component<{ month: string; children: ReactNode }> {
  box = createRef<HTMLDivElement>()

  getSnapshotBeforeUpdate(prev: { month: string }): Element | null {
    const el = this.box.current
    if (prev.month === this.props.month || !el || !labOn()) return null
    return el.firstElementChild!.cloneNode(true) as Element
  }

  componentDidUpdate(prev: { month: string }, _: unknown, old: Element | null) {
    const el = this.box.current
    if (!old || !el) return
    el.querySelector(':scope > .lab-turned')?.remove()
    const side = (this.props.month > prev.month ? 1 : -1) * (isRtl() ? -1 : 1)
    const timing = { duration: 380, easing: DRAWER }
    old.classList.add('lab-turned')
    old.setAttribute('aria-hidden', 'true')
    old.setAttribute('inert', '')
    el.append(old)
    el.classList.add('is-turning')
    el.firstElementChild!.animate({ transform: [`translateX(${side * 100}%)`, 'none'] }, timing)
    old
      .animate({ transform: ['none', `translateX(${side * -100}%)`], opacity: [1, 0.3] }, timing)
      .finished.catch(() => {})
      .finally(() => {
        old.remove()
        if (!el.querySelector(':scope > .lab-turned')) el.classList.remove('is-turning')
      })
  }

  render() {
    return (
      <div ref={this.box} className="lab-turn">
        <div>{this.props.children}</div>
      </div>
    )
  }
}
