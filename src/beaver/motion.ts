// How things on the board come and go: they grow in, and shrink away instead of vanishing.
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
const AWAY = 'cubic-bezier(0.4, 0, 1, 1)'

export function come(el: Element, from: Keyframe, ms = 220) {
  if (!calm()) el.animate([from, {}], { duration: ms, easing: OUT })
}
let ghosts = 0
/**
 * Call it when React is about to take this away. The element stays a moment longer to leave, out of
 * reach of mouse, keys and screen readers. Not when the whole page goes, or when `not` says so.
 */
export function go(el: HTMLElement | SVGElement, to: Keyframe, ms = 150, not?: (home: Element) => boolean) {
  const home = el.parentElement
  if (!home || calm() || ghosts > 40) return
  queueMicrotask(() => {
    if (el.isConnected || !home.isConnected || not?.(home)) return
    ghosts++
    el.setAttribute('inert', '')
    el.setAttribute('aria-hidden', 'true')
    for (const a of ['role', 'data-card', 'data-arrow', 'data-ink']) el.removeAttribute(a)
    el.classList.add('bb-ghost')
    // These would start again from the beginning
    el.querySelectorAll('iframe, video, audio').forEach((x) => x.remove())
    home.append(el)
    const a = el.animate([{}, to], { duration: ms, easing: AWAY, fill: 'forwards' })
    a.onfinish = a.oncancel = () => {
      ghosts--
      el.remove()
    }
  })
}
