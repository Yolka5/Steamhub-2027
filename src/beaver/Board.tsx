import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useToast } from '../components/ui'
import { clipIn, copyTo, kept, pasteCards } from './clip'
import { addFiles, addText, chooseFiles, copyCards, halfOf, startOf } from './add'
import { boardPath, COLORS, newBoard, openBoard, roleOf, shelf, Tile, trail, useBoardInfo, useShelf } from './boards'
import { IconPicker } from './IconPicker'
import { Crew } from './Crew'
import { come, go as leave } from './motion'
import { Dock, KEYS, type Addable, type DockHandle, type Picks, type Tool } from './Dock'
import { HubPicker, type What } from './hub'
import { Ic } from './icons'
import type { Edit, Fields, Kind } from './model'
import type { Store, Point } from './store'
import { Pins, placeOfComment, Talk, type Place } from './talk'
import { align, loose, moveInto, snap, targets, type How } from './arrange'
import { MenuAt, Pop, PopItem } from './pop'
import { EMOJI, react, Reactions } from './react'
import { Photo } from './who'
import { Sheet } from '../components/ui'
import { useAuth } from '../lib/auth'
import { Arrow, Card, FILLS, Ink, Label, leastOf, runOf } from './Things'
import { printBoard, savePicture } from './export'
import { History } from './history'
import { Overview } from './overview'
import { Present } from './present'
import { driveReady } from '../lib/meeting'
import { addGoogle } from './google'
import { tidy } from './tidy'
import { begin, SaveTemplate } from './templates'
import { route, View, type Box } from './view'

type Act =
  | { do: 'pan'; from: Point; at: Point }
  | { do: 'pinch'; z: number; gap: number; mid: Point }
  | { do: 'press'; id: string; from: Point; again: boolean; add: boolean }
  | { do: 'drag'; ids: string[]; was: Point[]; from: Point; box: Box; near: Box[]; into: string | null }
  | { do: 'box'; from: Point; keep: ReadonlySet<string> }
  | { do: 'arrow'; a: string | null; from: Point; to: Point }
  | { do: 'pull'; id: string; grip: 'a' | 'm' | 'b'; from: Point; off: Point }
  | { do: 'ink'; d: string; last: Point }
  | { do: 'erase'; gone: Set<string> }
  | { do: 'size'; id: string; side: string; from: Point; was: Point; css: string; cls: string; f: { w?: number; h?: number } }

/** An arrow's end catches a card from this far, in pixels on screen. */
const CATCH = 16
const typing = (t: EventTarget | null) => t instanceof HTMLElement && t.matches('textarea, input, select, [contenteditable="true"]')
/** Things on a card that take the press themselves. */
const LIVE = 'button, a, input, audio, video, iframe, [data-pad], [data-live]'
const flat = (kind: Kind) => kind === 'arrow' || kind === 'ink' || kind === 'comment'

