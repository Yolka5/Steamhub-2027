import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { partName, type Machine, type Part } from '../lib/mfg'
import { cncJob } from '../lib/people/job'
import { pickedFor, stockLabel } from '../lib/people/stock'
import { Stage } from '../lib/people/stage'
import { LEAD, mapName } from '../lib/people/who'
import type { Room, Spot } from '../lib/roomKit'
import { ROOM } from '../lib/workshopRoom'
import { machineView, span, startedAt, STATE_WORD, type MachineView } from '../lib/workshopMap'
import { usePeople } from '../lib/useMfg'
import { ltr, tr } from '../lib/i18n'
import { PartThumb } from './PartThumb'
import { openSolid } from './Solid'

// A clay room with live machine states (WORKSHOP_MAP.md): the workshop, the CNC room, and any
// room drawn with roomKit. Tags are HTML laid over the SVG so their text stays sharp and they can
// hold buttons. Hover opens a tag on a mouse, a tap pins it open anywhere. The red people working
// at the machines are painted on a canvas over it (lib/people).

const fine = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches

// The soft light-to-shadow shading on every face. One set of gradients for the whole page, so
// every map (panel, Home, CNC Home) shares it; the colours come from CSS variables per theme.
const FAMILIES = ['clay', 'run', 'stale', 'urg', 'warm'] as const
function useShading() {
  useEffect(() => {
    if (document.getElementById('wmap-shading')) return
    const stop = (o: number, v: string) => `<stop offset="${o}" style="stop-color:var(${v})"/>`
    const g = (id: string, a: string, b: string) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stop(0, a)}${stop(1, b)}</linearGradient>`
    const defs = FAMILIES.map((f) => g(`wm-${f}-t`, `--${f}-t-back`, `--${f}-t`) + g(`wm-${f}-s`, `--${f}-s`, `--${f}-s-low`) + g(`wm-${f}-w`, `--${f}-w`, `--${f}-w-low`)).join('')
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    el.id = 'wmap-shading'
    el.setAttribute('aria-hidden', 'true')
    el.setAttribute('width', '0')
    el.setAttribute('height', '0')
    el.style.position = 'absolute'
    el.innerHTML = `<defs>${defs}</defs>`
    document.body.appendChild(el)
  }, [])
}

/** The lead line's height. The lathe's is longer, so its tag clears the person beside it. */
const lead = (spot: string) => (spot === 'lathe' ? 84 : 52)

interface Shut {
  l: number
  t: number
  w: number
  h: number
}

/** The closed tag slides out and opens into the card; its green light flies in and draws the part. */
function grow(el: HTMLElement, from: Shut, l: number, t: number) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const W = el.offsetWidth
  const H = el.offsetHeight
  const rtl = getComputedStyle(el).direction === 'rtl'
  const dx = from.l - l - (rtl ? W - from.w : 0)
  const cut = Math.max(0, W - from.w)
  el.animate(
    [
      { transform: `translate(${dx}px, ${from.t - t}px)`, clipPath: `inset(0 ${rtl ? 0 : cut}px ${Math.max(0, H - from.h)}px ${rtl ? cut : 0}px round 8px)` },
      { transform: 'none', clipPath: 'inset(-1px -1px -1px -1px round 8px)' },
    ],
    { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  )
  const spark = el.querySelector<HTMLElement>('.wmap-tag__spark')
  const chip = el.querySelector('.wmap-chip.run')
  const pic = el.querySelector('.wmap-tag__part .thumb')
  if (!spark || !chip || !pic) return
  const o = el.getBoundingClientRect()
  const mid = (e: Element) => {
    const b = e.getBoundingClientRect()
    return [b.left + b.width / 2 - o.left - 4, b.top + b.height / 2 - o.top - 4]
  }
  const [ax, ay] = mid(chip)
  const [bx, by] = mid(pic)
  spark.animate(
    [
      { opacity: 1, transform: `translate(${ax}px, ${ay}px)`, easing: 'ease-in' },
      { opacity: 1, transform: `translate(${(ax + bx) / 2 + (rtl ? -14 : 14)}px, ${(ay + by) / 2}px) scale(1.5)`, offset: 0.55, easing: 'ease-out' },
      { opacity: 0, transform: `translate(${bx}px, ${by}px) scale(0.4)` },
    ],
    { duration: 360, delay: 60 },
  )
}

interface Props {
  room?: Room
  parts: Part[]
  lastUsed: Partial<Record<Machine, number>>
  now: number
  onDone?: (p: Part) => void
  onShow?: (p: Part) => void
  /** Home's mini map: where the machines are, live colours, the people moving, no tags, not interactive. */
  compact?: boolean
}

export function WorkshopMap({ room = ROOM, parts, lastUsed, now, onDone, onShow, compact }: Props) {
  useShading()
  const { nameOf } = usePeople()
  const navigate = useNavigate()
  const links = room.links.map((l) => ({ ...l, go: () => navigate(l.to) }))
  const views = Object.fromEntries(room.machines.map(({ spot, machine }) => [spot, machineView(machine, parts, now, lastUsed[machine] ?? null)])) as Partial<Record<Spot, MachineView>>
  const isMachine = (s: Spot) => !!views[s]
  const [hover, setHover] = useState<Spot | null>(null)
  const [pinned, setPinned] = useState<Spot | null>(null)
  const hideT = useRef(0)
  const wrap = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage | null>(null)
  useEffect(() => {
    if (!svg.current || !canvas.current) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const st = new Stage(room, svg.current, canvas.current, still, (spot, at) => {
      const tag = wrap.current?.querySelector<HTMLElement>(`[data-name="${spot}"]`)
      if (tag) {
        tag.hidden = !at
        if (at) {
          tag.style.left = `${at.fx.toFixed(2)}%`
          tag.style.top = `${at.floor.toFixed(2)}%`
        }
      }
      const el = wrap.current?.querySelector<HTMLElement>(`[data-who="${spot}"]`)
      if (!el) return
      el.hidden = !at
      if (!at) return
      el.style.left = `${at.x.toFixed(2)}%`
      el.style.top = `${at.y.toFixed(2)}%`
    })
    stage.current = st
    return () => {
      st.stop()
      stage.current = null
    }
  }, [room, compact])
  // After every render: cheap, and it's how a Start or a Done reaches the people.
  useEffect(() => stage.current?.update(views, now, wrap.current?.closest('.is-entering') ? 0.9 : 0, parts))
  const fid = `wmap-soft-${useId().replace(/:/g, '')}`
  const hot = pinned ?? hover

  const enter = (s: Spot) => {
    if (!fine()) return
    window.clearTimeout(hideT.current)
    setHover(s)
  }
  const leave = () => {
    if (!fine()) return
    window.clearTimeout(hideT.current)
    // Long enough to cross the gap to a card that opened beside the machine.
    hideT.current = window.setTimeout(() => setHover(null), 260)
  }
  useEffect(() => () => window.clearTimeout(hideT.current), [])

  // A pinned tag closes on a tap anywhere else.
  useEffect(() => {
    if (!pinned) return
    const off = (e: PointerEvent) => {
      const t = e.target as Element
      if (!t.closest?.('.wmap-tag') && !t.closest?.('.wmap__spot') && !t.closest?.('.wmap-who')) setPinned(null)
    }
    document.addEventListener('pointerdown', off)
    return () => document.removeEventListener('pointerdown', off)
  }, [pinned])

  /** Where each closed tag was, so its card can grow out of it. */
  const shut = useRef(new Map<Spot, Shut>())
  /** The machine and its person, as one box the open card stays off. */
  const hides = useRef(new Map<Spot, { l: number; t: number; r: number; b: number }>())

  // Tags sit on the anchors, which move with the SVG's size.
  const place = () => {
    const w = wrap.current
    const s = svg.current
    if (!w || !s) return
    const m = s.getScreenCTM()
    if (!m) return
    const r = w.getBoundingClientRect()
    // Tags stay inside what's on screen, not just inside the map: on a phone the map is wider than
    // the panel that crops it, and the Mill's open tag ended up half off the right edge.
    let lo = Math.max(0, -r.left)
    let hi = Math.min(w.clientWidth, window.innerWidth - r.left)
    let top = -r.top
    for (let a = w.parentElement; a; a = a.parentElement) {
      const cs = getComputedStyle(a)
      const c = a.getBoundingClientRect()
      if (cs.overflowX !== 'visible') {
        lo = Math.max(lo, c.left - r.left)
        hi = Math.min(hi, c.right - r.left)
      }
      if (cs.overflowY !== 'visible') top = Math.max(top, c.top - r.top)
    }
    const fit = (x: number, width: number) => Math.min(Math.max(lo + 4, x), hi - width - 4)
    const at = (spot: Spot) => {
      const p = s.createSVGPoint()
      ;[p.x, p.y] = room.anchors[spot] ?? [0, 0]
      const q = p.matrixTransform(m)
      return [q.x - r.left, q.y - r.top] as const
    }
    // An open card goes where it hides the least: never over its own machine or the person at it
    // if there's any room beside them. It stays put while it's open.
    const box = (el: Element | null) => {
      const b = el?.getBoundingClientRect()
      return b && b.width ? { l: b.left - r.left, t: b.top - r.top, r: b.right - r.left, b: b.bottom - r.top } : null
    }
    type Box = NonNullable<ReturnType<typeof box>>
    const hit = (a: Box, b: Box) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t))
    const beside = (el: HTMLElement, spot: Spot, W: number, H: number) => {
      const [ax, ay] = at(spot)
      const groups = [...s.querySelectorAll(`.wmap__${spot}`)].map(box)
      const mine = [...groups, box(w.querySelector(`[data-who="${spot}"]`)), box(w.querySelector(`[data-name="${spot}"]`))].filter((b): b is Box => !!b)
      const others = [...w.querySelectorAll<HTMLElement>('.wmap-tag, .wmap-who')].filter((e) => e !== el && e.dataset.who !== spot).map(box).filter((b): b is Box => !!b)
      const u = mine.reduce((a, b) => ({ l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) }), { l: ax, t: ay, r: ax, b: ay })
      const gap = 14
      const down = Math.max(w.clientHeight, top + H + 8)
      const xs = [u.r + gap, u.l - gap - W, ax - 28, ax - W / 2, u.r - W, lo + 4, hi - W - 4]
      const ys = [ay - lead(spot) - H, u.t - gap - H, u.b + gap, u.t, (u.t + u.b - H) / 2, u.b - H, top + 4]
      let best = { x: ax - 28, y: ay - lead(spot) - H, u, cost: Infinity }
      for (const x0 of xs)
        for (const y0 of ys) {
          const x = fit(x0, W)
          const y = Math.min(Math.max(top + 4, y0), down - H - 4)
          const b = { l: x, t: y, r: x + W, b: y + H }
          const cost = mine.reduce((n, m) => n + hit(b, m) * 6, 0) + others.reduce((n, m) => n + hit(b, m), 0) + Math.hypot(Math.max(b.l - ax, 0, ax - b.r), Math.max(b.t - ay, 0, ay - b.b)) * 12
          if (cost < best.cost) best = { x, y, u, cost }
        }
      return best
    }
    const cards = new Map<string, Box>()
    // Tags first, so each lead line knows whether its tag flipped below the machine.
    const below = new Set<string>()
    const els = [...w.querySelectorAll<HTMLElement>('[data-anchor]')]
    els.sort((a, b) => Number(a.classList.contains('wmap-lead')) - Number(b.classList.contains('wmap-lead')))
    els.forEach((el) => {
      const spot = el.dataset.anchor as Spot
      const [x, y] = at(spot)
      if (el.classList.contains('wmap-lead')) {
        const card = cards.get(spot)
        el.style.transform = ''
        if (card) {
          // Bridges the gap from the machine and its person to the card, without crossing them.
          const u = hides.current.get(spot) ?? { l: x, t: y, r: x, b: y }
          const mid = (a: number, b: number, c: number, d: number) => (Math.max(a, c) + Math.min(b, d)) / 2
          const sx = card.l > u.r ? u.r : card.r < u.l ? u.l : mid(card.l, card.r, u.l, u.r)
          const sy = card.t > u.b ? u.b : card.b < u.t ? u.t : mid(card.t, card.b, u.t, u.b)
          const dx = Math.min(Math.max(sx, card.l), card.r) - sx
          const dy = Math.min(Math.max(sy, card.t), card.b) - sy
          el.style.left = `${sx - 0.75}px`
          el.style.top = `${sy}px`
          el.style.height = `${Math.hypot(dx, dy)}px`
          el.style.transform = `rotate(${Math.atan2(-dx, dy)}rad)`
          return
        }
        el.style.left = `${x - 0.75}px`
        el.style.top = `${below.has(spot) ? y : y - lead(spot)}px`
        el.style.height = `${lead(spot)}px`
        return
      }
      if (el.classList.contains('wmap-stock')) {
        el.style.left = `${fit(x - el.offsetWidth / 2, el.offsetWidth) + el.offsetWidth / 2}px`
        el.style.top = `${y - 10}px`
        return
      }
      const open = el.classList.contains('is-open')
      if (open) {
        const seen = `${Math.round(lo)} ${Math.round(hi)} ${Math.round(top)} ${el.offsetWidth} ${el.offsetHeight}`
        const was = shut.current.get(spot)
        if (el.dataset.at !== seen) {
          const p = beside(el, spot, el.offsetWidth, el.offsetHeight)
          el.classList.remove('is-below')
          el.style.left = `${p.x}px`
          el.style.top = `${p.y}px`
          el.dataset.at = seen
          hides.current.set(spot, p.u)
        }
        const l = parseFloat(el.style.left)
        const t = parseFloat(el.style.top)
        cards.set(spot, { l, t, r: l + el.offsetWidth, b: t + el.offsetHeight })
        if (was) {
          shut.current.delete(spot)
          grow(el, was, l, t)
        }
        return
      }
      delete el.dataset.at
      const left = fit(x - 28, el.offsetWidth)
      el.style.left = `${left}px`
      const body = el.querySelector<HTMLElement>('.wmap-tag__body')
      const height = el.offsetHeight - (body?.offsetHeight ?? 0)
      // No room above the machine (it's near the top of what's on screen): open below it instead.
      const flip = y - lead(spot) - height < top + 4
      el.classList.toggle('is-below', flip)
      if (flip) below.add(spot)
      el.style.top = `${flip ? y + lead(spot) : y - lead(spot)}px`
      shut.current.set(spot, { l: left, t: flip ? y + lead(spot) : y - lead(spot) - height, w: el.offsetWidth, h: height })
      const ptr = el.querySelector<HTMLElement>('.wmap-tag__ptr')
      // The pointer still points at the machine, but never past the tag's rounded corners.
      if (ptr) ptr.style.left = `${Math.min(Math.max(6, x - left - 7), el.offsetWidth - 20)}px`
    })
  }
  useLayoutEffect(place)
  // The observer always calls the latest place(), so it never works from an old room or size.
  const placeRef = useRef(place)
  useLayoutEffect(() => {
    placeRef.current = place
  })
  useEffect(() => {
    const w = wrap.current
    if (!w) return
    const ro = new ResizeObserver(() => placeRef.current())
    ro.observe(w)
    // Phones swipe the map sideways; the tags follow what's on screen while it scrolls.
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => placeRef.current())
    }
    const scrollers: HTMLElement[] = []
    for (let a = w.parentElement; a; a = a.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(a).overflowX)) {
        a.addEventListener('scroll', onScroll, { passive: true })
        scrollers.push(a)
      }
    }
    return () => {
      ro.disconnect()
      cancelAnimationFrame(frame)
      scrollers.forEach((a) => a.removeEventListener('scroll', onScroll))
    }
  }, [])

  const spotClass = (spot: Spot) => {
    const st = views[spot]?.state ?? 'link'
    return `wmap__spot wmap__${spot} ${st}${hot === spot ? ' is-hot' : ''}`
  }

  const map = (
    <svg ref={svg} onAnimationEnd={compact ? undefined : place} className={`wmap__svg${hot ? ` hot-${hot}` : ''}`} viewBox={compact ? room.miniViewBox : room.viewBox} aria-hidden={compact || undefined} role={compact ? undefined : 'img'} aria-label={compact ? undefined : `${tr(room.name)} map, seen from the ${tr(room.entryLabel).toLowerCase()}`}>
      <defs>
        <filter id={fid} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      <polygon className="floor" points={room.floor} />
      <g filter={`url(#${fid})`}>
        {room.shadows.map((s, i) =>
          s.ellipse ? (
            <ellipse key={i} className="sh" cx={s.ellipse[0]} cy={s.ellipse[1]} rx={s.ellipse[2]} ry={s.ellipse[3]} />
          ) : (
            <polygon key={i} className={`sh${s.spot ? ` sh-${s.spot}` : ''}`} points={s.points} />
          ),
        )}
      </g>
      {room.layers.map((layer, i) => {
        const polys = layer.polys.map((p, j) => <polygon key={j} className={`${p.face} ${p.tone}`} points={p.points} />)
        if (!layer.spot || compact) return layer.spot ? <g key={i} data-layer className={spotClass(layer.spot)}>{polys}</g> : <g key={i} data-layer>{polys}</g>
        const spot = layer.spot
        return (
          <g
            key={i}
            data-layer
            className={spotClass(spot)}
            onPointerEnter={() => enter(spot)}
            onPointerLeave={leave}
            onClick={() => (isMachine(spot) ? setPinned((p) => (p === spot ? null : spot)) : links.find((l) => l.spot === spot)?.go())}
          >
            {polys}
          </g>
        )
      })}
      {!compact && (
        <text className="wmap__entry" x={room.entry[0]} y={room.entry[1]} textAnchor="middle">
          {tr(room.entryLabel)}
        </text>
      )}
    </svg>
  )

  const people = <canvas ref={canvas} className="wmap__people" aria-hidden="true" />
  if (compact)
    return (
      <div className="wmap wmap--mini" ref={wrap}>
        {map}
        {people}
      </div>
    )

  return (
    <div className="wmap" ref={wrap}>
      {map}
      {people}
      {room.machines.map(({ spot, machine }) => {
        const c = views[spot]?.cur
        return (
          <button
            key={spot}
            type="button"
            hidden
            className="wmap-who"
            data-who={spot}
            tabIndex={c ? 0 : -1}
            aria-label={c ? `${mapName(c.maker_id, c.maker_name)}, ${tr(machine)}` : undefined}
            onClick={() => setPinned((p) => (p === spot ? null : spot))}
            onPointerEnter={() => enter(spot)}
            onPointerLeave={leave}
          />
        )
      })}
      {[...room.machines.map(({ spot }) => [spot, mapName(views[spot]?.cur?.maker_id ?? null, views[spot]?.cur?.maker_name)] as const), ['lead', mapName(LEAD, nameOf(LEAD))] as const].map(
        ([spot, name]) =>
          name && (
            <span key={spot} hidden className="wmap-name" data-name={spot} dir="auto" aria-hidden="true">
              {name}
            </span>
          ),
      )}
      {room.machines.map(({ spot, machine }) => {
        const v = views[spot]!
        const open = hot === spot
        return (
          <MachineTag key={spot} spot={spot} machine={machine} view={v} open={open} now={now} onEnter={() => enter(spot)} onLeave={leave} onToggle={() => setPinned((p) => (p === spot ? null : spot))} onDone={onDone} onShow={onShow} />
        )
      })}
      {room.machines.map(({ spot }) => (
        <i key={spot} className="wmap-lead" data-anchor={spot} aria-hidden="true" />
      ))}
      {links.map((l) => (
        <button key={l.spot} type="button" className={`wmap-stock${hot === l.spot ? ' is-hot' : ''}`} data-anchor={l.spot} onClick={l.go} onPointerEnter={() => enter(l.spot)} onPointerLeave={leave}>
          {tr(l.label)}
        </button>
      ))}
    </div>
  )
}

/** The stock they're using, or what the part needs when nobody picked any. */
function StockLine({ part }: { part: Part }) {
  const [s, setS] = useState<ReturnType<typeof stockLabel> | null>(null)
  useEffect(() => {
    let live = true
    pickedFor(part).then((q) => live && setS(stockLabel(part, q)))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only other stock changes the line
  }, [part.id, part.piece_id, part.plate_id])
  if (!s?.text) return null
  return (
    <p className="num">
      {tr(s.picked ? 'Stock' : 'No stock picked, needs')}: {ltr(s.text)}
    </p>
  )
}

/** What's being made: the DXF for a CNC part that has one, else the 3D picture. A tap opens it in 3D. */
function PartPic({ part }: { part: Part }) {
  const [d, setD] = useState<string | null>(null)
  useEffect(() => {
    setD(null)
    if (part.machine !== 'CNC') return
    let live = true
    cncJob(part).then((j) => live && setD(j.d))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only another part or another file changes the picture
  }, [part.id, part.machine, part.own_dxf_path, part.geometry_path])
  if (!d) return <PartThumb part={part} />
  return (
    <span className={`thumb${part.geometry_path ? ' thumb--open' : ''}`} onClick={part.geometry_path ? () => openSolid(part) : undefined}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <path className="wmap-pic__line" d={d} pathLength={1} />
        <path className="wmap-pic__cut" d={d} pathLength={1} />
      </svg>
    </span>
  )
}

function MachineTag(props: {
  spot: Spot
  machine: Machine
  view: MachineView
  open: boolean
  now: number
  onEnter: () => void
  onLeave: () => void
  onToggle: () => void
  onDone?: (p: Part) => void
  onShow?: (p: Part) => void
}) {
  const { spot, machine, view: v, open, now } = props
  const navigate = useNavigate()
  const lines: ReactNode[] = []
  const acts: ReactNode[] = []
  if (v.cur) {
    const c = v.cur
    lines.push(
      <p key="part" className="wmap-tag__strong num">
        {ltr(`${c.part_no} · ${partName(c)}`)}
      </p>,
      <p key="who" className="num">
        {mapName(c.maker_id, c.maker_name)} · started {span(now - startedAt(c))} ago
      </p>,
      <StockLine key="stock" part={c} />,
    )
    if (v.state === 'stale') {
      lines.push(<p key="stale">Still running, or did someone forget Done?</p>)
      acts.push(
        <button key="done" type="button" className="q-btn q-btn--small q-btn--main" onClick={() => props.onDone?.(c)}>
          Mark done
        </button>,
      )
    }
    if (v.urgent.length)
      lines.push(
        <p key="urg">
          <i className="wmap-chip urg" /> Urgent {v.urgent[0].part_no} waiting next
        </p>,
      )
    acts.push(
      <button key="show" type="button" className="q-btn q-btn--small" onClick={() => props.onShow?.(c)}>
        Show in list
      </button>,
    )
  } else {
    if (v.urgent.length)
      lines.push(
        <p key="urg" className="wmap-tag__strong num">
          {ltr(`${v.urgent[0].part_no} · ${partName(v.urgent[0])}`)} · urgent
        </p>,
      )
    const n = v.waiting.length
    lines.push(
      <p key="wait" className="num">
        {n ? `${n} ${tr(machine)} part${n === 1 ? '' : 's'} waiting` : 'Nothing waiting'} · {v.lastUsed ? `last used ${span(now - v.lastUsed)} ago` : 'not used this week'}
      </p>,
    )
    const next = v.urgent[0] ?? v.waiting[0]
    if (next)
      acts.push(
        <button key="show" type="button" className="q-btn q-btn--small" onClick={() => props.onShow?.(next)}>
          Show in list
        </button>,
      )
  }
  // The saw used to open the cut list; as the Gerong it still does, from its tag.
  if (machine === 'Gerong')
    acts.push(
      <button key="cut" type="button" className="q-btn q-btn--small" onClick={() => navigate('/stock/cut')}>
        Cut list
      </button>,
    )
  return (
    <div className={`wmap-tag${open ? ' is-open' : ''}`} data-anchor={spot} onPointerEnter={props.onEnter} onPointerLeave={props.onLeave}>
      <button type="button" className="wmap-tag__head" aria-expanded={open} onClick={props.onToggle}>
        <b>{tr(machine)}</b>
        <span className="wmap-tag__st">
          <i className={`wmap-chip ${v.state}`} />
          <span className={`wmap-tag__word ${v.state}`}>{STATE_WORD[v.state]}</span>
          {v.cur && v.urgent.length > 0 && <i className="wmap-chip urg" title="Urgent part waiting" />}
        </span>
      </button>
      <div className="wmap-tag__body">
        <div>
          <div className="wmap-tag__in">
            {v.cur ? (
              <div className={`wmap-tag__part ${v.state}`}>
                <PartPic part={v.cur} />
                <div>{lines}</div>
              </div>
            ) : (
              lines
            )}
            {acts.length > 0 && <div className="wmap-tag__acts">{acts}</div>}
          </div>
        </div>
      </div>
      <i className="wmap-tag__ptr" />
      <i className="wmap-tag__spark" />
    </div>
  )
}
