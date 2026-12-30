import type { Part } from '../mfg'
import type { Poly, Room, Spot } from '../roomKit'
import { startedAt, type MachineView } from '../workshopMap'
import { makePainter, type Painter } from './draw.js'
import { cncJob } from './job'
import { barFor, barProp } from './stock'
import { MOVE, REST, type Bar, type Job, type Motions, type Prop, type Worked } from './motion.js'
import { clumsy, ENTER, leaving, person, ready, waiting, working, type Figure } from './moves.js'
import { Roamer, type Made, type WorkshopSpot } from './roam.js'
import { CLUMSY, CREW, hasCrew, LEAD, modelOf } from './who'
import { silly } from './silly.js'

// The people on the workshop map, and the machines moving under their hands. React draws the room;
// this moves its polygons and paints the people on a canvas over it, a frame at a time.

// One painter per body, loaded when that person is first on a map.
const painters = new Map<string, Promise<Painter | null>>()
const getPainter = (url: string) => {
  let p = painters.get(url)
  if (!p) {
    p = fetch(url)
      .then((r) => r.json())
      .then(makePainter)
      .catch(() => {
        painters.delete(url)
        return null
      })
    painters.set(url, p)
  }
  return p
}

/** A part started this recently still gets its walk to the machine, once per device session. */
const FRESH = 2 * 60_000
const walked = new Set<string>()
/** 30 pictures a second is plenty here, and kind to the workshop PC. */
const FRAME = 1000 / 31

interface Actor {
  key: string
  spot: Worked
  /** Seconds on the stage's clock: Start, and Done (null while they work). */
  start: number
  done: number | null
  stale: boolean
  /** They walk in; counts as shown once it's really on screen. */
  walks: boolean
  job: Job | null
  /** The bar on the machine, and what they carry in and out. */
  bar: Bar | null
  stock?: string
  props: { in?: Prop; out?: Prop }
  /** The workshop lead: comes from around the room, and stays around after Done (roam.js). */
  lead: boolean
  clumsy: boolean
  /** Their place in a made-up crew, or -1. */
  crew: number
  /** Their body, once it's loaded. */
  pt: Painter | null
}

/** In % of the map: the middle of the person, and `floor` under their feet. */
export interface Place {
  x: number
  y: number
  fx: number
  floor: number
}

