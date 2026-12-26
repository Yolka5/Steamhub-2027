import { DRAWER, justNow, labOn, nav, OUT, press, seen, SPRING, SPRING_MS } from './state'
import { mountSparks, sparks } from './sparks'

const fine = matchMedia('(hover: hover) and (pointer: fine)')
const TILT = '.card, .pt-card, .quick__item, .plate-card'
const ENTER = '.card, .pt-card, .quick__item, .rows > li, .plate-card, .countdown, .season-card, .home__cal, .activity'
const FINISHED = /\b(done|finished|arrived|is cut)\b/i

/* ----- Things arrive: each batch rises one after another, only the first dozen wait ----- */
const io = new IntersectionObserver((es) => es.filter((e) => e.isIntersecting).forEach((e, i) => { io.unobserve(e.target); enter(e.target, i) }), { rootMargin: '0px 0px -2% 0px' })

function enter(el: Element, i: number) {
  if (nav.back && justNow()) return
  const card = el.matches('.card, .pt-card, .plate-card, .quick__item')
  el.animate(
    [
      { opacity: 0, transform: card ? 'perspective(900px) translateY(26px) rotateX(-9deg) scale(.96)' : 'translateY(14px)' },
      { opacity: 1, transform: card ? 'perspective(900px) translateY(0) rotateX(0) scale(1)' : 'translateY(0)' },
    ],
    { duration: card ? 520 : 380, delay: Math.min(i, 8) * 30, easing: OUT, fill: 'backwards' },
  )
}

/** A drawing gets its lines first, like a pen, then its faces. */
function drawOn(svg: Element, delay: number) {
  const lines = svg.querySelector('.stock-render__lines')
  lines?.animate([{ strokeDasharray: '900 900', strokeDashoffset: 900 }, { strokeDasharray: '900 900', strokeDashoffset: 0 }], { duration: 900, delay, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'backwards' })
  svg.querySelectorAll('path:not(.stock-render__lines)').forEach((p) => p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: delay + 420, easing: 'ease', fill: 'backwards' }))
}

