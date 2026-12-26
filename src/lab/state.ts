// The animation test version. Everything it does lives in src/lab and is off without data-lab on <html>.
import { reducedMotion } from '../lib/motion'

export const labOn = () => document.documentElement.dataset.lab === 'on' && !reducedMotion()

/** Where and when the last real press was: sheets open from it, and keyboard use gets no movement. */
export const press = { x: 0, y: 0, at: -1e9, target: null as Element | null }

/** What has arrived on the page already, so it doesn't arrive twice. */
export const seen = new WeakSet<Element>()

/** Coming back, the list is where you left it: it doesn't arrive again. `flew`: a picture is on its way in, `named`: a name is, `moving`: until `done`, when they have landed. `cut`: when the laser is through the title. */
export const nav = { back: false, flew: false, named: false, moving: false, done: Promise.resolve() as Promise<unknown>, cut: Promise.resolve() as Promise<unknown>, cutAt: -1e9, at: -1e9 }
export const justNow = () => performance.now() - nav.at < 700

export const OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
export const DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)'
/** A real spring (mass 1, stiffness 260, damping 22), sampled: a small overshoot, then still. */
export const SPRING = (() => {
  // Safari before 17.2 stops with an error on linear()
  if (!CSS.supports('transition-timing-function', 'linear(0, 1)')) return 'cubic-bezier(0.34, 1.3, 0.64, 1)'
  const w = Math.sqrt(260), z = 22 / (2 * w), d = w * Math.sqrt(1 - z * z), end = 0.62
  const pts = Array.from({ length: 41 }, (_, i) => {
    const t = (i / 40) * end
    return (1 - Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w) / d) * Math.sin(d * t))).toFixed(4)
  })
  pts[40] = '1'
  return `linear(${pts.join(',')})`
})()
export const SPRING_MS = 620
