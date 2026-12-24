// How the dock moves. The dock's page is made here, because everything after it needs it.
const host = document.createElement('div')
// Open, so other extensions can see that someone is typing here. When it was closed, FRCShaper took a
// capital O in a request for its own Shift+O. Only real clicks and keys count, not ones a script makes.
const root = host.attachShadow({ mode: 'open' })
for (const k of ['click', 'keydown']) root.addEventListener(k, (e) => { if (!e.isTrusted && !CONFIG.TEST) e.stopImmediatePropagation() }, true)
root.innerHTML = `<style>${CSS}</style>${HTML}`
const $ = (id) => root.getElementById(id)
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const PANELS = ['card', 'jobs', 'vers', 'prompt']

/* ---------- Liquid dock ----------
   The bar and the open panel are two rounded boxes. Their distance fields are blended
   (a "metaball"), so they melt together when close. The outline of the blend is traced
   each frame and every layer is cut to it. Springs move the boxes. */
const goo = $('goo'), glass = $('glass'), STEP = 5
const spring = (v, k = 320, c = 27) => ({ v, to: v, s: 0, k, c })
const box = { on: false, x: spring(0), y: spring(0), w: spring(0, 300, 25), h: spring(0, 300, 25), r: spring(16) }
const melt = spring(4, 90, 17), left = spring(0, 420, 32), right = spring(0, 420, 32)
let GW = 0, GH = 0, field = new Float32Array(0), cols = 0, rows = 0, raf = 0, last = 0, face0 = null, blobOn = false
const move = (s, dt) => { if (calm.matches) { s.v = s.to; s.s = 0; return false } s.s += (-s.k * (s.v - s.to) - s.c * s.s) * dt; s.v += s.s * dt; if (Math.abs(s.s) < 2 && Math.abs(s.v - s.to) < .15) { s.v = s.to; s.s = 0; return false } return true }
const sd = (x, y, b) => { const qx = Math.abs(x - b.x) - b.w / 2 + b.r, qy = Math.abs(y - b.y) - b.h / 2 + b.r; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - b.r }
function measure(boxes, k) {
  for (let j = 0, n = 0; j < rows; j++) for (let i = 0; i < cols; i++, n++) {
    let d = sd(i * STEP, j * STEP, boxes[0])
    if (boxes[1]) { const e = sd(i * STEP, j * STEP, boxes[1]), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k / 4 }
    field[n] = d }
}
function outline(iso) { // marching squares, joined into loops, corners rounded off
  const next = new Map(), at = new Map(), C = cols
  const cross = (i, j, side) => { const [a, b, x, y, dx, dy, id] = side === 0 ? [j * C + i, j * C + i + 1, i, j, 1, 0, (j * C + i) * 2] : side === 1 ? [j * C + i + 1, (j + 1) * C + i + 1, i + 1, j, 0, 1, (j * C + i + 1) * 2 + 1] : side === 2 ? [(j + 1) * C + i, (j + 1) * C + i + 1, i, j + 1, 1, 0, ((j + 1) * C + i) * 2] : [j * C + i, (j + 1) * C + i, i, j, 0, 1, (j * C + i) * 2 + 1]
    if (!at.has(id)) { const p = (iso - field[a]) / (field[b] - field[a]); at.set(id, [(x + dx * p) * STEP, (y + dy * p) * STEP]) } return id }
  const T4 = [, [[3, 2]], [[2, 1]], [[3, 1]], [[1, 0]], [[3, 0], [1, 2]], [[2, 0]], [[3, 0]], [[0, 3]], [[0, 2]], [[0, 1], [2, 3]], [[0, 1]], [[1, 3]], [[1, 2]], [[2, 3]]]
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < C - 1; i++) { const n = j * C + i, q = (field[n] < iso) * 8 + (field[n + 1] < iso) * 4 + (field[n + C + 1] < iso) * 2 + (field[n + C] < iso) * 1
    if (q && q < 15) for (const [a, b] of T4[q]) next.set(cross(i, j, a), cross(i, j, b)) }
  let d = ''
  while (next.size) { const first = next.keys().next().value; let id = first; const p = []; while (next.has(id)) { p.push(at.get(id)); const n = next.get(id); next.delete(id); id = n }
    if (p.length < 4) continue
    const m = (a, b) => ((a[0] + b[0]) / 2).toFixed(1) + ' ' + ((a[1] + b[1]) / 2).toFixed(1)
    d += 'M' + m(p[p.length - 1], p[0]); p.forEach((a, i) => { d += 'Q' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + ' ' + m(a, p[(i + 1) % p.length]) }); d += 'Z' }
  return d
}
// At rest the boxes don't touch, so draw them exactly.
const exact = (b) => { const l = b.x - b.w / 2, t = b.y - b.h / 2, r = b.r, c = (x, y) => `a${r} ${r} 0 0 1 ${x} ${y}`; return `M${l + r} ${t}h${b.w - 2 * r}${c(r, r)}v${b.h - 2 * r}${c(-r, r)}h${2 * r - b.w}${c(-r, -r)}v${2 * r - b.h}${c(r, -r)}Z` }
function trace(still) {
  const g = goo.getBoundingClientRect(), b = $('bar').getBoundingClientRect(), bar = { x: b.left - g.left + b.width / 2, y: b.top - g.top + b.height / 2, w: b.width, h: b.height, r: 14 }
  const w = Math.max(20, box.w.v), h = Math.max(20, box.h.v), boxes = box.on ? [bar, { x: box.x.v, y: box.y.v, w, h, r: Math.min(box.r.v, w / 2, h / 2) }] : [bar]
  if (!still) measure(boxes, Math.max(2, melt.v))
  const out = still ? boxes.map(exact).join('') : outline(0)
  for (const i of ['p-hole', 'p-shade', 'p-rim']) $(i).setAttribute('d', out)
  $('lens').style.clipPath = glass.style.clipPath = `path("${out}")`
}
function frame(now) {
  const dt = Math.min(.032, (now - last) / 1000 || .016); last = now
  let busyNow = false; for (let i = 0; i < 4; i++) { busyNow = false; for (const s of [box.x, box.y, box.w, box.h, box.r, melt, left, right]) busyNow = move(s, dt / 4) || busyNow }
  const lit = $('bar').querySelector('[data-lit]')
  if (lit) { left.to = lit.offsetLeft; right.to = lit.offsetLeft + lit.offsetWidth }
  const l = Math.min(left.v, right.v - 30); $('blob').style.transform = `translateX(${l}px)`; $('blob').style.width = Math.max(30, right.v - l) + 'px'
  const still = !busyNow
  if (still && box.on && !face0) box.on = false
  trace(still)
  raf = still ? 0 : requestAnimationFrame(frame)
}
const wake = () => { if (!cols) return; if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame) } }
/** Shows one panel (or none), marks its button, and moves the box there. */
function face(want, btns, open, selecting) {
  for (const id of PANELS) { const e = $(id); e.toggleAttribute('data-on', id === want); e.inert = id !== want }
  for (const k in btns) { const e = $(btns[k]); e.toggleAttribute('data-on', open === k); e.toggleAttribute('data-lit', open === k); e.setAttribute('aria-expanded', open === k) }
  $('b-select').toggleAttribute('data-on', selecting); $('b-select').setAttribute('aria-pressed', selecting)
  const lit = $('bar').querySelector('[data-lit]'); if (lit && !blobOn) { left.v = lit.offsetLeft + 6; right.v = lit.offsetLeft + lit.offsetWidth - 6 }
  blobOn = !!lit; $('blob').style.opacity = lit ? 1 : 0
  const by = GH - 18 - 23
  if (want) { const e = $(want), w = Math.min(+e.dataset.w, GW - 24); e.style.width = w + 'px'; const h = e.offsetHeight
    if (!box.on) { box.x.v = GW / 2; box.y.v = by; box.w.v = 90; box.h.v = 40; box.r.v = 14; box.on = true }
    if (want !== face0) melt.v = face0 ? 34 : 80
    box.x.to = GW / 2; box.w.to = w; box.h.to = h; box.y.to = GH - 76 - h / 2; box.r.to = 16; melt.to = 4
  } else if (box.on) { if (face0) melt.v = 60; box.y.to = by; box.w.to = 100; box.h.to = 34; box.r.to = 14; melt.to = 4 }
  face0 = want; wake()
}
/** Fits the drawing area to the window. */
function fit() {
  const w = Math.min(innerWidth, 700), h = Math.min(innerHeight - 40, 640)
  if (w === GW && h === GH) return
  GW = w; GH = h; goo.style.width = w + 'px'; goo.style.height = h + 'px'; cols = Math.ceil(w / STEP) + 1; rows = Math.ceil(h / STEP) + 1; field = new Float32Array(cols * rows)
}
