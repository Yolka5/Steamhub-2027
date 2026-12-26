import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { labOn } from './state'

// The Pit's big words change like a departures board: every letter flips through a few others and
// stops, from the first to the last. Only when what the team has to do changes, a few times a match.

const T = 100
/** The word showing. Null until the page has shown one, so opening the Pit doesn't flip anything. */
let last: string | null = null

/** Rows of halves for one letter: tops fold down one after another, bottoms land over each other. */
function cell(box: HTMLElement, chars: string[], delay: number) {
  const n = chars.length
  chars.forEach((c, i) => {
    for (const half of ['top', 'low'] as const) {
      const el = document.createElement('i')
      el.className = `lab-flap lab-flap--${half}${i === n - 1 ? ' lab-flap--last' : ''}`
      el.textContent = c
      el.style.zIndex = String(half === 'top' ? n - i : n + i)
      box.append(el)
      if (half === 'top' && i < n - 1) el.animate({ transform: ['rotateX(0)', 'rotateX(-90deg)'], filter: ['none', 'brightness(0.8)'] }, { duration: T / 2, delay: delay + i * T, easing: 'ease-in', fill: 'both' })
      if (half === 'low' && i > 0) el.animate({ transform: ['rotateX(90deg)', 'rotateX(0)'] }, { duration: T / 2, delay: delay + (i - 1) * T + T / 2, easing: 'ease-out', fill: 'both' })
    }
  })
  return delay + (n - 1) * T
}

/** In place of a word while the countdown shows: the next word flips in from an empty board. */
export function EmptyBoard() {
  useLayoutEffect(() => {
    last = ''
  }, [])
  return null
}

export function Flaps({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null)
  const text = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const word = text.current?.textContent ?? ''
    const was = last
    if (word === was) return
    last = word
    const host = ref.current
    if (was == null || !host || !labOn()) return
    host.querySelector('.lab-flaps')?.remove()
    const node = document.createTreeWalker(text.current!, NodeFilter.SHOW_TEXT)
    const at = host.getBoundingClientRect()
    const board = document.createElement('span')
    board.className = 'lab-flaps'
    board.setAttribute('aria-hidden', 'true')
    const letters: { c: string; r: DOMRect }[] = []
    const range = document.createRange()
    while (node.nextNode()) {
      const t = node.currentNode as Text
      for (let k = 0; k < t.length; k++) {
        const c = t.data[k]
        if (!c.trim()) continue
        range.setStart(t, k)
        range.setEnd(t, k + 1)
        letters.push({ c, r: range.getBoundingClientRect() })
      }
    }
    let end = 0
    const old = was.replace(/\s/g, '')
    letters.forEach(({ c, r }, i) => {
      // It flips through letters that fit its place
      const fit = letters.filter((o) => o.c !== c && o.r.width <= r.width * 1.04).map((o) => o.c)
      const box = document.createElement('span')
      Object.assign(box.style, { left: `${r.left - at.left}px`, top: `${r.top - at.top}px`, width: `${r.width}px`, height: `${r.height}px`, lineHeight: `${r.height}px` })
      const more = 3 + (i % 2)
      end = Math.max(end, cell(box, [old[i] ?? ' ', ...Array.from({ length: more }, (_, j) => fit[(i * 5 + j * 3 + 1) % fit.length] ?? '-'), c], i * 38))
      board.append(box)
    })
    host.append(board)
    host.classList.add('is-flapping')
    const stop = () => {
      board.remove()
      if (!host.querySelector('.lab-flaps')) host.classList.remove('is-flapping')
    }
    board.animate([{ opacity: 1 }, { opacity: 1 }], { duration: end + 40 }).finished.then(stop, stop)
  })
  return (
    <span ref={ref} className={`${className} lab-flaps-host`}>
      <span ref={text}>{children}</span>
    </span>
  )
}

/** The queue line under the match: when the event moves on, the line runs to the next stop and its dot lands. */
let stop = { key: '', at: -1 }
export function useStops(key: string, at: number) {
  const ref = useRef<HTMLOListElement>(null)
  useLayoutEffect(() => {
    const from = stop.key === key ? stop.at : -1
    stop = { key, at }
    const list = ref.current
    if (!list || from < 0 || at <= from || !labOn()) return
    const lis = [...list.children]
    const each = 420
    for (let i = from; i < at; i++) lis[i].animate({ backgroundSize: ['0% 100%', '100% 100%'] }, { duration: each, delay: 200 + (i - from) * each, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'backwards', pseudoElement: '::before' })
    const delay = 200 + (at - from) * each - 60
    lis[at].animate({ scale: ['0.4', '1.5', '1'], opacity: [0, 1, 1] }, { duration: 420, delay, easing: 'ease-out', fill: 'backwards', pseudoElement: '::after' })
  }, [key, at])
  return ref
}
