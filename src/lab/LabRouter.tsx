import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Router, UNSAFE_createBrowserHistory as createBrowserHistory } from 'react-router-dom'
import { labOn, nav, press } from './state'

// BrowserRouter, with the page change drawn as a move:
//  - the old page fades out, then the new one settles in, from the side the sidebar moves
//  - Back settles from the other side
//  - the picture and the number you pressed fly to their place on the new page, and back again
// Filters and sheets only change the address, so they never play it.

const SECTIONS = ['', 'stock', 'manufacturing', 'cnc', 'catalog', 'prototypes', 'calendar', 'pit', 'tools', 'calculators', 'handbook', 'steamlab', 'people']
const section = (path: string) => SECTIONS.indexOf(path.split('/')[1] ?? '')

/** What flies, on a list and on the page it opens. */
const SOURCE = '.card, .pt-card, .mfg-row, .row'
const PIC = '.card__visual, .pt-poster, .poster, .thumb, .pt-card > :first-child'
const NAME = '.card__id, .pt-card__name, .mfg-row__no, .num.strong'
const PAGE_PIC = '.piece__visual, .part__drawing'
const PAGE_NAME = '.piece__id, .page__title'

const big = (el: Element | null | undefined) => {
  if (!el) return false
  const r = el.getBoundingClientRect()
  return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight
}
const tag = (el: Element | null | undefined, name: string) => {
  if (!big(el)) return false
  ;(el as HTMLElement).style.viewTransitionName = name
  return true
}
const linkRow = (path: string) => {
  const a = document.querySelector(`.main a[href="${CSS.escape(path).replace(/\\\//g, '/').replace(/\\-/g, '-')}"]`)
  return a?.closest(SOURCE) ?? null
}
const clear = () => document.querySelectorAll<HTMLElement>('[style*="view-transition-name"]').forEach((e) => (e.style.viewTransitionName = ''))
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function LabRouter({ children }: { children: ReactNode }) {
  const ref = useRef<ReturnType<typeof createBrowserHistory> | null>(null)
  ref.current ??= createBrowserHistory({ window, v5Compat: true })
  const history = ref.current
  const [state, setState] = useState({ action: history.action, location: history.location })
  const path = useRef(history.location.pathname)

  useLayoutEffect(() => {
    let running: ViewTransition | null = null
    return history.listen((next) => {
      const from = path.current
      const to = next.location.pathname
      path.current = to
      const apply = () => setState({ action: next.action, location: next.location })
      const keyboard = performance.now() - press.at > 1200 && next.action !== 'POP'
      // A redirect is part of the move that led to it (/manufacturing/start), not a move of its own.
      if (next.action === 'REPLACE' || from === to || !document.startViewTransition || !labOn() || keyboard) return apply()

      const root = document.documentElement
      const a = section(from), b = section(to)
      const back = next.action === 'POP' || (from.startsWith(to) && to !== '/')
      const dir = a !== b && !back ? (b > a ? 'down' : 'up') : back ? 'out' : 'in'

      running?.skipTransition()
      clear()
      // Going in: from the row that was pressed. Coming out: from the page's own picture and name.
      const row = dir === 'in' || (!back && press.target?.closest(SOURCE)) ? press.target?.closest(SOURCE) : null
      const main = document.querySelector('.main')
      const pic = row ? tag(row.querySelector(PIC), 'lab-pic') : back ? tag(main?.querySelector(PAGE_PIC), 'lab-pic') : false
      const name = row ? tag(row.querySelector(NAME), 'lab-name') : back ? tag(main?.querySelector(PAGE_NAME), 'lab-name') : false
      root.dataset.nav = dir
      Object.assign(nav, { back, flew: pic, at: performance.now() })

      const t = document.startViewTransition(async () => {
        flushSync(apply)
        clear()
        if (!pic && !name) return
        // The new page may still be fetching: give it a moment, never longer.
        const until = performance.now() + 90
        const find = () => (back ? linkRow(from) : null)
        while (performance.now() < until && !(back ? find() : document.querySelector(`.main :is(${PAGE_NAME})`))) await wait(16)
        const spot = find()
        if (pic) tag(back ? spot?.querySelector(PIC) : document.querySelector(`.main :is(${PAGE_PIC})`), 'lab-pic')
        if (name) tag(back ? spot?.querySelector(NAME) : document.querySelector(`.main :is(${PAGE_NAME})`), 'lab-name')
      })
      running = t
      t.ready.catch(() => {})
      t.finished
        .catch(() => {})
        .finally(() => {
          if (running !== t) return
          running = null
          clear()
          delete root.dataset.nav
        })
    })
  }, [history])

  return (
    <Router location={state.location} navigationType={state.action} navigator={history}>
      {children}
    </Router>
  )
}