/* ----- A page title is cut out by a laser, then cools to orange ----- */
let cutFor = ''
const TITLE = '.page__title, .hbx-home__head h1, .hbx-title'
function cutTitle(h: HTMLElement) {
  if (cutFor === location.pathname) return
  cutFor = location.pathname
  if (nav.back && justNow()) return
  // A Handbook title flies in from its card: the laser waits until it has landed.
  if (h.matches('.hbx-title') && nav.named && nav.moving) nav.done.then(() => h.isConnected && laser(h, true))
  else laser(h, false)
}
/** `solid`: the title is already standing there, so the laser goes over it and leaves it hot, instead of cutting it out. */
function laser(h: HTMLElement, solid: boolean) {
  const size = parseFloat(getComputedStyle(h).fontSize)
  const range = document.createRange()
  range.selectNodeContents(h)
  const r = range.getBoundingClientRect()
  const own = h.getBoundingClientRect()
  if (!r.width || r.bottom < 0 || r.top > innerHeight) return
  const ms = Math.min(620, 300 + r.width * 0.7)
  const pad = size * 0.4
  const cool = getComputedStyle(h).color
  if (solid) heat(h, r, own, ms, pad)
  else {
    h.animate([{ clipPath: `inset(-${pad}px ${own.right - r.left}px -${pad}px -${pad}px)` }, { clipPath: `inset(-${pad}px ${own.right - r.right - pad}px -${pad}px -${pad}px)` }], { duration: ms, easing: 'cubic-bezier(0.45, 0, 0.4, 1)', fill: 'backwards' })
    h.animate([{ color: '#ffb36b' }, { color: cool }], { duration: ms + 300, easing: 'steps(12)' })
  }
  // The beam follows the edge of the cut, and throws sparks where it touches.
  const beam = document.createElement('span')
  beam.className = 'lab-beam'
  const box = h.offsetParent ?? document.body
  const at = box.getBoundingClientRect()
  Object.assign(beam.style, { left: `${r.left - at.left}px`, top: `${r.top - at.top - size * 0.15}px`, height: `${r.height + size * 0.3}px` })
  box.append(beam)
  const run = beam.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${r.width}px)` }], { duration: ms, easing: 'cubic-bezier(0.45, 0, 0.4, 1)', fill: 'both' })
  const spit = () => {
    if (run.playState !== 'running') return
    const p = run.effect?.getComputedTiming().progress ?? 0
    // The words above or below can still arrive and move the title while it's being cut.
    const moved = h.getBoundingClientRect().top - own.top
    sparks(r.left + r.width * p, r.bottom + moved - size * 0.05, 2, { angle: Math.PI * 0.75, spread: 1.6, speed: 260, right: r.right })
    requestAnimationFrame(spit)
  }
  requestAnimationFrame(spit)
  nav.cut = run.finished.catch(() => {}).then(() => (nav.cutAt = performance.now()))
  run.finished.then(() => beam.animate({ opacity: 0 }, { duration: 160 }).finished).catch(() => {}).finally(() => beam.remove())
}

/** The hot letters behind the beam: a second copy of the title, seen only where the laser has just been. */
function heat(h: HTMLElement, r: DOMRect, own: DOMRect, ms: number, pad: number) {
  const hot = h.cloneNode(true) as HTMLElement
  hot.removeAttribute('data-roll')
  hot.setAttribute('aria-hidden', 'true')
  Object.assign(hot.style, { position: 'absolute', left: `${h.offsetLeft}px`, top: `${h.offsetTop}px`, width: `${own.width}px`, margin: '0', color: '#ffb36b', viewTransitionName: 'none', pointerEvents: 'none' })
  h.after(hot)
  const shown = (from: number, to: number) => `inset(-${pad}px ${own.right - to}px -${pad}px ${from - own.left}px)`
  hot.animate([{ clipPath: shown(r.left - pad, r.left) }, { clipPath: shown(r.left - pad, r.right + pad) }], { duration: ms, easing: 'cubic-bezier(0.45, 0, 0.4, 1)', fill: 'both' })
  hot.animate([{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], { duration: ms + 450, easing: 'linear', fill: 'both' }).finished.catch(() => {}).finally(() => hot.remove())
}

/* ----- A sheet grows out of the button that opened it ----- */
function openSheet(d: HTMLElement) {
  if (performance.now() - press.at > 900 || innerWidth < 600 || 'fly' in document.documentElement.dataset) return
  const r = d.getBoundingClientRect()
  const dx = press.x - (r.left + r.width / 2), dy = press.y - (r.top + r.height / 2)
  d.animate([{ transform: `perspective(1400px) translate(${dx * 0.55}px, ${dy * 0.55}px) rotateX(${Math.max(-14, Math.min(14, -dy * 0.03))}deg) scale(.55)` }, { transform: 'perspective(1400px) translate(0,0) rotateX(0) scale(1)' }], { duration: SPRING_MS, easing: SPRING })
  d.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' })
  ;[...d.querySelectorAll('.sheet__head, .form > *, .sheet > :not(.sheet__head):not(.form)')].slice(0, 12).forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: 70 + i * 26, easing: OUT, fill: 'backwards' }))
}

function scan(...roots: (Element | Document)[]) {
  if (!labOn()) return
  const all = (sel: string) => roots.flatMap((root) => [...(root instanceof Element && root.matches(sel) ? [root] : []), ...root.querySelectorAll(sel)])
  // Measure everything first, then move it: mixing the two makes the browser lay the page out again each time.
  const now: Element[] = []
  for (const el of all(ENTER)) {
    if (seen.has(el) || el.closest('dialog') || el.parentElement?.closest('.rows > li, .card')) continue
    seen.add(el)
    const r = el.getBoundingClientRect()
    if (r.top < innerHeight && r.bottom > 0) now.push(el)
    else io.observe(el)
  }
  now.forEach(enter)
  for (const h of all(TITLE)) cutTitle(h as HTMLElement)
  for (const s of all('.piece__visual .stock-render')) if (!seen.has(s)) { seen.add(s); if (!(nav.flew && justNow())) drawOn(s, 200) }
  for (const b of all('.mfg-bar > span')) if (!seen.has(b)) { seen.add(b); b.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 900, delay: 150, easing: DRAWER, fill: 'backwards' }) }
}

/* ----- Cards lean towards the pointer, with a light on them. A spring, so they follow and settle. ----- */
interface Lean { el: HTMLElement; r: DOMRect; top: number; x: number; y: number; vx: number; vy: number; tx: number; ty: number }
const leans = new Map<HTMLElement, Lean>()
let raf = 0
let last = 0
function lean(now: number) {
  const dt = Math.min(0.032, (now - last) / 1000)
  last = now
  for (const [el, s] of leans) {
    s.vx += ((s.tx - s.x) * 210 - s.vx * 19) * dt
    s.vy += ((s.ty - s.y) * 210 - s.vy * 19) * dt
    s.x += s.vx * dt
    s.y += s.vy * dt
    if (!s.tx && !s.ty && Math.abs(s.x) + Math.abs(s.y) < 0.004 && Math.abs(s.vx) + Math.abs(s.vy) < 0.02) {
      leans.delete(el)
      el.style.removeProperty('transform')
      continue
    }
    el.style.transform = `perspective(900px) rotateX(${(-s.y * 7).toFixed(2)}deg) rotateY(${(s.x * 8).toFixed(2)}deg) translateY(-3px)`
  }
  raf = leans.size ? requestAnimationFrame(lean) : 0
}
function onMove(e: PointerEvent) {
  if (!labOn() || !fine.matches) return
  const at = e.target as Element | null
  const el = at?.closest?.<HTMLElement>(TILT) ?? null
  for (const s of leans.values()) if (s.el !== el) s.tx = s.ty = 0
  if (el) {
    let s = leans.get(el)
    // Measured once, before it leans: reading it on every move forces a layout.
    if (!s) leans.set(el, (s = { el, r: el.getBoundingClientRect(), top: scrollY, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 }))
    s.tx = Math.max(-1, Math.min(1, ((e.clientX - s.r.left) / s.r.width) * 2 - 1))
    s.ty = Math.max(-1, Math.min(1, ((e.clientY - s.r.top + scrollY - s.top) / s.r.height) * 2 - 1))
  }
  if (leans.size && !raf) {
    last = performance.now()
    raf = requestAnimationFrame(lean)
  }
}

/* ----- Finishing something is the moment worth a show: sparks, and a sweep of light over its row ----- */
function burst(el: Element, n: number, speed: number) {
  const r = el.getBoundingClientRect()
  sparks(r.left + r.width / 2, r.top + r.height / 2, n, { spread: Math.PI * 1.7, speed })
  const row = el.closest<HTMLElement>('.mfg-row, .row, li')
  if (!row || r.width > row.offsetWidth * 0.7) return
  row.classList.remove('lab-swept')
  void row.offsetWidth
  row.classList.add('lab-swept')
  setTimeout(() => row.classList.remove('lab-swept'), 900)
}
function finished(said: string) {
  if (!FINISHED.test(said) || /\bnot\b/i.test(said) || performance.now() - press.at > 6000) return
  // From where the press was: the finished row has often left the list by now.
  sparks(press.x, press.y, 60, { spread: Math.PI * 1.7, speed: 480 })
}

export function initLab() {
  document.documentElement.dataset.lab = localStorage.getItem('lab') === 'off' ? 'off' : 'on'
  mountSparks()
  document.addEventListener('pointerdown', (e) => Object.assign(press, { x: e.clientX, y: e.clientY, at: performance.now(), target: e.target as Element }), { capture: true, passive: true })
  document.addEventListener('pointermove', onMove, { passive: true })
  document.documentElement.addEventListener('pointerleave', () => { for (const s of leans.values()) s.tx = s.ty = 0 })

  // A tick answers at once; anything else is celebrated when Steamhub says it's done (see `finished`).
  document.addEventListener('click', (e) => {
    const el = e.target as HTMLInputElement
    if (labOn() && el.matches?.('.main input[type=checkbox]') && el.checked && el.closest('li') && !el.closest('.mfg-row, .mfg-pick')) burst(el, 16, 260)
  })

  new MutationObserver((ms) => {
    if (!labOn()) return
    const added: Element[] = []
    for (const m of ms) {
      if (m.type === 'attributes') {
        const d = m.target as HTMLDialogElement
        if (d.matches('.toast') && d.dataset.open === 'true') finished(d.firstElementChild?.textContent ?? '')
        if (d.matches('dialog.sheet') && d.open) openSheet(d)
      } else m.addedNodes.forEach((n) => n instanceof Element && n.isConnected && added.push(n))
    }
    if (added.length) scan(...added)
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'data-open'] })
  scan(document)
}
