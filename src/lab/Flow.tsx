import { Component, type ReactNode } from 'react'
import { DRAWER, labOn, OUT, press } from './state'

// The Gantt. A bar that moves pushes the ones that wait for it: they slide one after another, and the
// arrow between them lights up first, so the reason shows. Another zoom stretches the bars from where
// they were, and rows that open push the ones below down.
// Bars carry data-bar, rows data-row, arrows data-arrow ("from-to").

export interface Bar {
  id: string
  /** Its dates, as one text. */
  at: string
  /** What it waits for. */
  after: string[]
}
interface Props {
  zoom: string
  bars: Bar[]
  /** The rows, top to bottom. */
  rows: string
  children: ReactNode
}
type Was = { bars: Map<string, DOMRect>; rows: Map<string, number> }

const STEP = 170
const all = (what: string) => document.querySelectorAll<HTMLElement>(`.gantt [data-${what}]`)
const spread = 'cubic-bezier(0.65, 0, 0.2, 1)'

export class Flow extends Component<Props> {
  getSnapshotBeforeUpdate(prev: Props): Was | null {
    const p = this.props
    if (!labOn() || performance.now() - press.at > 8000) return null
    if (prev.zoom === p.zoom && prev.rows === p.rows && (prev.bars === p.bars || !this.moved(prev).size)) return null
    return {
      bars: new Map([...all('bar')].map((el) => [el.dataset.bar!, el.getBoundingClientRect()])),
      rows: new Map([...all('row')].map((el) => [el.dataset.row!, el.getBoundingClientRect().top])),
    }
  }

  /** Bars with new dates, and how far along the chain each one is. */
  moved(prev: Props) {
    const old = new Map(prev.bars.map((b) => [b.id, b.at]))
    const list = new Map(this.props.bars.filter((b) => old.has(b.id) && old.get(b.id) !== b.at).map((b) => [b.id, b]))
    const depth = new Map<string, number>()
    const far = (b: Bar, seen: string[]): number => {
      const known = depth.get(b.id)
      if (known != null) return known
      const n = Math.max(0, ...b.after.filter((id) => list.has(id) && !seen.includes(id)).map((id) => far(list.get(id)!, [...seen, b.id]) + 1))
      depth.set(b.id, n)
      return n
    }
    for (const b of list.values()) far(b, [])
    return depth
  }

  componentDidUpdate(prev: Props, _: unknown, was: Was | null) {
    // The page scrolls back to today after another zoom, so it's measured once that's done. Still before it's painted.
    if (was) queueMicrotask(() => this.play(prev, was))
  }

  play(prev: Props, was: Was) {
    const zoomed = prev.zoom !== this.props.zoom
    const opened = prev.rows !== this.props.rows
    const moved = zoomed ? new Map<string, number>() : this.moved(prev)
    const bars = [...all('bar')].map((el) => ({ el, id: el.dataset.bar!, r: el.getBoundingClientRect() }))
    const rows = opened ? [...all('row')].map((el) => ({ el, old: was.rows.get(el.dataset.row!), top: el.getBoundingClientRect().top })) : []

    for (const { el, id, r } of bars) {
      const old = was.bars.get(id)
      if (!old || (!zoomed && !moved.has(id))) continue
      const dx = old.left - r.left
      if (Math.abs(dx) + Math.abs(old.width - r.width) < 1) continue
      if (zoomed) {
        el.animate({ transform: [`translateX(${dx}px)`, 'none'], width: [`${old.width}px`, `${r.width}px`] }, { duration: 520, easing: spread })
        continue
      }
      const delay = (moved.get(id) ?? 0) * STEP
      el.animate({ transform: [`translateX(${dx}px)`, 'none'], width: [`${old.width}px`, `${r.width}px`] }, { duration: 460, delay, easing: DRAWER, fill: 'backwards' })
      el.animate({ outline: ['2px solid var(--main)', '2px solid var(--main)', '2px solid transparent'], offset: [0, 0.5, 1] }, { duration: 900, delay })
    }

    for (const el of document.querySelectorAll<SVGPathElement>('.gantt [data-arrow]')) {
      const [from, to] = [el.dataset.from!, el.dataset.to!]
      if (zoomed || opened) el.animate({ opacity: [0, 1] }, { duration: 260, delay: zoomed ? 380 : 240, easing: OUT, fill: 'backwards' })
      else if (moved.has(from) || moved.has(to)) {
        const delay = Math.max(0, (moved.get(to) ?? 1) - 1) * STEP
        const n = el.getTotalLength()
        el.animate({ strokeDasharray: [`${n} ${n}`, `${n} ${n}`], strokeDashoffset: [n, 0] }, { duration: 380, delay, easing: OUT, fill: 'backwards' })
        el.animate({ opacity: [0, 1] }, { duration: 60, delay, fill: 'backwards' })
        el.animate({ stroke: ['var(--main)', 'var(--main)', getComputedStyle(el).stroke], offset: [0, 0.6, 1] }, { duration: 1000, delay })
      }
    }

    for (const { el, old, top } of rows) {
      if (top > innerHeight + 200) continue
      if (old == null) el.animate({ opacity: [0, 1], transform: ['translateY(-12px)', 'none'] }, { duration: 320, delay: 60, easing: OUT, fill: 'backwards' })
      else if (Math.abs(old - top) > 1) el.animate({ transform: [`translateY(${old - top}px)`, 'none'] }, { duration: 380, easing: DRAWER })
    }
    if (zoomed) document.querySelector('.gantt__scale')?.animate({ opacity: [0, 1] }, { duration: 420, easing: 'ease' })
  }

  render() {
    return this.props.children
  }
}
