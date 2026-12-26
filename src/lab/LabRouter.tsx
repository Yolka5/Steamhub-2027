import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Router, UNSAFE_createBrowserHistory as createBrowserHistory } from 'react-router-dom'
import { big } from './fly'
import { labOn, nav, press } from './state'

// BrowserRouter, with the page change drawn as a move:
//  - the old page fades out, then the new one settles in, from the side the sidebar moves
//  - Back settles from the other side
//  - the picture and the number you pressed fly to their place on the new page, and back again
// Filters and sheets only change the address, so they never play it.

const SECTIONS = ['', 'stock', 'manufacturing', 'cnc', 'catalog', 'prototypes', 'calendar', 'pit', 'tools', 'calculators', 'handbook', 'steamlab', 'people']
const section = (path: string) => SECTIONS.indexOf(path.split('/')[1] ?? '')

/** What flies, on a list and on the page it opens. */
const SOURCE = '.hbx-card, .card, .pt-card, .task, .sp-row, .mfg-row, .row'
const PIC = '.hbx-card__pic, .card__visual, .pt-poster, .poster, .thumb, .pt-card > :first-child'
const NAME = '.hbx-card__name, .card__id, .pt-card__name, .task__no, .sp-row__no, .mfg-row__no, .num.strong'
// A part's picture lands on its 3D view, which starts as the same line drawing and then turns solid.
const PAGE_PIC = '.hbx-hero, .piece__visual, .part__solid, .part__drawing'
const PAGE_NAME = '.hbx-title, .piece__id, .page__title'

const tag = (el: Element | null | undefined, name: string) => {
  if (!big(el)) return false
  ;(el as HTMLElement).style.viewTransitionName = name
  return true
}
const linkRow = (path: string) => {
  // A part can be on the page twice (yours, and the full list): the one on screen is the one
  const rows = [...document.querySelectorAll(`.main a[href="${CSS.escape(path).replace(/\\\//g, '/').replace(/\\-/g, '-')}"]`)].map((a) => a.closest(SOURCE)).filter((r) => r != null)
  return rows.find(big) ?? rows[0] ?? null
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
      Object.assign(nav, { back, flew: pic, named: name, moving: true, at: performance.now() })

      let landed: HTMLElement | null = null
      const t = document.startViewTransition(async () => {
        flushSync(apply)
        clear()
        if (!pic && !name) return
        // The new page may still be fetching: give it a moment, never longer.
        const until = performance.now() + 90
        const find = () => (back ? linkRow(from) : null)
        while (performance.now() < until && !(back ? find() : document.querySelector(`.main :is(${PAGE_NAME})`))) await wait(16)
        const spot = find() as HTMLElement | null
        // Long lists leave rows undrawn until they're near the screen (content-visibility), and a
        // picture can't land on a row that isn't drawn yet.
        if (spot) {
          spot.style.contentVisibility = 'visible'
          landed = spot
        }
        if (pic) tag(back ? spot?.querySelector(PIC) : document.querySelector(`.main :is(${PAGE_PIC})`), 'lab-pic')
        if (name) nav.named = tag(back ? spot?.querySelector(NAME) : document.querySelector(`.main :is(${PAGE_NAME})`), 'lab-name')
      })
      running = t
      nav.done = t.finished.catch(() => {})
      t.ready.catch(() => {})
      t.finished
        .catch(() => {})
        .finally(() => {
          if (landed) landed.style.contentVisibility = ''
          if (running !== t) return
          running = null
          nav.moving = false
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
