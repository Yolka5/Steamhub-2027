import { useLayoutEffect, useRef, type RefObject } from 'react'
import { labOn } from './state'

// A chart's lines draw themselves once, when the chart comes into view, and again for a line that's
// switched on. Changing an input never replays it: people adjust those constantly.

const EASE = 'cubic-bezier(0.6, 0, 0.2, 1)'

function draw(path: SVGPathElement, i: number) {
  const ms = 900
  const delay = i * 110
  const name = [...path.ownerSVGElement!.querySelectorAll<SVGElement>('[data-ends]')].find((t) => t.dataset.ends === path.dataset.line)
  name?.animate({ opacity: [0, 1] }, { duration: 260, delay: delay + ms - 160, easing: 'ease', fill: 'backwards' })
  if (path.hasAttribute('stroke-dasharray')) {
    // Its dashes are the line, so it's uncovered instead
    path.animate({ clipPath: ['inset(-9px 100% -9px -9px)', 'inset(-9px -9px -9px -9px)'] }, { duration: ms, delay, easing: EASE, fill: 'backwards' })
    return
  }
  const n = path.getTotalLength()
  path.animate({ strokeDasharray: [`${n} ${n}`, `${n} ${n}`], strokeDashoffset: [n, 0] }, { duration: ms, delay, easing: EASE, fill: 'backwards' })
  if (!CSS.supports('offset-path', 'path("M0 0L1 1")')) return
  const pen = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
  pen.setAttribute('r', '4.5')
  pen.setAttribute('class', 'lab-pen')
  pen.style.fill = path.getAttribute('stroke')!
  pen.style.offsetPath = `path("${path.getAttribute('d')}")`
  path.after(pen)
  pen.animate({ offsetDistance: ['0%', '100%'] }, { duration: ms, delay, easing: EASE, fill: 'both' })
  pen
    .animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: ms + 200, delay, fill: 'both' })
    .finished.catch(() => {})
    .finally(() => pen.remove())
}

/** `names` are the lines that show, on the svg in `ref`. */
export function useTrace(ref: RefObject<SVGSVGElement | null>, names: string) {
  const drawn = useRef<Set<string> | null>(null)
  useLayoutEffect(() => {
    const svg = ref.current
    if (!svg || !labOn()) return
    const lines = () => [...svg.querySelectorAll<SVGPathElement>('[data-line]')]
    if (drawn.current) {
      const was = drawn.current
      const now = lines()
      drawn.current = new Set(now.map((p) => p.dataset.line!))
      now.filter((p) => !was.has(p.dataset.line!)).forEach(draw)
      return
    }
    svg.classList.add('is-blank')
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        svg.classList.remove('is-blank')
        const now = lines()
        drawn.current = new Set(now.map((p) => p.dataset.line!))
        now.forEach(draw)
      },
      { threshold: 0.35 },
    )
    io.observe(svg)
    return () => {
      io.disconnect()
      svg.classList.remove('is-blank')
    }
  }, [ref, names])
}