export function Board({ id, name }: { id: string; name: string }) {
  const nav = useNavigate()
  const { info } = useBoardInfo(id)
  const title = String(info.title || 'New board')
  const [picking, setPicking] = useState<string | null>(null)
  useShelf()
  const role = roleOf(id)
  const canEdit = role === 'owner' || role === 'editor'
  const canComment = canEdit || role === 'commenter'
  const toast = useToast()
  const [talk, setTalk] = useState<Place | null>(null)
  const [moving, setMoving] = useState<string[] | null>(null)
  const [hub, setHub] = useState<{ what: What; at: Point } | null>(null)
  const store = useMemo(() => openBoard(id), [id])
  const { userId } = useAuth()
  const view = useMemo(() => new View(id), [id])
  useLayoutEffect(() => {
    store.name = name
    store.uid = userId ?? ''
  }, [store, name, userId])
  useEffect(() => {
    store.onBoardCard = (card, gone) => {
      const b = store.things.get(card)?.f.board
      if (typeof b === 'string') shelf.change([{ id: b, kind: 'board', f: { out: gone } }], true)
    }
    return store.start()
  }, [store])
  const open = useCallback((card: string) => nav(boardPath(String(store.things.get(card)!.f.board))), [nav, store])

  const root = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const world = useRef<HTMLDivElement>(null)
  const scratch = useRef<SVGPathElement>(null)
  const lines = useRef<SVGSVGElement>(null)
  const pins = useRef<HTMLDivElement>(null)
  const slot = useRef<HTMLDivElement>(null)
  const band = useRef<HTMLDivElement>(null)
  const guides = useRef<HTMLDivElement>(null)
  const dock = useRef<DockHandle>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [picks, setPicks] = useState<Picks>({ arrow: 'curve', pen: 'pen', color: 'ink' })
  // The pointer handlers live as long as the board, so they read these from here
  const above = trail(id).slice(-1)[0]?.id
  const now = useRef({ tool, picks, canEdit, canComment, above })
  useLayoutEffect(() => {
    now.current = { tool, picks, canEdit, canComment, above }
  })

  const subBoard = useCallback((fn: () => void) => store.on('board', fn), [store])
  const ids = useSyncExternalStore(subBoard, () => store.ids)
  const state = useSyncExternalStore(subBoard, () => `${store.ready}|${store.unsaved}|${store.online}|${store.canUndo}|${store.canRedo}`)
  const [ready, unsaved, online, canUndo, canRedo] = state.split('|').map((v) => v === 'true')

  // ---------- the part on screen ----------
  useLayoutEffect(() => {
    view.el = area.current
    let calm = 0
    let z = 0
    const paint = () => {
      // The circles on arrows and the comment marks stay the same size on screen
      if (z !== view.z) {
        z = view.z
        for (const e of [lines.current!, pins.current!]) e.style.setProperty('--iz', String(1 / z))
      }
      const w = world.current!
      w.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`
      // Its own layer only while it moves: a scaled layer that stays keeps its text blurry
      w.style.willChange = 'transform'
      clearTimeout(calm)
      calm = window.setTimeout(() => (w.style.willChange = ''), 160)
      let step = 24 * view.z
      while (step < 14) step *= 2
      area.current!.style.backgroundSize = `${step}px ${step}px`
      area.current!.style.backgroundPosition = `${view.x}px ${view.y}px`
    }
    if (!view.known) view.set(area.current!.clientWidth / 2, area.current!.clientHeight / 2, 1)
    paint()
    const off = view.on(paint)
    return () => {
      off()
      clearTimeout(calm)
    }
  }, [view])

  const boxes = useCallback(
    () =>
        store.ids
          .filter((x) => !['arrow', 'comment'].includes(store.things.get(x)!.kind) && !store.hidden(x))
          .map((x): Box => {
            if (store.things.get(x)!.kind === 'ink') {
              const b = world.current!.querySelector<SVGPathElement>(`[data-ink="${x}"]`)?.getBBox()
              return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : { x: 0, y: 0, w: 0, h: 0 }
            }
            const [px, py] = store.pos(x)
            const [w, h] = store.size(x)
            return { x: px, y: py, w, h }
          }),
    [store],
  )
  const fit = useCallback(() => view.fit(boxes()), [view, boxes])
  const sync = useSyncExternalStore(subBoard, () => store.read)
  const [sheet, setSheet] = useState<'history' | 'overview' | 'template' | null>(null)
  const [show, setShow] = useState<string[] | null>(null)
  const stopShow = useCallback(() => setShow(null), [])
  const [started, setStarted] = useState(false)
  useEffect(() => {
    if (!sync || !canEdit) return
    const t = setTimeout(() => tidy(store).catch(() => {}), import.meta.env.DEV && 'tidyNow' in window ? 1500 : 30_000)
    return () => clearTimeout(t)
  }, [sync, canEdit, store])
  // A project from a template or from files gets its cards now
  useEffect(() => {
    if (!ready || started) return
    setStarted(true)
    store.onTitle = (t) => !shelf.things.get(id)?.f.title && shelf.change([{ id, kind: 'board', f: { title: t } }], true)
    begin(store)
  }, [ready, started, store, id])
  const keep = async (how: 'picture' | 'pdf') => {
    const all = boxes()
    if (!all.length) return toast('There’s nothing on the board yet')
    store.edit(null)
    store.select([])
    if (how === 'picture') toast('Making the picture')
    try {
      await (how === 'picture' ? savePicture : printBoard)(world.current!, all, title)
    } catch (e) {
      toast((e as Error).message)
    }
  }

  /** Cards from the clipboard. The tab that copied them may be another board. */
  const paste = useCallback((c: Parameters<typeof pasteCards>[1], at: Point | null) => {
    pasteCards(store, c, at).then(({ made, left }) => {
      if (left) toast(made ? 'A board can’t be pasted into itself or by someone who can’t open it, so it was left out' : 'That board can’t go here')
    }, (e: Error) => toast(e.message))
  }, [store, toast])

  const make = useCallback(
    (kind: Kind, at: Point) => {
      const made = store.add(kind, { ...(kind === 'board' ? { board: newBoard(id) } : startOf(kind)), x: Math.round(at[0] - halfOf(kind)), y: Math.round(at[1] - 26) })
      store.select([made])
      store.edit(made)
      setTool('select')
    },
    [store, id],
  )

  /** What the Add menu puts down, from a card to a list of Steamhub's parts. */
  const put = (kind: Addable, at: Point) => {
    if (kind === 'image' || kind === 'file') chooseFiles(store, kind, at, toast)
    else if (kind === 'part' || kind === 'subsystem' || kind === 'proto' || kind === 'changes' || kind === 'task') setHub({ what: kind, at })
    else if (kind === 'google') {
      if (driveReady()) return void addGoogle(store, at, toast).catch((e: Error) => toast(e.message))
      make('link', at)
      toast('Paste the file’s link from Google')
    } else make(kind, at)
  }
  const middle = () => {
    const r = area.current!.getBoundingClientRect()
    const n = (store.ids.length % 5) * 22
    return view.world(r.left + r.width / 2 + n, r.top + r.height * 0.36 + n)
  }

  // A link to a comment opens it, a link to a card shows it
  const [search, setSearch] = useSearchParams()
  const card = search.get('card')
  const asked = search.get('c')
  const placed = useRef<View | null>(null)
  useEffect(() => {
    if (!asked || !ready || !sync) return
    const place = placeOfComment(store, asked)
    if (place && !('at' in place)) {
      const [x, y] = store.pos('card' in place ? place.card : place.pin)
      view.center(x + 120, y + 60)
      setTalk(place)
    } else if (!place) toast('That comment was deleted')
    setSearch((s) => {
      s.delete('c')
      return s
    }, { replace: true })
  }, [asked, ready, sync, store, view, toast, setSearch])

  useEffect(() => {
    if (!card || !ready || !(sync || store.things.has(card))) return
    const t = store.things.get(card)
    if (!t || t.f.gone === true) toast('That card was deleted')
    else {
      placed.current = view
      const at = store.hidden(card) ? store.colOf(card)! : card
      const [x, y] = store.pos(at)
      const [w, h] = store.size(at)
      view.center(x + w / 2, y + h / 2, Math.max(0.7, Math.min(1, view.z)))
      store.select([at])
    }
    setSearch((s) => {
      s.delete('card')
      return s
    }, { replace: true })
  }, [card, ready, sync, store, view, toast, setSearch])

  // What's there from the start just stands there. From then on, cards come and go with a movement
  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => (store.lively = true), sync ? 500 : 2500)
    return () => {
      clearTimeout(t)
      store.lively = false
    }
  }, [store, ready, sync])

  /** Deletes what's chosen, and says so with a way back. */
  const wipeOut = useCallback(() => {
    const all = [...store.selected]
    if (!all.length || !store.canEdit) return
    const gone = store.remove(all)
    const n = gone.filter((x) => store.things.get(x)!.kind !== 'arrow').length
    if (!gone.length) return all.some((x) => store.locked(x)) ? toast('It’s locked. Unlock it first') : undefined
    toast(n > 1 ? `${n} cards deleted` : n ? 'Card deleted' : 'Arrow deleted', {
      undo: () => store.change(gone.map((x) => ({ id: x, kind: store.things.get(x)!.kind, f: { gone: false } }))),
    })
  }, [store, toast])
  /** A copy in a free spot beside it, brought on screen when that spot is outside. */
  const twin = useCallback(() => {
    const made = copyCards(store, store.selected).filter((x) => !flat(store.things.get(x)!.kind) && !store.colOf(x))
    if (!made.length) return
    requestAnimationFrame(() => {
      const r = view.el!.getBoundingClientRect()
      const [a, b] = [view.world(r.left + 16, r.top + 64), view.world(r.right - 16, r.bottom - 90)]
      const all = made.map((x) => [...store.pos(x), ...store.size(x)])
      const by = (i: 0 | 1) => {
        const [lo, hi] = [Math.min(...all.map((m) => m[i])), Math.max(...all.map((m) => m[i] + m[i + 2]))]
        return lo < a[i] ? a[i] - lo : hi > b[i] ? Math.max(b[i] - hi, a[i] - lo) : 0
      }
      const [dx, dy] = [by(0), by(1)]
      if (dx || dy) view.go(view.x + dx * view.z, view.y + dy * view.z)
    })
  }, [store, view])
  /** The menu under the right mouse button: where it is on screen, and where that is on the board. */
  const [menu, setMenu] = useState<{ x: number; y: number; at: Point; on: boolean } | null>(null)
  useEffect(() => (menu ? view.on(() => setMenu(null)) : undefined), [menu, view])

  const moveTo = useCallback((ids: Iterable<string>, to: string) => {
    const name = String(shelf.things.get(to)?.f.title || 'the board')
    moveInto(store, ids, to).then((r) => r && toast(r.talk ? `Moved to ${name}. The comments stayed here` : `Moved to ${name}`, { undo: () => void r.back() }), (e: Error) => toast(e.message))
  }, [store, toast])

  // Opened here for the first time: shows what was already on it. Not a first note being written now.
  useLayoutEffect(() => {
    if (view.known || !ready || placed.current === view) return
    const some = ids.some((x) => !flat(store.things.get(x)!.kind))
    if (some || sync) placed.current = view
    if (some) fit()
  }, [view, store, ids, fit, ready, sync])

  // ---------- hands on the board ----------
  useEffect(() => {
    const el = area.current!
    let act: Act | null = null
    let space = false
    let tabbed = false
    const fingers = new Map<number, Point>()
    const end = new AbortController()
    const on = <K extends keyof WindowEventMap>(t: Window | HTMLElement, type: K, fn: (e: WindowEventMap[K]) => void, o: AddEventListenerOptions = {}) =>
      t.addEventListener(type, fn as EventListener, { signal: end.signal, ...o })
    const spot = (e: { clientX: number; clientY: number }) => view.world(e.clientX, e.clientY)

    const arrowTo = (a: Extract<Act, { do: 'arrow' }>, to: Point, b: string | null) => {
      const box = (id: string | null, p: Point): Box => {
        if (!id) return { x: p[0], y: p[1], w: 0, h: 0 }
        const [x, y] = store.pos(id)
        const [w, h] = store.size(id)
        return { x, y, w, h }
      }
      return route(box(a.a, a.from), box(b && b !== a.a ? b : null, to), now.current.picks.arrow).d
    }
    /** Marks the card an arrow would land on. */
    const aim = (id: string | null) => {
      const was = el.querySelector('.aim')
      const next = id && el.querySelector(`[data-card="${id}"]`)
      if (was === next) return
      was?.classList.remove('aim')
      if (next) next.classList.add('aim')
    }
    const wipe = (p: Point, gone: Set<string>) => {
      const r = 10 / view.z
      for (const path of el.querySelectorAll<SVGPathElement>('[data-ink]')) {
        const id = path.dataset.ink!
        if (gone.has(id)) continue
        const b = path.getBBox()
        if (p[0] < b.x - r || p[1] < b.y - r || p[0] > b.x + b.width + r || p[1] > b.y + b.height + r) continue
        const len = path.getTotalLength()
        for (let i = 0; i <= len; i += Math.max(4, r / 2)) {
          const q = path.getPointAtLength(i)
          if (Math.hypot(q.x - p[0], q.y - p[1]) > r) continue
          gone.add(id)
          path.style.visibility = 'hidden'
          break
        }
      }
    }
    /** Where these would go in the column under here: which one, and before which card. */
    const columnAt = (p: Point, ids: string[]) => {
      if (ids.some((id) => ['column', 'heading'].includes(store.things.get(id)!.kind))) return null
      for (const col of [...store.ids].reverse()) {
        const c = store.things.get(col)!
        if (c.kind !== 'column' || c.f.shut === true || c.f.lock === true) continue
        const [x, y] = store.pos(col)
        if (p[0] < x || p[1] < y || p[0] > x + store.size(col)[0] || p[1] > y + (store.tall.get(col) ?? 128)) continue
        const rest = store.inside(col).filter((k) => !ids.includes(k))
        const i = rest.findIndex((k) => p[1] < store.pos(k)[1] + store.size(k)[1] / 2)
        return { col, rest, i: i < 0 ? rest.length : i }
      }
      return null
    }
    const mark = (c: ReturnType<typeof columnAt>) => {
      const m = slot.current!
      m.hidden = !c
      if (!c) return
      const [x, y] = store.pos(c.col)
      const prev = c.rest[c.i - 1]
      m.style.width = `${store.roomIn(c.col)}px`
      m.style.translate = `${x + 10}px ${(prev ? store.pos(prev)[1] + store.size(prev)[1] : y + 50) + 2}px`
    }
    /** The lines that show what a card is level with. */
    const guide = (x: number | null, y: number | null) => {
      const g = guides.current
      if (!g) return
      const [v, h] = g.children as unknown as HTMLElement[]
      v.hidden = x === null
      h.hidden = y === null
      const [a, b] = [view.world(0, 0), view.world(innerWidth, innerHeight)]
      Object.assign(v.style, { left: `${x}px`, top: `${a[1]}px`, height: `${b[1] - a[1]}px`, width: `${1.5 / view.z}px` })
      Object.assign(h.style, { top: `${y}px`, left: `${a[0]}px`, width: `${b[0] - a[0]}px`, height: `${1.5 / view.z}px` })
    }
    /** Puts a card being resized back in React's hands. */
    const unsize = (a: Extract<Act, { do: 'size' }>) => {
      const c = el.querySelector<HTMLElement>(`[data-card="${a.id}"]`)
      if (!c) return
      c.style.cssText = a.css
      c.className = a.cls
      for (const k of store.inside(a.id)) {
        const e = el.querySelector<HTMLElement>(`[data-card="${k}"]`)
        if (e) e.style.width = store.things.get(a.id)!.f.w ? `${store.roomIn(a.id)}px` : ''
      }
      store.moved(a.id)
    }
    /** Lets go without changing anything: a second finger came down, or the window went away. */
    const cancel = () => {
      const a = act
      act = null
      el.classList.remove('panning')
      scratch.current?.removeAttribute('d')
      if (band.current) band.current.hidden = true
      if (slot.current) slot.current.hidden = true
      if (a?.do === 'size') unsize(a)
      guide(null, null)
      if (a?.do === 'drag') {
        store.hold([])
        a.ids.forEach((id) => store.drop(id))
      }
      if (a?.do === 'erase') el.querySelectorAll<SVGPathElement>('[data-ink]').forEach((p) => (p.style.visibility = ''))
      el.querySelectorAll('.held').forEach((c) => c.classList.remove('held'))
      aim(null)
      if (a?.do === 'pull') {
        store.pulled.delete(a.id)
        store.moved(a.id)
      }
    }

    const boxOf = (id: string): Box => {
      const [x, y] = store.pos(id)
      const [w, h] = store.size(id)
      return { x, y, w, h }
    }
    /** The board card under here that these could go into. */
    const boardAt = (p: Point, ids: string[]) => {
      const id = [...store.ids].reverse().find((x) => {
        if (ids.includes(x) || store.things.get(x)!.kind !== 'board') return false
        const b = boxOf(x)
        return p[0] > b.x && p[1] > b.y && p[0] < b.x + b.w && p[1] < b.y + b.h
      })
      return id && targets(store, ids).some((t) => t.id === store.things.get(id)!.f.board) ? id : null
    }
    /** Shows a card at the size it's being pulled to. */
    const resize = (a: Extract<Act, { do: 'size' }>, p: Point) => {
      const { kind, f } = store.things.get(a.id)!
      const [lw, lh] = leastOf(kind)
      const [wide, high] = [a.side.includes('x'), a.side.includes('y')]
      let w = Math.max(lw, Math.min(2400, a.was[0] + p[0] - a.from[0]))
      let h = Math.max(lh, Math.min(2400, a.was[1] + p[1] - a.from[1]))
      // By its corner a picture keeps its shape
      if (a.side === 'xy' && (kind === 'image' || kind === 'video')) {
        const k = Math.max(lw / a.was[0], lh / a.was[1], Math.abs(w / a.was[0] - 1) > Math.abs(h / a.was[1] - 1) ? w / a.was[0] : h / a.was[1])
        ;[w, h] = [a.was[0] * k, a.was[1] * k]
      }
      a.f = { ...(wide && { w: Math.round(w) }), ...(high && { h: Math.round(h) }) }
      // One side only: the other stays as it is, also when it followed the picture until now
      if (a.side === 'x' && FILLS.includes(kind) && kind !== 'doc' && typeof f.h !== 'number') a.f.h = Math.round(a.was[1])
      const c = el.querySelector<HTMLElement>(`[data-card="${a.id}"]`)!
      if (a.f.w) {
        c.classList.add('has-w')
        Object.assign(c.style, { width: `${a.f.w}px`, maxWidth: 'none' })
        for (const k of store.inside(a.id)) el.querySelector<HTMLElement>(`[data-card="${k}"]`)?.style.setProperty('width', `${a.f.w - 20}px`)
      }
      if (kind === 'column') return void (a.f.h && (c.style.height = `${Math.max(a.f.h, 128)}px`))
      if (a.f.h) {
        c.classList.add('has-h')
        c.style.minHeight = `${a.f.h}px`
        c.style.setProperty('--h', `${a.f.h}px`)
      }
      if (kind === 'board') c.style.setProperty('--t', `${Math.max(40, Math.min((a.f.w ?? a.was[0]) - 20, (a.f.h ?? a.was[1]) - 74))}px`)
    }

    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement
      if (e.pointerType === 'touch') {
        if (e.isPrimary) fingers.clear()
        fingers.set(e.pointerId, [e.clientX, e.clientY])
        if (fingers.size === 2) {
          cancel()
          const [p, q] = [...fingers.values()]
          act = { do: 'pinch', z: view.z, gap: Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, mid: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] }
          return
        }
        if (fingers.size > 2) return
      }
      tabbed = false
      if (act) return
      const { picks, canEdit } = now.current
      const tool = canEdit || now.current.tool === 'comment' ? now.current.tool : 'select'
      const pin = t.closest('[data-pin]')
      const card = t.closest<HTMLElement>('[data-card]')?.dataset.card ?? null
      const pan = e.button === 1 || (e.button === 0 && space) || (e.pointerType === 'touch' && tool === 'select' && !card && !pin && !t.closest('[data-grip]'))
      if (!pan && e.button) return
      dock.current?.close()
      // A card can be pulled bigger while writing in it, and the writing goes on
      const pulling = !pan && tool === 'select' && canEdit && !!t.closest('[data-size]')
      if (!pan && !pulling && card && store.editing === card && tool === 'select') return
      if (!pan && ((t.closest(LIVE) && tool === 'select') || pin)) return
      // Not when only panning: whoever is typing keeps typing
      if (!pan) setTalk(null)
      if (!pulling && (!pan || e.pointerType === 'touch')) {
        if (store.editing) store.edit(null)
        ;(document.activeElement as HTMLElement | null)?.blur()
      }
      const p = spot(e)
      if (pan) {
        e.preventDefault()
        el.classList.add('panning')
        act = { do: 'pan', from: [e.clientX, e.clientY], at: [view.x, view.y] }
      } else if (tool === 'select') {
        e.preventDefault()
        const arrow = t.closest<SVGElement>('[data-arrow]')?.dataset.arrow
        const grip = t.closest<SVGElement>('[data-grip]')?.dataset.grip as 'a' | 'm' | 'b' | undefined
        const corner = t.closest<HTMLElement>('[data-size]')
        const one = corner?.closest<HTMLElement>('[data-card]')
        if (corner && one && canEdit) act = { do: 'size', id: corner.dataset.size!, side: corner.dataset.side!, from: p, was: store.size(corner.dataset.size!), css: one.style.cssText, cls: one.className, f: {} }
        else if (arrow && grip && canEdit) {
          const at = runOf(store, arrow)[grip]
          store.select([arrow])
          act = { do: 'pull', id: arrow, grip, from: p, off: [at[0] - p[0], at[1] - p[1]] }
        } else if (card) act = { do: 'press', id: card, from: [e.clientX, e.clientY], again: store.selected.has(card) && store.selected.size === 1, add: e.shiftKey }
        else if (arrow) store.select(e.shiftKey ? [...store.selected, arrow] : [arrow])
        else {
          if (!e.shiftKey) store.select([])
          act = { do: 'box', from: p, keep: store.selected }
        }
      } else {
        e.preventDefault()
        if (tool === 'arrow') act = { do: 'arrow', a: card ?? store.cardAt(p, CATCH / view.z), from: p, to: p }
        else if (tool === 'draw' && picks.pen === 'eraser') {
          act = { do: 'erase', gone: new Set() }
          wipe(p, act.gone)
        } else if (tool === 'draw') {
          act = { do: 'ink', d: `M${p[0].toFixed(1)} ${p[1].toFixed(1)}`, last: p }
          const s = scratch.current!
          s.setAttribute('class', picks.pen === 'marker' ? 'bb-ink bb-ink--marker' : 'bb-ink')
          s.style.stroke = `var(--bb-${picks.color})`
          s.setAttribute('d', act.d)
        } else if (tool === 'comment') {
          setTool('select')
          setTalk(card ? { card } : { at: p })
        } else make(tool, p)
      }
      if (act) el.setPointerCapture(e.pointerId)
    }

    const move = (e: PointerEvent) => {
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY])
      const p = spot(e)
      if (e.isPrimary) store.at(p[0], p[1], e.pointerType === 'touch')
      if (!act) return
      if (act.do === 'pan') return view.set(act.at[0] + e.clientX - act.from[0], act.at[1] + e.clientY - act.from[1])
      if (act.do === 'pinch') {
        if (fingers.size < 2) return
        const [a, b] = [...fingers.values()]
        const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
        view.set(view.x + mid[0] - act.mid[0], view.y + mid[1] - act.mid[1])
        act.mid = mid
        return view.zoom((act.z * Math.hypot(a[0] - b[0], a[1] - b[1])) / act.gap, mid[0], mid[1])
      }
      if (act.do === 'press') {
        if (Math.hypot(e.clientX - act.from[0], e.clientY - act.from[1]) < (e.pointerType === 'touch' ? 8 : 4)) return
        const press = act
        if (!now.current.canEdit) return void (act = null)
        if (!store.selected.has(press.id)) store.select(press.add ? [...store.selected, press.id] : [press.id])
        // A column takes its cards along by itself
        const ids = [...store.selected].filter((id) => !flat(store.things.get(id)!.kind) && !store.holder(id) && !store.locked(id) && !store.selected.has(store.colOf(id) ?? ''))
        if (!ids.length) return void (act = null)
        // With Alt the originals stay and copies come along
        if (e.altKey) {
          const copies = copyCards(store, ids, 0)
          if (copies.length) {
            ids.splice(0, ids.length, ...copies)
            // They're drawn in a moment; until then the store already knows them
            copies.forEach((c, i) => store.sizes.has(c) || store.sizes.set(c, store.size([...store.selected][i])))
          }
        }
        const boxes = ids.map(boxOf)
        const [x, y] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))]
        const box = { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y }
        const [lo, hi] = [view.world(0, 0), view.world(innerWidth, innerHeight)]
        const near = store.ids.filter((id) => !ids.includes(id) && !flat(store.things.get(id)!.kind) && !store.colOf(id)).map(boxOf).filter((b) => b.x < hi[0] && b.y < hi[1] && b.x + b.w > lo[0] && b.y + b.h > lo[1])
        act = { do: 'drag', ids, was: ids.map((id) => store.pos(id)), from: view.world(press.from[0], press.from[1]), box, near, into: null }
        ids.forEach((id) => el.querySelector(`[data-card="${id}"]`)?.classList.add('held'))
        store.hold(ids)
      }
      if (act.do === 'drag') {
        const { ids, was, from } = act
        let [dx, dy] = [p[0] - from[0], p[1] - from[1]]
        const col = columnAt(p, ids)
        const on = col ? null : boardAt(p, ids)
        act.into = on && String(store.things.get(on)!.f.board)
        aim(on)
        const s = col || on || e.ctrlKey || e.metaKey ? null : snap(act.near, { ...act.box, x: act.box.x + dx, y: act.box.y + dy }, 5 / view.z)
        if (s) {
          dx += s.by[0]
          dy += s.by[1]
        }
        guide(s?.x ?? null, s?.y ?? null)
        ids.forEach((id, i) => store.carry(id, [was[i][0] + dx, was[i][1] + dy]))
        mark(col)
      } else if (act.do === 'size') {
        resize(act, p)
      } else if (act.do === 'box') {
        const [x, y] = [Math.min(act.from[0], p[0]), Math.min(act.from[1], p[1])]
        const [w, h] = [Math.abs(act.from[0] - p[0]), Math.abs(act.from[1] - p[1])]
        const b = band.current!
        b.hidden = false
        Object.assign(b.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, borderWidth: `${1.5 / view.z}px` })
        const inside = store.ids.filter((id) => {
          if (flat(store.things.get(id)!.kind) || store.hidden(id)) return false
          const [cx, cy] = store.pos(id)
          const [cw, ch] = store.size(id)
          return cx < x + w && cx + cw > x && cy < y + h && cy + ch > y
        })
        store.select([...act.keep, ...inside])
      } else if (act.do === 'arrow') {
        act.to = p
        const s = scratch.current!
        s.setAttribute('class', 'bb-draft')
        s.style.stroke = ''
        s.setAttribute('d', arrowTo(act, p, store.cardAt(p, CATCH / view.z)))
        aim(store.cardAt(p, CATCH / view.z))
      } else if (act.do === 'pull') {
        const { id, grip, off } = act
        const to: Point = [p[0] + off[0], p[1] + off[1]]
        if (grip === 'm') {
          store.pulled.delete(id)
          const { half } = runOf(store, id)
          store.pulled.set(id, { mx: Math.round(to[0] - half[0]), my: Math.round(to[1] - half[1]) })
        } else {
          const f = store.things.get(id)!.f
          const over = store.cardAt(p, CATCH / view.z)
          const card = over !== f[grip === 'a' ? 'b' : 'a'] ? over : null
          store.pulled.set(id, { [grip]: card, [`${grip}x`]: Math.round(to[0]), [`${grip}y`]: Math.round(to[1]) })
          aim(card)
        }
        store.moved(id)
      } else if (act.do === 'erase') wipe(p, act.gone)
      else if (act.do === 'ink') {
        for (const q of e.getCoalescedEvents?.() ?? [e]) {
          const s = spot(q)
          if (Math.hypot(s[0] - act.last[0], s[1] - act.last[1]) < 1.5 / view.z) continue
          act.d += `L${s[0].toFixed(1)} ${s[1].toFixed(1)}`
          act.last = s
        }
        scratch.current!.setAttribute('d', act.d)
      }
    }

    const up = (e: PointerEvent) => {
      fingers.delete(e.pointerId)
      const a = act
      if (!a) return
      if (a.do === 'pinch') {
        // One finger left: it carries on moving the board
        const rest = [...fingers.values()][0]
        act = rest ? { do: 'pan', from: rest, at: [view.x, view.y] } : null
        return
      }
      act = null
      el.classList.remove('panning')
      band.current!.hidden = true
      if (a.do === 'press') {
        if (a.add) store.select(store.selected.has(a.id) ? [...store.selected].filter((x) => x !== a.id) : [...store.selected, a.id])
        else if (a.again) {
          if (store.things.get(a.id)?.kind === 'board') open(a.id)
          // A document can be read by anyone
          else if ((now.current.canEdit && !store.locked(a.id)) || store.things.get(a.id)?.kind === 'doc') store.edit(a.id)
        }
        else store.select([a.id])
      } else if (a.do === 'drag') {
        el.querySelectorAll('.held').forEach((c) => c.classList.remove('held'))
        const into = columnAt(spot(e), a.ids)
        mark(null)
        guide(null, null)
        aim(null)
        if (a.into) {
          const to = a.into
          a.ids.forEach((id) => store.drop(id))
          store.hold([])
          return moveTo(a.ids, to)
        }
        const order = (k: string | undefined) => (k ? Number(store.things.get(k)!.f.o ?? 0) : null)
        const [lo, hi] = into ? [order(into.rest[into.i - 1]), order(into.rest[into.i])] : [null, null]
        const from = lo ?? (hi ?? 1) - 1
        const gap = ((hi ?? from + a.ids.length + 1) - from) / (a.ids.length + 1)
        store.change(
          a.ids.map((id, i) => {
            const [x, y] = store.pos(id)
            const t = store.things.get(id)!
            const f: Fields = { x: Math.round(x), y: Math.round(y) }
            if (into) Object.assign(f, { in: into.col, o: from + gap * (i + 1) })
            else if (t.f.in) f.in = null
            return { id, kind: t.kind, f }
          }),
        )
        a.ids.forEach((id) => store.drop(id))
        store.hold([])
      } else if (a.do === 'size') {
        const { kind } = store.things.get(a.id)!
        const f: Fields = { ...a.f }
        // Lower than its words: as high as they are
        if (f.h && !FILLS.includes(kind) && kind !== 'column') {
          const c = el.querySelector<HTMLElement>(`[data-card="${a.id}"]`)!
          c.style.minHeight = '0'
          if (c.offsetHeight >= Number(f.h) - 1) f.h = null
        }
        unsize(a)
        if (Object.keys(f).length) store.change([{ id: a.id, kind, f }])
      } else if (a.do === 'arrow') {
        const b = store.cardAt(a.to, CATCH / view.z)
        aim(null)
        scratch.current!.removeAttribute('d')
        if (Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]) * view.z < 12 || (b && b === a.a)) return
        store.add('arrow', { a: a.a, ax: a.from[0], ay: a.from[1], b, bx: a.to[0], by: a.to[1], shape: now.current.picks.arrow })
      } else if (a.do === 'pull') {
        const f = store.pulled.get(a.id)
        aim(null)
        store.pulled.delete(a.id)
        if (f && Math.hypot(spot(e)[0] - a.from[0], spot(e)[1] - a.from[1]) * view.z >= 3) store.change([{ id: a.id, kind: 'arrow', f }])
        store.moved(a.id)
      } else if (a.do === 'ink') {
        if (a.d.includes('L')) store.add('ink', { d: a.d, pen: now.current.picks.pen, color: now.current.picks.color })
        requestAnimationFrame(() => scratch.current?.removeAttribute('d'))
      } else if (a.do === 'erase' && a.gone.size) store.remove(a.gone)
      if (a.do === 'erase') requestAnimationFrame(() => el.querySelectorAll<SVGPathElement>('[data-ink]').forEach((p) => (p.style.visibility = '')))
    }

    // Held down, an arrow key is one step of undo
    let pushed: Edit[] = []
    let calm = 0
    const settle = () => {
      clearTimeout(calm)
      if (pushed.length) store.remember(pushed)
      pushed = []
    }
    const nudge = (dx: number, dy: number) => {
      const all = loose(store, store.selected)
      const edits = all.map((id) => {
        const t = store.things.get(id)!
        return { id, kind: t.kind, f: { x: Number(t.f.x) + dx, y: Number(t.f.y) + dy } as Fields }
      })
      if (pushed.map((s) => s.id).join() !== all.join()) settle()
      pushed = edits.map((e, i) => ({ id: e.id, kind: e.kind, before: pushed[i]?.before ?? { x: store.things.get(e.id)!.f.x, y: store.things.get(e.id)!.f.y }, after: e.f }))
      store.change(edits, true)
      clearTimeout(calm)
      calm = window.setTimeout(settle, 500)
    }
    on(el, 'pointerdown', settle)

    on(el, 'contextmenu', (e) => {
      const t = e.target as HTMLElement
      // While writing, the browser's own menu has spelling and paste
      if (typing(t) || t.closest('[contenteditable="true"]')) return
      e.preventDefault()
      if (act && act.do !== 'press') return
      cancel()
      setTalk(null)
      if (store.editing) store.edit(null)
      const on = t.closest<HTMLElement>('[data-card]')?.dataset.card ?? t.closest<SVGElement>('[data-arrow]')?.dataset.arrow
      if (on && !store.selected.has(on)) store.select([on])
      if (!on) store.select([])
      const r = root.current!.getBoundingClientRect()
      setMenu({ x: e.clientX - r.left, y: e.clientY - r.top, at: spot(e), on: !!on })
    })

    // Held near the edge, the board comes along. Not at once: something picked up there shouldn't run off
    const EDGE = ['drag', 'arrow', 'pull', 'box', 'size']
    let held: PointerEvent | null = null
    let rolling = 0
    const roll = () => {
      let [since, last] = [0, performance.now()]
      const run = (t: number) => {
        rolling = 0
        if (!act || !held || !EDGE.includes(act.do)) return
        const r = el.getBoundingClientRect()
        const near = held.pointerType === 'touch' ? 30 : 44
        const push = (p: number, lo: number, hi: number) => (p < lo + near ? Math.min(1, (lo + near - p) / near) : p > hi - near ? -Math.min(1, (p - hi + near) / near) : 0)
        const [px, py] = [push(held.clientX, r.left, r.right), push(held.clientY, r.top, r.bottom)]
        const dt = Math.min(40, t - last)
        last = t
        since = px || py ? since + dt : 0
        const k = Math.min(1, Math.max(0, since - 160) / 500) * 0.9 * dt
        if (k > 0) {
          view.set(view.x + px * k, view.y + py * k)
          move(held)
        }
        rolling = requestAnimationFrame(run)
      }
      rolling = requestAnimationFrame(run)
    }
    on(el, 'pointermove', (e) => {
      held = e
      if (!rolling && act && EDGE.includes(act.do)) roll()
    })
    on(el, 'pointerdown', down)
    on(el, 'pointermove', move)
    on(el, 'pointerup', up)
    on(el, 'pointercancel', (e) => {
      fingers.delete(e.pointerId)
      cancel()
    })
    on(el, 'mousedown', (e) => e.button === 1 && e.preventDefault())
    on(el, 'dblclick', (e) => {
      // The board has captured the pointer, so ask what's really under it
      const t = document.elementFromPoint(e.clientX, e.clientY)
      if (!t || now.current.tool !== 'select') return
      // Twice on the middle circle: back to the shape it had
      const arrow = t.closest('[data-grip="m"]') && t.closest<SVGElement>('[data-arrow]')?.dataset.arrow
      if (arrow) return store.change([{ id: arrow, kind: 'arrow', f: { mx: null, my: null } }])
      // Twice on a handle: back to its own size, that way
      const grip = t.closest<HTMLElement>('[data-size]')
      if (grip) return store.change([{ id: grip.dataset.size!, kind: store.things.get(grip.dataset.size!)!.kind, f: { ...(grip.dataset.side !== 'y' && { w: null }), ...(grip.dataset.side !== 'x' && { h: null }) } }])
      const line = t.closest<HTMLElement>('[data-arrow]')?.dataset.arrow
      if (line && now.current.canEdit) return store.edit(line)
      if (!el.contains(t) || t.closest('[data-card], [data-arrow], [data-pin]')) return
      if (now.current.canEdit) make('note', spot(e))
    })
    on(el, 'wheel', (e) => {
      e.preventDefault()
      const unit = e.deltaMode ? 18 : 1
      if (e.ctrlKey || e.metaKey) return view.zoom(view.z * Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) * 0.006), e.clientX, e.clientY)
      if (act) return
      const side = e.shiftKey && !e.deltaX
      view.set(view.x - (side ? e.deltaY : e.deltaX) * unit, view.y - (side ? 0 : e.deltaY) * unit)
    }, { passive: false })

    // Files and words from outside
    on(el, 'dragover', (e) => {
      if (now.current.canEdit) e.preventDefault()
    })
    on(el, 'drop', (e) => {
      e.preventDefault()
      if (!now.current.canEdit || !e.dataTransfer) return
      const files = [...e.dataTransfer.files]
      if (files.length) addFiles(store, files, spot(e), toast)
      else addText(store, e.dataTransfer.getData('text/uri-list').split('\n').find((l) => l && !l.startsWith('#')) || e.dataTransfer.getData('text/plain'), spot(e))
    })
    let mouse: Point | null = null
    on(el, 'pointermove', (e) => (mouse = e.pointerType === 'mouse' ? [e.clientX, e.clientY] : null))
    on(window, 'paste', (e) => {
      if (typing(e.target) || e.defaultPrevented || !now.current.canEdit || !e.clipboardData || document.querySelector('dialog[open], [aria-modal="true"]')) return
      const r = el.getBoundingClientRect()
      const at = view.world(...(mouse ?? [r.left + r.width / 2, r.top + r.height / 3]) as [number, number])
      const cards = clipIn(e.clipboardData)
      if (cards) return paste(cards, mouse ? at : null)
      const files = [...e.clipboardData.files]
      if (files.length) addFiles(store, files, at, toast)
      else if (addText(store, e.clipboardData.getData('text/plain'), at) === 'google') toast('Others see it only if it’s shared with them in Google')
    })

    for (const what of ['copy', 'cut'] as const)
      on(window, what, (e) => {
        if (typing(e.target) || e.defaultPrevented || act || document.querySelector('dialog[open], [aria-modal="true"]')) return
        // Words marked on the page are copied as words
        if (getSelection()?.toString() || !store.selected.size || (what === 'cut' && !now.current.canEdit)) return
        if (copyTo(store, e.clipboardData, what === 'cut')) e.preventDefault()
      })

    on(window, 'keydown', (e) => {
      if (e.key === 'Tab') tabbed = true
      if (e.defaultPrevented || document.querySelector('dialog[open], [aria-modal="true"]')) return
      if (typing(e.target)) return
      if ((e.ctrlKey || e.metaKey) && !e.altKey && /^Key[ZY]$/.test(e.code)) {
        e.preventDefault()
        if (act) return
        settle()
        return e.code === 'KeyY' || e.shiftKey ? store.redo() : store.undo()
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD') {
        e.preventDefault()
        if (now.current.canEdit && !act) twin()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyU') {
        e.preventDefault()
        return act ? undefined : void nav(now.current.above ? boardPath(now.current.above) : '/beaverboard')
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') {
        e.preventDefault()
        return store.select(store.ids.filter((x) => !['ink', 'comment'].includes(store.things.get(x)!.kind) && !store.hidden(x)))
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'Space' && !(tabbed && document.activeElement?.matches('button, a'))) {
        e.preventDefault()
        space = true
        el.classList.add('space')
      } else if (e.key === 'Escape') {
        if (dock.current?.close()) return
        if (act) return cancel()
        setTalk(null)
        setTool('select')
        store.edit(null)
        store.select([])
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && store.selected.size && !act) {
        e.preventDefault()
        wipeOut()
      } else if (e.key === 'Enter' && store.selected.size === 1 && !document.activeElement?.matches('button, a')) {
        const [one] = store.selected
        const { kind } = store.things.get(one)!
        if (!flat(kind)) {
          e.preventDefault()
          if (kind === 'board') open(one)
          else if ((now.current.canEdit && !store.locked(one)) || kind === 'doc') store.edit(one)
        }
      } else if (/^Arrow(Up|Down|Left|Right)$/.test(e.key) && store.selected.size && !act && now.current.canEdit) {
        e.preventDefault()
        const by = e.shiftKey ? 10 : 1
        nudge(e.key === 'ArrowLeft' ? -by : e.key === 'ArrowRight' ? by : 0, e.key === 'ArrowUp' ? -by : e.key === 'ArrowDown' ? by : 0)
      } else if (e.code === 'Slash') {
        e.preventDefault()
        root.current!.querySelector<HTMLInputElement>('.bb-say')?.focus()
      } else if (KEYS[e.code] && (now.current.canEdit || (now.current.canComment && KEYS[e.code] === 'comment'))) setTool(KEYS[e.code])
    })
    on(window, 'keyup', (e) => {
      if (e.code !== 'Space' || !space) return
      e.preventDefault()
      space = false
      el.classList.remove('space')
    })
    on(window, 'blur', () => {
      space = false
      el.classList.remove('space')
      if (act) cancel()
    })
    return () => {
      settle()
      cancel()
      cancelAnimationFrame(rolling)
      end.abort()
    }
  }, [store, view, make, open, toast, moveTo, paste, wipeOut, twin, nav])

  const kinds = useMemo(() => {
    const of = (...k: string[]) => ids.filter((x) => k.includes(store.things.get(x)!.kind))
    const cards = ids.filter((x) => !flat(store.things.get(x)!.kind))
    return { amount: cards.length, cards: cards.filter((x) => !store.hidden(x)), arrows: of('arrow'), ink: of('ink') }
  }, [ids, store])

  // Shown on the board's card, wherever that is
  const { amount } = kinds
  const counted = Number(info.n ?? 0)
  useEffect(() => {
    if (ready && canEdit && shelf.ready && store.read && counted !== amount) shelf.change([{ id, kind: 'board', f: { n: amount } }], true)
  }, [ready, canEdit, store, id, amount, counted])
  const path = trail(id)
  const can: Can = { store, onMove: (all) => setMoving(all), onLook: (card) => setPicking(String(store.things.get(card)!.f.board)), onTalk: (card) => setTalk({ card }), onDelete: wipeOut, onTwin: twin }

  return (
    <div className={`bb${canEdit ? '' : ' bb--look'}${show ? ' presenting' : ''}`} ref={root} dir="ltr">
      <div className="bb-area" ref={area} data-tool={tool} role="application" aria-label={title}>
        <div className="bb-world" ref={world}>
          <svg className="bb-lines" ref={lines}>
            {kinds.arrows.map((x) => (
              <Arrow key={x} store={store} id={x} />
            ))}
          </svg>
          {kinds.cards.map((x) => (
            <Card key={x} store={store} id={x} />
          ))}
          <svg className="bb-lines bb-lines--top">
            {kinds.ink.map((x) => (
              <Ink key={x} store={store} id={x} />
            ))}
            <path ref={scratch} />
          </svg>
          {kinds.arrows.map((x) => (
            <Label key={x} store={store} id={x} />
          ))}
          <div className="bb-band" ref={band} hidden />
          <div ref={guides}><i className="bb-guide" hidden /><i className="bb-guide" hidden /></div>
          <div className="bb-slot" ref={slot} hidden />
          <div className="bb-pins" ref={pins}>
            <Reactions store={store} />
            <Pins store={store} open={talk} onOpen={(p) => setTalk((t) => (t && JSON.stringify(t) === JSON.stringify(p) ? null : p))} />
          </div>
        </div>
      </div>

      {ready && canEdit && !kinds.cards.length && !kinds.ink.length && (
        <p className="bb-hint">
          <span className="fine">Double-click anywhere to write a note</span>
          <span className="coarse">Press + to add your first note</span>
        </p>
      )}

      <header className="bb-top">
        <Link to={path.length ? boardPath(path[path.length - 1].id) : '/beaverboard'} className="bb-back" aria-label="Back">
          <Ic name="back" />
        </Link>
        <Link to="/beaverboard" className="bb-crumb">BeaverBoard</Link>
        <span className="bb-crumb" aria-hidden="true">/</span>
        {path.map((b) => (
          <Fragment key={b.id}>
            <Link to={boardPath(b.id)} className="bb-crumb">{b.title}</Link>
            <span className="bb-crumb" aria-hidden="true">/</span>
          </Fragment>
        ))}
        <button type="button" className="bb-tilebtn" aria-label="Change the icon and color" title="Change the icon and color" disabled={!canEdit} onClick={() => setPicking(id)}>
          <Tile info={info} />
        </button>
        <Name id={id} fixed={!canEdit} />
        {!canEdit && <span className="bb-off">{role === 'commenter' ? 'You can comment' : 'You can view'}</span>}
        {!online && (
          <span className="bb-off" role="status">
            <Ic name="offline" />
            Offline
          </span>
        )}
        {unsaved && <span className="bb-off" role="alert">Not saving on this device</span>}
      </header>

      <Crew store={store} view={view} />
      <Say store={store} view={view} area={area} />
      <div className="bb-tools">
        <BoardMenu store={store} pick={{ canEdit, present: (all) => setShow(all), open: setSheet, keep, paste: () => {
          const c = kept()
          if (c) paste(c, middle())
        } }} />
        {canComment && <SelectionTools {...can} />}
        {canEdit && <><button type="button" className={canUndo ? undefined : 'dim'} aria-label="Undo" title="Undo  Ctrl Z" onClick={() => store.undo()}>
          <Ic name="undo" />
        </button>
        <button type="button" className={canRedo ? undefined : 'dim'} aria-label="Redo" title="Redo  Ctrl Shift Z" onClick={() => store.redo()}>
          <Ic name="redo" />
        </button></>}
        <Faces store={store} view={view} fit={fit} name={name} me={userId} />
      </div>
      {canComment && <Dock ref={dock} tool={tool} canEdit={canEdit} onTool={setTool} picks={picks} onPick={(p) => setPicks((o) => ({ ...o, ...p }))} onAdd={(k) => put(k, middle())} />}
      {menu && <RightMenu can={can} menu={menu} close={() => setMenu(null)} onMake={(k) => make(k, menu.at)} onFit={fit} onPaste={kept() ? () => {
        const c = kept()
        if (c) paste(c, menu.at)
      } : null} />}
      {talk && <Talk key={JSON.stringify(talk)} store={store} view={view} place={talk} onPlace={setTalk} title={title} />}
      {hub && <HubPicker first={hub.what} onClose={() => setHub(null)} onAdd={(f) => {
        const n = store.ids.length % 6
        store.select([store.add('hub', { ...f, x: Math.round(hub.at[0] - 130 + n * 26), y: Math.round(hub.at[1] - 26 + n * 26) })])
      }} />}
      {moving && <MoveSheet store={store} ids={moving} onClose={() => setMoving(null)} onTo={(to) => {
        setMoving(null)
        moveTo(moving, to)
      }} />}
      {show && <Present store={store} view={view} only={show} onClose={stopShow} />}
      {sheet === 'history' && <History store={store} onClose={() => setSheet(null)} />}
      {sheet === 'overview' && <Overview id={id} onClose={() => setSheet(null)} />}
      {sheet === 'template' && <SaveTemplate id={id} onClose={() => setSheet(null)} />}
      {picking && <IconPicker id={picking} onClose={() => setPicking(null)} />}
    </div>
  )
}

/** The board's name, typed right where it stands. */
function Name({ id, fixed }: { id: string; fixed: boolean }) {
  const { info, set } = useBoardInfo(id)
  const title = String(info.title ?? '')
  return (
    <h1>
      <input className="bb-name" dir="auto" value={title} size={Math.max(6, title.length)} placeholder="Name this board" aria-label="Board name" readOnly={fixed} maxLength={200} autoComplete="off"
        onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()} />
    </h1>
  )
}

/** What can be done with the whole board. The chosen cards' buttons take its place. */
function BoardMenu({ store, pick }: { store: Store; pick: { canEdit: boolean; present: (only: string[]) => void; open: (s: 'history' | 'overview' | 'template') => void; keep: (how: 'picture' | 'pdf') => void; paste: () => void } }) {
  const n = useSyncExternalStore(useCallback((fn) => store.on('selection', fn), [store]), () => store.selected.size)
  if (n && store.canComment) return null
  return (
    <Pop icon="dots" label="This board" className="bb-boardmenu">
      {(close) => {
        const go = (fn: () => void) => () => {
          close()
          fn()
        }
        return (
          <>
            <PopItem icon="present" onClick={go(() => (store.ids.some((id) => !flat(store.things.get(id)!.kind)) ? pick.present([]) : undefined))}>Present</PopItem>
            <PopItem icon="overview" onClick={go(() => pick.open('overview'))}>Overview</PopItem>
            <PopItem icon="history" onClick={go(() => pick.open('history'))}>History</PopItem>
            <PopItem icon="picture" onClick={go(() => pick.keep('picture'))}>Save as a picture</PopItem>
            <PopItem icon="print" onClick={go(() => pick.keep('pdf'))}>Print or save as PDF</PopItem>
            {pick.canEdit && kept() && <PopItem icon="copy" hint="Ctrl V" onClick={go(pick.paste)}>Paste cards</PopItem>}
            {pick.canEdit && <PopItem icon="template" onClick={go(() => pick.open('template'))}>Save as a template</PopItem>}
          </>
        )
      }}
    </Pop>
  )
}

const LINES: [How, string][] = [['left', 'Line up left'], ['center', 'Line up centers'], ['right', 'Line up right'], ['top', 'Line up tops'], ['middle', 'Line up middles'], ['bottom', 'Line up bottoms'], ['spreadx', 'Same gaps across'], ['spready', 'Same gaps down']]
/** What can be done with what's chosen. */
interface Can { store: Store; onLook: (card: string) => void; onTalk: (card: string) => void; onMove: (ids: string[]) => void; onDelete: () => void; onTwin: () => void }
/** The chosen cards' buttons slide in together, and out. */
function Shelf({ children }: { children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const e = el.current!
    come(e, { opacity: 0, translate: '14px 0' }, 260)
    return () => {
      const [right, top] = [e.parentElement!.clientWidth - e.offsetLeft - e.offsetWidth, e.offsetTop]
      leave(e, { opacity: 0, translate: '14px 0' }, 130, () => {
        Object.assign(e.style, { position: 'absolute', right: `${right}px`, top: `${top}px` })
        return false
      })
    }
  }, [])
  return <div className="bb-shelf" ref={el}>{children}</div>
}
function Tints({ store, tint, close }: { store: Store; tint: string[]; close: () => void }) {
  const pick = (color: string | null) => () => {
    store.change(tint.map((id) => ({ id, kind: store.things.get(id)!.kind, f: { color } })))
    close()
  }
  const now = store.things.get(tint[0])!.f.color
  return (
    <div className="bb-tints" role="radiogroup" aria-label="Color">
      <button type="button" role="radio" aria-checked={!now} className="none" aria-label="No color" title="No color" onClick={pick(null)} />
      {COLORS.map(([c, name]) => <button key={c} type="button" role="radio" aria-checked={now === c} aria-label={name} title={name} style={{ '--c': `var(--bt-${c})` } as React.CSSProperties} onClick={pick(c)} />)}
    </div>
  )
}
const tintable = (store: Store, ids: string[]) => ids.filter((id) => TINTED.includes(store.things.get(id)!.kind) && !store.locked(id))

/** Everything else that can be done with these: under More, and under the right mouse button. */
function CardItems({ store, ids, close, onMove, onTwin }: { ids: string[]; close: () => void } & Pick<Can, 'store' | 'onMove' | 'onTwin'>) {
  const n = ids.length
  const [one] = ids
  const t = store.things.get(one)!
  const set = (all: string[], f: Fields) => store.change(all.map((id) => ({ id, kind: store.things.get(id)!.kind, f })))
  const card = n === 1 && !flat(t.kind)
  const cards = ids.filter((id) => !flat(store.things.get(id)!.kind))
  const locked = cards.length > 0 && cards.every((id) => store.locked(id))
  const go = (fn: () => void) => () => {
    close()
    fn()
  }
  return (
    <>
      {n > 1 && loose(store, ids).length > 1 && <div className="bb-aligns">{LINES.map(([how, name]) => <button key={how} type="button" role="menuitem" aria-label={name} title={name} onClick={() => align(store, ids, how)}><Ic name={how} /></button>)}</div>}
      {n === 1 && t.kind === 'board' && <PopItem icon="draw" onClick={go(() => store.edit(one))}>Rename</PopItem>}
      {n === 1 && t.kind === 'arrow' && <PopItem icon="label" onClick={go(() => store.edit(one))}>{t.f.label ? 'Change the label' : 'Add a label'}</PopItem>}
      {n === 1 && t.kind === 'column' && <PopItem icon={t.f.shut ? 'unfold' : 'fold'} onClick={go(() => set([one], { shut: !t.f.shut }))}>{t.f.shut ? 'Open the column' : 'Fold the column'}</PopItem>}
      <PopItem icon="copy" hint="Ctrl C" onClick={go(() => copyTo(store, null, false))}>Copy</PopItem>
      {!locked && <PopItem icon="cut" hint="Ctrl X" onClick={go(() => copyTo(store, null, true))}>Cut</PopItem>}
      {!(n === 1 && t.kind === 'board') && <PopItem icon="duplicate" hint="Ctrl D" onClick={go(onTwin)}>Duplicate</PopItem>}
      {cards.length > 0 && !locked && <PopItem icon="into" onClick={go(() => onMove(cards))}>Move to a board</PopItem>}
      {cards.length > 0 && <PopItem icon={locked ? 'unlock' : 'lock'} onClick={go(() => set(cards, { lock: !locked }))}>{locked ? 'Unlock' : 'Lock'}</PopItem>}
      {card && !locked && (typeof t.f.w === 'number' || typeof t.f.h === 'number') && <PopItem icon="natural" onClick={go(() => set([one], { w: null, h: null }))}>Its own size</PopItem>}
    </>
  )
}
function SelectionTools(can: Can) {
  const { store, onLook, onTalk, onDelete } = can
  useSyncExternalStore(
    useCallback((fn) => {
      const offs = [store.on('selection', fn), store.on('any', fn)]
      return () => offs.forEach((o) => o())
    }, [store]),
    () => `${[...store.selected].join()}|${store.version}`,
  )
  const { userId } = useAuth()
  const ids = [...store.selected].filter((x) => store.things.has(x))
  const n = ids.length
  if (!n) return null
  const [one] = ids
  const t = store.things.get(one)!
  const card = n === 1 && !flat(t.kind)
  const talk = card && <button type="button" className="sel" aria-label="Comment" title="Comment" onClick={() => onTalk(one)}><Ic name="comment" /></button>
  const feel = card && userId && (
    <Pop icon="smile" label="React" className="sel">
      {(close) => <div className="bb-emojis">{EMOJI.map((e) => <button key={e} type="button" role="menuitem" aria-label={`React ${e}`} onClick={() => {
        react(store, one, e, userId)
        close()
      }}>{e}</button>)}</div>}
    </Pop>
  )
  if (!store.canEdit) return feel || talk ? <Shelf>{feel}{talk}</Shelf> : null
  const tint = tintable(store, ids)
  const cards = ids.filter((id) => !flat(store.things.get(id)!.kind))
  const locked = cards.length > 0 && cards.every((id) => store.locked(id))
  return (
    <Shelf>
      {feel}
      {talk}
      {card && t.kind === 'board' && <button type="button" className="sel" aria-label="Icon and color" title="Icon and color" onClick={() => onLook(one)}><Ic name="look" /></button>}
      {tint.length > 0 && <Pop icon="look" label="Color" className="sel">{(close) => <Tints store={store} tint={tint} close={close} />}</Pop>}
      <Pop icon="dots" label="More" className="sel">
        {(close) => <CardItems {...can} ids={ids} close={close} />}
      </Pop>
      {!locked && <button type="button" className="sel" aria-label={n > 1 ? `Delete ${n}` : 'Delete'} title="Delete" onClick={onDelete}><Ic name="trash" /></button>}
    </Shelf>
  )
}
/** Under the right mouse button: a card's own list, or on an empty spot what can be put there. */
function RightMenu({ can, menu, close, onMake, onPaste, onFit }: { can: Can; menu: { x: number; y: number; on: boolean }; close: () => void; onMake: (kind: Kind) => void; onPaste: (() => void) | null; onFit: () => void }) {
  const { store, onTalk, onDelete } = can
  const ids = [...store.selected].filter((x) => store.things.has(x) && store.things.get(x)!.f.gone !== true)
  const go = (fn: () => void) => () => {
    close()
    fn()
  }
  const paste = store.canEdit && onPaste && <PopItem icon="paste" hint="Ctrl V" onClick={go(onPaste)}>Paste here</PopItem>
  if (menu.on && ids.length) {
    const tint = tintable(store, ids)
    const card = ids.length === 1 && !flat(store.things.get(ids[0])!.kind)
    return (
      <MenuAt x={menu.x} y={menu.y} label="This card" onClose={close}>
        {store.canEdit && tint.length > 0 && <Tints store={store} tint={tint} close={close} />}
        {store.canEdit ? <CardItems {...can} ids={ids} close={close} /> : <PopItem icon="copy" hint="Ctrl C" onClick={go(() => copyTo(store, null, false))}>Copy</PopItem>}
        {paste}
        {card && store.canComment && <PopItem icon="comment" onClick={go(() => onTalk(ids[0]))}>Comment</PopItem>}
        {store.canEdit && !ids.every((id) => store.locked(id)) && <PopItem icon="trash" hint="Del" onClick={go(onDelete)}>Delete</PopItem>}
      </MenuAt>
    )
  }
  return (
    <MenuAt x={menu.x} y={menu.y} label="Here" onClose={close}>
      {store.canEdit && ([['note', 'Note'], ['todo', 'To-do list'], ['column', 'Column'], ['board', 'Board'], ['heading', 'Heading']] as const).map(([k, name]) => <PopItem key={k} icon={k} onClick={go(() => onMake(k))}>{name}</PopItem>)}
      {paste}
      <PopItem icon="expand" onClick={go(onFit)}>Show everything</PopItem>
    </MenuAt>
  )
}
const TINTED: Kind[] = ['note', 'todo', 'column', 'link', 'file', 'doc', 'hub', 'audio', 'table', 'arrow', 'heading']

function MoveSheet({ store, ids, onTo, onClose }: { store: Store; ids: string[]; onTo: (board: string) => void; onClose: () => void }) {
  const [find, setFind] = useState('')
  const all = targets(store, ids)
    .map((t) => ({ t, name: String(t.f.title || 'New board'), where: trail(t.id).map((b) => b.title).join(' / ') }))
    .filter((b) => `${b.where} ${b.name}`.toLowerCase().includes(find.trim().toLowerCase()))
    .sort((a, b) => `${a.where} ${a.name}`.localeCompare(`${b.where} ${b.name}`))
  return (
    <Sheet open onClose={onClose} title="Move to a board">
      <div className="bb-hubpick">
        <input className="field" type="search" data-autofocus placeholder="Search your boards" aria-label="Search" value={find} onChange={(e) => setFind(e.target.value)} />
        {all.length ? (
          <ul className="bb-pick bb-pick--boards">
            {all.map(({ t, name, where }) => (
              <li key={t.id}><button type="button" onClick={() => onTo(t.id)}><Tile info={t.f} /><span><b dir="auto">{name}</b><small className="soft">{where || 'Project'}</small></span><span /></button></li>
            ))}
          </ul>
        ) : <p className="soft bb-pick">{find ? 'Nothing with that name' : 'There’s no other board you can edit'}</p>}
      </div>
    </Sheet>
  )
}

/** Who's here. Press a face to go to them, press yours to see everything. */
function Faces({ store, view, fit, name, me }: { store: Store; view: View; fit: () => void; name: string; me: string | null }) {
  const here = useSyncExternalStore(
    useCallback((fn) => store.on('people', fn), [store]),
    () => [...store.mates.keys()].join(),
  )
  const all = here ? here.split(',').map((x) => store.mates.get(x)!) : []
  const room = matchMedia('(max-width: 700px)').matches ? 1 : 4
  return (
    <div className="bb-faces" role="group" aria-label="People on this board">
      {all.slice(0, room).map((m) => (
        <button key={m.id} type="button" style={{ '--who': m.color } as React.CSSProperties} aria-label={`Go to ${m.name}`} title={`Go to ${m.name}`} onClick={() => !Number.isNaN(m.x) && view.center(m.x, m.y)}>
          <i><Photo id={m.uid} name={m.name} letters={m.name.slice(0, 1).toUpperCase()} /></i>
        </button>
      ))}
      {all.length > room && <span className="bb-rest">+{all.length - room}</span>}
      <button type="button" className="me" aria-label="Show the whole board" title="Show the whole board" onClick={fit}>
        <i><Photo id={me} name={name} letters={name.slice(0, 1).toUpperCase()} /></i>
      </button>
    </div>
  )
}

/** Press / and type: the others read it at your cursor. Never saved. */
function Say({ store, view, area }: { store: Store; view: View; area: React.RefObject<HTMLDivElement | null> }) {
  const box = useRef<HTMLInputElement>(null)
  const quiet = useRef(0)
  const last = useRef<Point>([0, 0])
  const [on, setOn] = useState(false)
  useEffect(() => {
    const place = (e?: PointerEvent) => {
      if (e) last.current = [e.clientX, e.clientY]
      const r = area.current!.getBoundingClientRect()
      const [x, y] = last.current
      if (box.current) box.current.style.translate = `${Math.max(8, Math.min(r.width - 240, x - r.left + 14))}px ${Math.max(60, Math.min(r.height - 50, y - r.top + 16))}px`
    }
    const r = area.current!.getBoundingClientRect()
    last.current = [r.left + r.width / 2, r.top + r.height / 3]
    place()
    window.addEventListener('pointermove', place)
    return () => {
      window.removeEventListener('pointermove', place)
      clearTimeout(quiet.current)
    }
  }, [area])
  const stop = () => {
    clearTimeout(quiet.current)
    setOn(false)
    store.speak('')
    if (box.current) {
      box.current.value = ''
      box.current.blur()
    }
  }
  const later = (ms: number) => {
    clearTimeout(quiet.current)
    quiet.current = window.setTimeout(stop, ms)
  }
  return (
    <input ref={box} className={on ? 'bb-say on' : 'bb-say'} maxLength={80} tabIndex={-1} placeholder="Say something" aria-label="Say something at your cursor" autoComplete="off" dir="auto"
      onFocus={() => {
        const p = view.world(last.current[0], last.current[1])
        store.at(p[0], p[1], false)
        setOn(true)
        later(6000)
      }}
      onChange={(e) => {
        store.speak(e.target.value)
        later(6000)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          stop()
        }
        if (e.key === 'Enter') later(2500)
      }}
      onBlur={() => on && stop()} />
  )
}
