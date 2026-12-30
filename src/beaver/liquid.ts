// The dock's liquid: rounded boxes behind the crisp buttons, blurred and cut again so they run into
// each other. Springs move them. Menus swell out of the dock on a thin neck, snap free, and drain
// back. The black selection stretches between tools.
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

interface Spring {
  x: number
  v: number
  t: number
  k: number
  c: number
}
const spring = (k: number, c: number): Spring => ({ x: 0, v: 0, t: 0, k, c })
const snap = (s: Spring, v: number) => {
  s.x = s.t = v
  s.v = 0
}

export class Liquid {
  private P = { x: spring(330, 31), y: spring(400, 35), w: spring(300, 30), h: spring(360, 33), neck: spring(210, 25) }
  private L = { x: spring(620, 44), w: spring(520, 42) }
  private T = { x: spring(250, 29), w: spring(300, 33) }
  private all = [...Object.values(this.P), ...Object.values(this.L), ...Object.values(this.T)]
  private raf = 0
  private last = 0
  private timers: number[] = []
  private neckX = 0
  private dock = { left: 0, top: 0, width: 0, height: 0 }
  private menu: { el: HTMLElement; btn: HTMLElement; w: number; h: number; left: number; top: number; x: number } | null = null
  private open = false
  private placed = false
  private root: HTMLElement
  private bar: HTMLElement
  private svg: SVGSVGElement
  constructor(root: HTMLElement, bar: HTMLElement, svg: SVGSVGElement) {
    this.root = root
    this.bar = bar
    this.svg = svg
  }
  stop() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.timers.forEach(clearTimeout)
  }

  /** The liquid's colours live in its filter. */
  paintTheme() {
    const light = document.documentElement.dataset.theme !== 'dark'
    const m = this.svg.querySelectorAll('feColorMatrix')
    const row = (v: number[]) => v.map((n) => `0 0 0 0 ${n}`).join(' ')
    m[0].setAttribute('values', `${row(light ? [1, 1, 1] : [0.11, 0.11, 0.11])} 0 0 0 20 -9.5`)
    m[1].setAttribute('values', `${row(light ? [0.845, 0.845, 0.82] : [0.204, 0.204, 0.204])} 0 0 0 20 -8.36`)
    m[2].setAttribute('values', `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${light ? 0.16 : 0.5} 0`)
    m[3].setAttribute('values', `${row(light ? [0.078, 0.078, 0.075] : [0.95, 0.95, 0.937])} 0 0 0 12 -5.5`)
  }

  private rect(el: Element) {
    const o = this.root.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    return { left: r.left - o.left, top: r.top - o.top, width: r.width, height: r.height }
  }
  private mid(el: Element) {
    const r = this.rect(el)
    return [r.left + r.width / 2, r.width]
  }
  private goal(btn: HTMLElement, el: HTMLElement) {
    el.classList.add('on')
    const w = el.offsetWidth
    const h = el.offsetHeight
    const [x] = this.mid(btn)
    const left = Math.max(10, Math.min(this.root.clientWidth - 10 - w, x - w / 2))
    const top = this.dock.top - 14 - h
    el.style.left = `${left}px`
    el.style.top = `${top}px`
    return { el, btn, w, h, left, top, x }
  }

  /** Sizes changed: everything jumps to its place. */
  layout(tool: HTMLElement | null) {
    const W = this.root.clientWidth
    const H = this.root.clientHeight
    const D = (this.dock = this.rect(this.bar))
    const l = Math.max(0, D.left - 190)
    const t = Math.max(0, D.top - 530)
    const areas: [string, number, number, number, number][] = [
      ['bb-goo', l, t, Math.min(W, D.left + D.width + 190) - l, H - t],
      ['bb-goo2', D.left - 10, D.top - 10, D.width + 20, D.height + 20],
    ]
    for (const [id, x, y, w, h] of areas) {
      const f = this.svg.querySelector(`#${id}`)!
      Object.entries({ x, y, width: w, height: h }).forEach(([k, v]) => f.setAttribute(k, String(v)))
    }
    if (tool) {
      const [x, w] = this.mid(tool)
      for (const s of [this.L, this.T]) {
        snap(s.x, x)
        snap(s.w, w)
      }
      this.placed = true
    }
    if (this.open && this.menu) {
      const g = (this.menu = this.goal(this.menu.btn, this.menu.el))
      this.neckX = g.x
      snap(this.P.x, g.left + g.w / 2)
      snap(this.P.y, g.top + g.h)
      snap(this.P.w, g.w)
      snap(this.P.h, g.h)
    } else {
      snap(this.P.y, D.top + 26)
      snap(this.P.w, 0)
      snap(this.P.h, 0)
    }
    snap(this.P.neck, 0)
    this.paint()
  }

  select(tool: HTMLElement) {
    if (!this.placed) return this.layout(tool)
    const [x, w] = this.mid(tool)
    this.L.x.t = this.T.x.t = x
    this.L.w.t = this.T.w.t = w
    this.wake()
  }

  show(btn: HTMLElement, el: HTMLElement, shown: () => void) {
    const fresh = !this.open
    this.timers.forEach(clearTimeout)
    this.timers = []
    this.root.querySelectorAll('.bb-panel').forEach((p) => p.classList.remove('in', 'on'))
    const g = (this.menu = this.goal(btn, el))
    this.neckX = g.x
    const P = this.P
    if (fresh && P.h.x < 4) {
      snap(P.x, g.x)
      snap(P.y, this.dock.top + 26)
      snap(P.w, 30)
      snap(P.h, 22)
      snap(P.neck, 34)
    } else {
      P.neck.x = 6
      P.neck.v = 420
    }
    this.open = true
    P.neck.t = 30
    P.x.t = g.left + g.w / 2
    P.y.t = g.top + g.h
    P.w.t = g.w
    P.h.t = g.h
    this.after(120, () => {
      P.neck.t = 0
      this.wake()
    })
    this.after(still() ? 0 : 110, () => {
      el.classList.add('in')
      shown()
    })
    this.wake()
  }
  hide() {
    if (!this.open || !this.menu) return
    this.open = false
    this.timers.forEach(clearTimeout)
    this.timers = []
    const g = this.menu
    const P = this.P
    g.el.classList.remove('in')
    P.neck.t = 32
    P.x.t = g.x
    P.y.t = this.dock.top + 26
    P.w.t = 26
    P.h.t = 0
    this.after(170, () => {
      P.neck.t = 0
      this.wake()
    })
    this.after(130, () => g.el.classList.remove('on'))
    this.wake()
  }
  private after(ms: number, fn: () => void) {
    this.timers.push(window.setTimeout(fn, ms))
  }

  private wake() {
    if (still()) this.all.forEach((s) => snap(s, s.t))
    if (this.raf) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }
  private frame = (now: number) => {
    const dt = Math.min(0.034, Math.max(0, now - this.last) / 1000)
    this.last = now
    let live = false
    for (const s of this.all) {
      for (let i = 0; i < 4; i++) {
        s.v += ((s.k * (s.t - s.x) - s.c * s.v) * dt) / 4
        s.x += (s.v * dt) / 4
      }
      if (Math.abs(s.t - s.x) < 0.1 && Math.abs(s.v) < 2) snap(s, s.t)
      else live = true
    }
    this.paint()
    this.raf = live ? requestAnimationFrame(this.frame) : 0
  }
  private box(name: string, x: number, y: number, w: number, h: number, r: number) {
    const e = this.svg.querySelector(`[data-g=${name}]`)!
    w = Math.max(0, w)
    h = Math.max(0, h)
    Object.entries({ x, y, width: w, height: h, rx: Math.min(r, w / 2, h / 2) }).forEach(([k, v]) => e.setAttribute(k, String(v)))
  }
  private paint() {
    const { P, L, T, dock: D } = this
    this.box('dock', D.left, D.top, D.width, D.height, 17)
    const w = Math.max(0, P.w.x)
    const h = Math.max(0, P.h.x)
    const px = P.x.x - w / 2
    const py = P.y.x - h
    this.box('panel', px, py, w, h, 17)
    const nw = Math.max(0, P.neck.x)
    this.box('neck', this.neckX - nw / 2, P.y.x - 8, nw, Math.max(0, D.top - P.y.x) + 16, 6)
    const g = this.menu
    if (g)
      g.el.style.clipPath = `inset(${Math.max(0, py - g.top)}px ${Math.max(0, g.left + g.w - px - w)}px ${Math.max(0, g.top + g.h - P.y.x)}px ${Math.max(0, px - g.left)}px round 14px)`
    // The selection: a fast front, a slower back, and a thread between them that thins as they part
    const pad = parseFloat(getComputedStyle(this.bar).paddingTop)
    const by = D.top + pad
    const bh = D.height - pad * 2
    const d = Math.abs(L.x.x - T.x.x)
    const sq = Math.min(1, d / 190)
    const lh = bh * (1 - sq * 0.16)
    const th = bh * (1 - sq * 0.5)
    const kh = bh * Math.max(0.24, 1 - sq * 1.15)
    const tw = T.w.x * (1 - sq * 0.45)
    this.box('lead', L.x.x - L.w.x / 2, by + (bh - lh) / 2, L.w.x, lh, 11)
    this.box('tail', T.x.x - tw / 2, by + (bh - th) / 2, tw, th, 11)
    this.box('link', Math.min(L.x.x, T.x.x), by + (bh - kh) / 2, d, kh, 8)
  }
}
