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

/** `angle` is where they fly, in radians, and `spread` how wide the fan is. */
export function sparks(x: number, y: number, n: number, { angle = -Math.PI / 2, spread = Math.PI, speed = 420 } = {}) {
  if (!canvas || !labOn() || live.length > 500) return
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
  const dpr = Math.min(devicePixelRatio, 1.25)
  if (c.width !== Math.round(innerWidth * dpr) || c.height !== Math.round(innerHeight * dpr)) {
    c.width = Math.round(innerWidth * dpr)
    c.height = Math.round(innerHeight * dpr)
  }
  const dt = Math.min(0.033, (now - before) / 1000) * (document.documentElement.dataset.labSlow ? 0.25 : 1)
  before = now
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, innerWidth, innerHeight)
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
    g.clearRect(0, 0, innerWidth, innerHeight)
    c.hidePopover()
  }
}
