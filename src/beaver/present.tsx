import { useCallback, useEffect, useMemo, useState } from 'react'
import { Ic } from './icons'
import type { Store } from './store'
import type { Box, View } from './view'

/** The cards one after another, top row first, each filling the screen. */
export function Present({ store, view, only, onClose }: { store: Store; view: View; only: string[]; onClose: () => void }) {
  const stops = useMemo(() => {
    const all = (only.length > 1 ? only : store.ids).filter((id) => store.things.has(id) && !['arrow', 'ink', 'comment'].includes(store.things.get(id)!.kind) && !store.hidden(id) && !(store.colOf(id) && (only.length < 2 || only.includes(store.colOf(id)!))))
      .map((id) => ({ id, x: store.pos(id)[0], y: store.pos(id)[1], w: store.size(id)[0], h: store.size(id)[1] }))
      .sort((a, b) => a.y - b.y)
    // Cards that start at about the same height are one row, read from the left
    const rows: (typeof all)[] = []
    for (const b of all) {
      const row = rows[rows.length - 1]
      if (row && b.y - row[0].y < 90) row.push(b)
      else rows.push([b])
    }
    return rows.flatMap((r) => r.sort((a, b) => a.x - b.x))
  }, [store, only])
  const [at, setAt] = useState(-1)
  const go = useCallback((by: number) => setAt((n) => Math.max(-1, Math.min(stops.length - 1, n + by))), [stops])

  useEffect(() => {
    const el = view.el!
    const show = () => {
      const s: Box[] = at < 0 ? stops : [stops[at]]
      const r = el.getBoundingClientRect()
      const [x0, y0] = [Math.min(...s.map((b) => b.x)), Math.min(...s.map((b) => b.y))]
      const [x1, y1] = [Math.max(...s.map((b) => b.x + b.w)), Math.max(...s.map((b) => b.y + b.h))]
      const z = Math.min(2.4, (r.width * 0.86) / (x1 - x0), (r.height * 0.74) / (y1 - y0))
      view.go(r.width / 2 - ((x0 + x1) / 2) * z, (r.height - 40) / 2 - ((y0 + y1) / 2) * z, z)
    }
    show()
    // The rest steps back
    el.querySelectorAll<HTMLElement>('[data-card]').forEach((c) => {
      const id = c.dataset.card!
      c.toggleAttribute('data-dim', at >= 0 && id !== stops[at].id && store.colOf(id) !== stops[at].id)
    })
    window.addEventListener('resize', show)
    return () => window.removeEventListener('resize', show)
  }, [at, stops, store, view])

  useEffect(() => {
    const el = view.el!
    const was = [view.x, view.y, view.z]
    const key = (e: KeyboardEvent) => {
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) go(1)
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) go(-1)
      else if (e.key === 'Home') setAt(-1)
      else if (e.key === 'Escape') onClose()
      e.preventDefault()
      e.stopPropagation()
    }
    // Leaving full screen with Escape ends it too
    const full = () => !document.fullscreenElement && onClose()
    window.addEventListener('keydown', key, true)
    const whole = el.closest('.bb')!
    whole.requestFullscreen?.().then(() => document.addEventListener('fullscreenchange', full), () => {})
    return () => {
      window.removeEventListener('keydown', key, true)
      document.removeEventListener('fullscreenchange', full)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
      el.querySelectorAll('[data-dim]').forEach((c) => c.removeAttribute('data-dim'))
      view.go(was[0], was[1], was[2])
    }
  }, [go, onClose, view])

  return (
    <div className="bb-present" onClick={(e) => go(e.clientX < innerWidth * 0.25 ? -1 : 1)}>
      <div className="bb-present__bar" role="toolbar" aria-label="Presentation" onClick={(e) => e.stopPropagation()}>
        <button type="button" aria-label="Back" title="Back" onClick={() => go(-1)}><Ic name="prev" /></button>
        <span role="status">{at < 0 ? 'Everything' : `${at + 1} of ${stops.length}`}</span>
        <button type="button" aria-label="Next" title="Next" onClick={() => go(1)}><Ic name="next" /></button>
        <button type="button" aria-label="Stop presenting" title="Stop  Esc" onClick={onClose}><Ic name="close" /></button>
      </div>
    </div>
  )
}
