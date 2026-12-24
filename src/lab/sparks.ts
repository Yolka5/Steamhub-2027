import { labOn } from './state'

// Hot chips off a cutting edge: one canvas over the page, drawing only while something is flying.
interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; w: number }
const live: Spark[] = []
let canvas: HTMLCanvasElement | null = null
let raf = 0
let before = 0

export function mountSparks() {
  // Safari before 17 and Chrome before 114 have no popovers: no sparks there, instead of an error at every one.
  if (!('showPopover' in HTMLElement.prototype)) return
  canvas = document.createElement('canvas')
  canvas.className = 'lab-sparks'
  canvas.setAttribute('aria-hidden', 'true')
  canvas.popover = 'manual'
  document.body.append(canvas)
}

/**
 * The canvas covers only where these sparks can fly, not the whole screen: clearing and showing a
 * full screen every frame was the slowest part of opening a page on a weak phone.
 */
let area = { l: 0, t: 0, r: 0, b: 0 }
function cover(l: number, t: number, r: number, b: number) {
  const c = canvas!
  const fits = live.length > 0 && l >= area.l && t >= area.t && r <= area.r && b <= area.b
  if (fits) return
  if (live.length) area = { l: Math.min(l, area.l), t: Math.min(t, area.t), r: Math.max(r, area.r), b: Math.max(b, area.b) }
  else area = { l, t, r, b }
  const w = area.r - area.l
  const h = area.b - area.t
  Object.assign(c.style, { left: `${area.l}px`, top: `${area.t}px`, width: `${w}px`, height: `${h}px` })
  dpr = Math.min(devicePixelRatio, 1.25)
  c.width = Math.round(w * dpr)
  c.height = Math.round(h * dpr)
}
let dpr = 1

/** `angle` is where they fly, in radians, and `spread` how wide the fan is. */
export function sparks(x: number, y: number, n: number, { angle = -Math.PI / 2, spread = Math.PI, speed = 420, right = x } = {}) {
  if (!canvas || !labOn() || live.length > 500) return
  // As far as the fastest one gets before it burns out, plus the fall. `right`: how far the source itself will move.
  const reach = speed * 0.7
  cover(Math.max(0, Math.floor(x - reach)), Math.max(0, Math.floor(y - reach)), Math.min(innerWidth, Math.ceil(right + reach)), Math.min(innerHeight, Math.ceil(y + reach + 180)))
  for (let i = 0; i < n; i++) {
    const a = angle + (Math.random() - 0.5) * spread
    const v = speed * (0.25 + Math.random() * 0.9)
    const max = 0.25 + Math.random() * 0.5
    live.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, w: 1 + Math.random() * 1.4 })
  }
  // Over an open sheet too: the newest popover is on top.
  if (n > 10 || !canvas.matches(':popover-open')) {
    if (canvas.matches(':popover-open')) canvas.hidePopover()
    canvas.showPopover()
  }
  if (!raf) {
    before = performance.now()
    raf = requestAnimationFrame(tick)
  }
}

function tick(now: number) {
  const c = canvas!
  const g = c.getContext('2d')!
  const dt = Math.min(0.033, (now - before) / 1000) * (document.documentElement.dataset.labSlow ? 0.25 : 1)
  before = now
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.clearRect(0, 0, c.width, c.height)
  g.setTransform(dpr, 0, 0, dpr, -area.l * dpr, -area.t * dpr)
  g.lineCap = 'round'
  for (let i = live.length - 1; i >= 0; i--) {
    const s = live[i]
    s.life -= dt
    if (s.life <= 0) {
      live.splice(i, 1)
      continue
    }
    s.vy += 900 * dt
    s.vx *= 1 - 1.6 * dt
    s.x += s.vx * dt
    s.y += s.vy * dt
    // White hot, then orange, then a dull red as it cools.
    const heat = s.life / s.max
    g.strokeStyle = `hsl(${12 + 30 * heat} 100% ${42 + 38 * heat * heat}% / ${Math.min(1, heat * 2)})`
    g.lineWidth = s.w * (0.5 + heat / 2)
    g.beginPath()
    g.moveTo(s.x, s.y)
    g.lineTo(s.x - s.vx * 0.022, s.y - s.vy * 0.022)
    g.stroke()
  }
  raf = live.length ? requestAnimationFrame(tick) : 0
  if (!raf) {
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, c.width, c.height)
    c.hidePopover()
  }
}
