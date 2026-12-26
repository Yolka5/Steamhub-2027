import { labOn } from './state'
import { sparks } from './sparks'

/** The cutter goes from the plate's corner through each part's middle, in cut order. Returns the stop. */
export function runCut(svg: SVGSVGElement, cutter: SVGCircleElement, stops: [number, number][], order: number[]) {
  if (!labOn() || stops.length < 2) return
  const path: [number, number][] = [[0, 0], ...stops]
  // Every leg takes a little time however short it is, so the eye can follow
  const legs = stops.map((p, i) => 1 + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]) / (svg.viewBox.baseVal.width / 3))
  const total = legs.reduce((a, b) => a + b, 0)
  const duration = Math.min(4200, 500 + stops.length * 300)
  let sum = 0
  const at = [0, ...legs.map((l) => (sum += l) / total)]
  const glide = 'cubic-bezier(0.65, 0, 0.35, 1)'
  const all = [
    cutter.animate(path.map(([x, y], i) => ({ transform: `translate(${x}px, ${y}px)`, offset: Math.min(1, at[i]), easing: glide })), { duration, delay: 150, fill: 'both' }),
    cutter.animate([{ opacity: 0 }, { opacity: 1, offset: 0.04 }, { opacity: 1, offset: 0.97 }, { opacity: 0 }], { duration: duration + 250, delay: 150 }),
  ]
  order.forEach((piece, n) => {
    const fill = svg.querySelector<SVGPathElement>(`[data-piece="${piece}"]`)
    if (fill)
      all.push(
        fill.animate([{ fillOpacity: 0 }, { fillOpacity: 0 }], { duration: 150 + duration * at[n + 1] }),
        fill.animate([{ fill: '#fff' }, { fill: '#fe6a00', offset: 0.18 }, { fill: getComputedStyle(fill).fill }], { duration: 900, delay: 150 + duration * at[n + 1], easing: 'ease-out' }),
      )
  })
  let raf = 0
  let next = 1
  const watch = () => {
    const t = (((all[0].currentTime as number | null) ?? 0) - 150) / duration
    while (next < at.length && t >= Math.min(at[next], 0.995)) {
      const r = cutter.getBoundingClientRect()
      sparks(r.left + r.width / 2, r.top + r.height / 2, 14, { spread: Math.PI * 1.8, speed: 240 })
      next++
    }
    if (next < at.length) raf = requestAnimationFrame(watch)
  }
  raf = requestAnimationFrame(watch)
  return () => {
    cancelAnimationFrame(raf)
    all.forEach((a) => a.cancel())
  }
}
