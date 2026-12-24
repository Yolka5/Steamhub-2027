import { useLayoutEffect, useRef } from 'react'

type Spot = { x: number; y: number; w: number; h: number; at: number }

/** Where each group's fill last sat, so tabs that live on every page of a section
 *  (Manufacturing's List | Board | Robots | Wishlist) slide on from there after the
 *  page changes, instead of snapping. Keyed by the group's label and its options. */
const last = new Map<string, Spot>()
const REMEMBER_MS = 2000

const keyOf = (parent: HTMLElement) => {
  const label = parent.getAttribute('aria-label')
  if (!label) return null
  const names = [...parent.children].filter((c) => c.classList.contains('pick')).map((c) => c.textContent?.trim())
  return `${label}|${names.join('|')}`
}

/**
 * A selection fill that slides to whichever sibling is selected, instead of jumping.
 * Drop it as the first child of a .picks group (or the tab bar). It watches the
 * aria attributes, so the group needs no extra wiring.
 */
export function Indicator({ selector = '[aria-current="page"], [aria-checked="true"], [aria-selected="true"]' }: { selector?: string }) {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    const parent = el?.parentElement
    if (!el || !parent) return

    const put = (s: Omit<Spot, 'at'>) => {
      el.style.width = `${s.w}px`
      el.style.height = `${s.h}px`
      el.style.transform = `translate(${s.x}px, ${s.y}px)`
    }

    // The picked one can grow on its own ("Review" becomes "Review, 3 left") while the group doesn't
    let seen: HTMLElement | null = null
    const place = () => {
      const target = parent.querySelector<HTMLElement>(selector)
      if (!target) {
        el.dataset.hidden = 'true'
        return
      }
      delete el.dataset.hidden
      if (target !== seen) {
        if (seen) ro.unobserve(seen)
        seen = target
        ro.observe(target)
      }
      const spot = { x: target.offsetLeft, y: target.offsetTop, w: target.offsetWidth, h: target.offsetHeight }
      const key = keyOf(parent)
      if (!el.dataset.ready) {
        const was = key ? last.get(key) : undefined
        if (was && Date.now() - was.at < REMEMBER_MS && (was.x !== spot.x || was.y !== spot.y)) {
          // Just remounted by a page change: start where the old fill was, then slide.
          put(was)
          el.dataset.ready = 'true'
          void el.offsetWidth
        } else {
          // The first placement snaps; only later moves slide.
          requestAnimationFrame(() => (el.dataset.ready = 'true'))
        }
      }
      put(spot)
      if (key) last.set(key, { ...spot, at: Date.now() })
    }

    // On the next frame: moving the fill while sizes are being read makes Safari complain
    let frame = 0
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(place)
    })
    place()
    const mo = new MutationObserver(place)
    // childList too: a tab added later (SteamLab once access loads) moves the others along.
    mo.observe(parent, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current', 'aria-checked', 'aria-selected'] })
    ro.observe(parent)
    return () => {
      mo.disconnect()
      ro.disconnect()
      cancelAnimationFrame(frame)
      const key = keyOf(parent)
      // Stamp the time of leaving, so the next page's group knows it's a fresh hand-over.
      const s = key ? last.get(key) : undefined
      if (key && s) last.set(key, { ...s, at: Date.now() })
    }
  }, [selector])

  return <span ref={ref} className="indicator" aria-hidden="true" data-hidden="true" />
}