interface Shape {
  y: number
  pts: [number, number][]
  box: [number, number, number, number]
  path?: Path2D
}
const shape = (p: Poly): Shape => {
  const pts = p.points.split(' ').map((a) => a.split(',').map(Number) as [number, number])
  const xs = pts.map((a) => a[0])
  const ys = pts.map((a) => a[1])
  return { y: p.y, pts, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
}
const path = (s: Shape) => (s.path ??= new Path2D(`M${s.pts.map((a) => a.join(' ')).join('L')}Z`))
/** These say how far the work got, so they don't glide back. */
const KEEP = new Set(['spin', 'cut', 'pass', 'holes', 'fall', 'feed'])
/** What the workshop lead goes by: today's parts, with the database's own times. */
const DAY = 14 * 3600_000
const made = (parts: Part[], room: Room, now: number): Made[] =>
  parts
    .filter((p) => p.started_at && (p.status === 'doing' || (p.status === 'done' && p.done_at && now - Date.parse(p.done_at) < DAY)))
    .map((p) => ({
      key: `${p.id}:${startedAt(p)}`,
      spot: (room.machines.find((m) => m.machine === p.machine && m.spot in REST)?.spot ?? null) as WorkshopSpot | null,
      lead: p.maker_id === LEAD,
      start: startedAt(p) / 1000,
      end: p.status === 'done' ? Date.parse(p.done_at!) / 1000 : null,
    }))
    .filter((p) => p.lead || p.spot)
    .sort((a, b) => a.start - b.start || (a.key < b.key ? -1 : 1))
const ease = (x: number) => {
  const k = Math.min(1, Math.max(0, x))
  return k * k * (3 - 2 * k)
}

export class Stage {
  private groups: SVGElement[][]
  private last: string[][]
  private shapes: Shape[][]
  private actors: Actor[] = []
  private roam: Roamer | null = null
  private leadPt: Painter | null = null
  /** The live map; a replay of an old day (SteamLab) has nobody just passing by. */
  private live = false
  private timer = 0
  private leadPart: Prop | undefined
  private raf = 0
  private prev = 0
  private ran: string[] = []
  private moved = ''
  private seen = true
  private gone = false
  private io: IntersectionObserver
  private ro: ResizeObserver
  private mo: MutationObserver
  private vb: number[]
  private room: Room
  private cv: HTMLCanvasElement
  private still: boolean
  /** Told where each person stands, in % of the map, so a tap can land on them. */
  private onPlace?: (spot: Spot | 'lead', at: Place | null) => void

  constructor(room: Room, svg: SVGSVGElement, cv: HTMLCanvasElement, still: boolean, onPlace?: Stage['onPlace']) {
    this.room = room
    this.cv = cv
    this.still = still
    this.onPlace = onPlace
    this.vb = (svg.getAttribute('viewBox') ?? room.viewBox).split(/\s+/).map(Number)
    this.groups = [...svg.querySelectorAll('g[data-layer]')].map((g) => [...g.children] as SVGElement[])
    this.last = room.layers.map((l) => l.polys.map((p) => p.points))
    this.shapes = room.layers.map((l) => l.polys.map(shape))
    if (!still && room.machines.some((m) => m.spot === 'mill')) this.roam = new Roamer()
    this.io = new IntersectionObserver((e) => {
      this.seen = e[e.length - 1].isIntersecting
      this.wake()
    })
    this.io.observe(cv)
    this.ro = new ResizeObserver(() => this.wake())
    this.ro.observe(cv)
    this.mo = new MutationObserver(() => this.wake())
    this.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  }

  stop() {
    this.gone = true
    clearTimeout(this.timer)
    cancelAnimationFrame(this.raf)
    this.io.disconnect()
    this.ro.disconnect()
    this.mo.disconnect()
    this.animate({})
  }

  /** Who works where now. `delay`: seconds until the map has finished opening. */
  update(views: Partial<Record<Spot, MachineView>>, now: number, delay = 0, parts: Part[] = []) {
    const t = performance.now() / 1000
    this.live = !!this.roam && Math.abs(now - Date.now()) < 120_000
    clearTimeout(this.timer)
    if (this.roam && this.live) {
      const w = Date.now() / 1000
      this.roam.set(made(parts, this.room, now))
      const wait = this.roam.soon(w) - w
      if (!this.leadPt && (wait < 60 || parts.some((p) => p.status === 'doing' && p.maker_id === LEAD)))
        getPainter(modelOf(LEAD)).then((p) => {
          this.leadPt = p
          this.wake()
        })
      // Here on the second they come in, not at the next update
      if (wait > 0 && wait < 60) this.timer = window.setTimeout(() => this.wake(), wait * 1000 + 30)
    }
    for (const { spot } of this.room.machines) {
      if (!(spot in REST)) continue
      const m = spot as Worked
      const cur: Part | null = views[spot]?.cur ?? null
      const key = cur ? `${cur.id}:${startedAt(cur)}` : ''
      const at = this.actors.find((a) => a.spot === m && a.done === null)
      if (at && at.key !== key) {
        if (this.still || at.stale) this.actors = this.actors.filter((a) => a !== at)
        else at.done = t
      }
      if (!cur) continue
      const stale = views[spot]!.state === 'stale'
      if (at?.key === key) {
        at.stale = stale
        this.fetchStock(at, cur)
        continue
      }
      const lead = this.live && cur.maker_id === LEAD
      const walk = !lead && !this.still && !stale && now - startedAt(cur) < FRESH && !walked.has(key)
      // Already at it: somewhere in the middle, so the machines don't all move in step.
      const a: Actor = {
        key,
        spot: m,
        start: walk ? t + delay : t - ready(m) - 3 - ((cur.part_no * 7) % 13),
        done: null,
        stale,
        walks: walk,
        job: null,
        bar: null,
        props: {},
        lead,
        clumsy: CLUMSY.has(modelOf(cur.maker_id, cur.maker_name)),
        crew: hasCrew && !cur.maker_id ? CREW.indexOf(cur.maker_name ?? '') : -1,
        pt: null,
      }
      this.actors.push(a)
      getPainter(modelOf(cur.maker_id, cur.maker_name)).then((p) => {
        a.pt = p
        // A walk waits for the model, or its first seconds would go by unseen.
        if (walk && !walked.has(key)) a.start = Math.max(a.start, performance.now() / 1000)
        this.wake()
      })
      this.fetchStock(a, cur)
    }
    this.wake()
  }

  /** What's on the machine; asked again when another piece or plate is picked. */
  private fetchStock(a: Actor, p: Part) {
    const key = `${p.piece_id ?? ''}:${p.plate_id ?? ''}`
    if (a.stock === key) return
    a.stock = key
    if (a.spot === 'cnc')
      cncJob(p).then((j) => {
        a.job = j.job
        a.props = { out: j.job.prop }
        this.wake()
      })
    else
      barFor(p).then((b) => {
        a.bar = b
        a.props = { in: barProp(b, b.len), out: barProp(b, b.made) }
        this.wake()
      })
  }

  private wake() {
    cancelAnimationFrame(this.raf)
    if (this.gone) return
    this.raf = requestAnimationFrame(this.tick)
  }

  private tick = (ms: number) => {
    if (this.gone || !this.seen) return
    const busy = !this.still && (this.actors.length > 0 || (this.live && !!this.roam?.here))
    if (busy) this.raf = requestAnimationFrame(this.tick)
    if (busy && ms - this.prev < FRAME) return
    this.prev = ms
    this.frame(ms / 1000)
    if (!busy && this.live && this.roam?.here) this.wake()
  }

  private worked = (a: Actor, t: number) => Math.max(0, t - a.start - ready(a.spot))

  private figure(a: Actor, t: number): Figure | null {
    if (a.stale) return waiting(a.spot, this.still ? 1 : t)
    if (this.still) return working(a.spot, 1, a.job)
    const f = a.done === null || a.lead ? person(a.spot, Math.max(0, t - a.start), a.job) : a.done < a.start ? null : leaving(a.spot, t - a.done, this.worked(a, a.done), a.job)
    const fun = f && a.crew >= 0 && a.done === null ? silly(f, t - a.start, a.crew) : null
    if (fun) return fun
    return f && a.clumsy ? clumsy(f, t - (a.done ?? a.start)) : f
  }

  /** The machine under their hands: starts when they're at it, eases home after Done. */
  private motion(a: Actor, t: number): Motions[Worked] | null {
    const rest = REST[a.spot] as unknown as Record<string, number>
    const glide = (from: Record<string, number>, k: number, load: boolean) => {
      const o: Record<string, unknown> = a.spot === 'cnc' ? { load, job: a.job } : { load, bar: a.bar }
      for (const n in rest) o[n] = KEEP.has(n) ? from[n] : from[n] + (rest[n] - from[n]) * k
      return o as unknown as Motions[Worked]
    }
    const run = (w: number) => MOVE[a.spot](w, a.job) as unknown as Record<string, number>
    if (a.stale) return glide(rest, 1, true)
    if (this.still) return glide(run(a.spot === 'cnc' ? 30 : a.spot === 'mill' ? 9 : 1), 0, true)
    if (a.done !== null && !a.lead) {
      const u = t - a.done
      const w = this.worked(a, a.done)
      return u > 1.6 || !w ? null : glide(run(w), ease(u / 1.5), u < 0.45)
    }
    const w = this.worked(a, t)
    return w ? glide(run(w), 1 - ease(w / 0.5), true) : null
  }

  private frame(t: number) {
    const an: Motions = {}
    const people: [Figure, Painter][] = []
    const where = new Map<Spot | 'lead', Place>()
    const w = Date.now() / 1000
    const lead = this.roam && this.live ? this.roam.frame(w) : null
    this.actors = this.actors.filter((a) => {
      if (!a.pt) return a.done === null
      if (a.lead) {
        // Not at the PC yet, or already done: then they're drawn from around the room.
        const at = this.roam!.work
        if (at?.key !== a.key) return a.done === null
        a.stale = false
        a.start = t - (w - at.at) - ENTER // already inside
        this.leadPart = a.props.out
      }
      const f = this.figure(a, t)
      if (!f) return false
      const at = working(a.spot, 0, a.job).pos
      f.near = 1 - ease(Math.hypot(f.pos[0] - at[0], f.pos[1] - at[1]) / 0.35)
      if (a.lead) f.a = 1
      f.prop = a.done === null || a.lead ? a.props.in : a.props.out
      people.push([f, a.pt])
      if (a.walks && t > a.start + 1) walked.add(a.key)
      if (a.done === null || a.lead) where.set(a.spot, this.spotOf(f))
      const m = this.motion(a, t)
      // Someone new may already be at the machine while the last one leaves.
      if (m && (a.done === null || a.lead || !an[a.spot])) Object.assign(an, { [a.spot]: m })
      return true
    })
    if (lead && this.leadPt) {
      if (lead.load === 'part') lead.prop = this.leadPart
      people.push([lead, this.leadPt])
      if (lead.a > 0.5) where.set('lead', this.spotOf(lead))
    }
    this.animate(an)
    this.paint(people)
    if (this.onPlace) for (const { spot } of this.room.machines) this.onPlace(spot, where.get(spot) ?? null)
    this.onPlace?.('lead', where.get('lead') ?? null)
  }

  private spotOf(f: Figure): Place {
    const { s, kx, ky, ys, ox, oy } = this.room.cam
    const [vx, vy, vw, vh] = this.vb
    return {
      x: ((ox + f.pos[0] * s + 0.9 * s * kx - vx) / vw) * 100,
      y: ((oy + f.pos[1] * s * ys - 0.9 * s * ky - vy) / vh) * 100,
      fx: ((ox + f.pos[0] * s - vx) / vw) * 100,
      floor: ((oy + (f.pos[1] + 0.3) * s * ys - vy) / vh) * 100,
    }
  }

  /** Moves only the polygons that changed. */
  private animate(an: Motions) {
    const key = JSON.stringify(an, (k, v) => (k === 'job' ? undefined : v))
    if (!this.room.build || (key === this.moved && !an.cnc)) return
    if (key === '{}' && !this.moved) return
    this.moved = key
    // One that just stopped is drawn once more, back at rest
    const now = Object.keys(an)
    const next = this.room.build(an, [...new Set([...now, ...this.ran])])
    this.ran = now
    next.layers.forEach((l, i) => {
      if (l.same) return
      const els = this.groups[i]
      if (!els) return
      l.polys.forEach((p, j) => {
        let el = els[j]
        const cls = `${p.face} ${p.tone}`
        if (!el) {
          el = document.createElementNS('http://www.w3.org/2000/svg', 'polygon')
          els[0].parentNode!.appendChild(el)
          els.push(el)
        }
        if (el.getAttribute('class') !== cls) el.setAttribute('class', cls)
        if (this.last[i][j] !== p.points) {
          el.setAttribute('points', p.points)
          this.last[i][j] = p.points
          this.shapes[i][j] = shape(p)
        }
      })
      while (els.length > l.polys.length) {
        els.pop()!.remove()
        this.last[i].pop()
        this.shapes[i].pop()
      }
    })
  }

  private paint(people: [Figure, Painter][]) {
    const { cv, vb } = this
    const { cam } = this.room
    const { s, ox, oy, ys } = cam
    const width = cv.clientWidth
    if (!width) return
    const dark = document.documentElement.dataset.theme === 'dark'
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const W = Math.round(width * dpr)
    const H = Math.round((W * vb[3]) / vb[2])
    if (cv.width !== W || cv.height !== H) {
      cv.width = W
      cv.height = H
    }
    const c = cv.getContext('2d')
    if (!c) return
    const k = W / vb[2]
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, W, H)
    const pool = (x: number, y: number, rx: number, ry: number, rgb: string, a: number) => {
      c.save()
      c.translate(ox + x * s, oy + y * s * ys)
      c.scale(rx * s, ry * s)
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
      g.addColorStop(0, `rgba(${rgb},${a})`)
      g.addColorStop(0.45, `rgba(${rgb},${a * 0.55})`)
      g.addColorStop(1, `rgba(${rgb},0)`)
      c.fillStyle = g
      c.beginPath()
      c.arc(0, 0, 1, 0, 7)
      c.fill()
      c.restore()
    }
    for (const [p, pt] of people.sort((a, b) => a[0].pos[1] - b[0].pos[1])) {
      const b = pt.render(p, cam, s * k * (k * s < 230 ? 2 : 1.25), dark)
      const X = ox + b.x * s
      const Y = oy + b.y * s
      const w = pt.BW * s
      const h = pt.BH * s
      c.setTransform(k, 0, 0, k, -vb[0] * k, -vb[1] * k)
      pool(p.pos[0] + 0.05, p.pos[1] - 0.02, 0.62, 0.46, dark ? '255,50,30' : '225,30,15', p.a * (dark ? 0.2 : 0.15))
      pool(p.pos[0] + 0.05, p.pos[1] - 0.03, 0.36, 0.25, dark ? '0,0,0' : '70,10,5', p.a * (dark ? 0.6 : 0.3))
      for (const f of b.feet) pool(f[0], f[1], 0.16, 0.11, dark ? '0,0,0' : '60,8,5', p.a * (dark ? 0.7 : 0.45) * Math.max(0.15, 1 - f[2] * 9))
      c.globalAlpha = p.a
      c.imageSmoothingQuality = 'high'
      c.drawImage(pt.cv, X, Y, w, h)
      c.globalAlpha = 1
      // What stands between you and the person covers them.
      c.globalCompositeOperation = 'destination-out'
      for (const l of this.shapes) for (const o of l) if (o.y > 0 && o.y > p.pos[1] + 0.1 && o.box[0] < X + w && o.box[2] > X && o.box[1] < Y + h && o.box[3] > Y) c.fill(path(o))
      c.globalCompositeOperation = 'source-over'
    }
  }
}
