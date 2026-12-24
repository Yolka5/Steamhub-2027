// Presses every button on every page, one after the other, and inside each pop-up that opens.
// Reports crashes, console errors, garbage text, and presses that leave a blank page.
import { open } from './site.mjs'
import { PAGES, pick } from './pages.mjs'

const MAX = 40

/** Buttons on top right now, once per kind (the same button on twenty rows counts as one). */
export const kinds = () => {
  const top = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document
  const seen = new Set()
  const out = []
  let n = 0
  for (const b of top.querySelectorAll('button, [role=button], summary, [role=tab], input[type=checkbox]')) {
    const r = b.getBoundingClientRect()
    if (!r.width || !r.height || b.disabled || b.closest('.lab-panel, .sidebar, .topbar, .tabbar')) continue
    const label = (b.innerText || b.getAttribute('aria-label') || b.title || b.type || '').trim().replace(/\s+/g, ' ')
    const key = `${String(b.className).split(' ')[0]}|${label.replace(/\d+/g, '#').slice(0, 24)}`
    const inList = b.closest('li, tr, .card')
    const id = inList ? `${String(b.className).split(' ')[0]}|${label.length < 14 ? label : 'row'}` : key
    if (seen.has(id)) continue
    seen.add(id)
    b.dataset.press = `p${n++}`
    out.push({ at: b.dataset.press, id, label: label.slice(0, 40) })
  }
  return out
}
export const state = () => ({
  text: document.body.innerText.match(/\bundefined\b|\bNaN\b|\[object |Invalid Date|Infinity/)?.[0] ?? null,
  blank: document.body.innerText.trim().length < 20,
  dialog: !!document.querySelector('dialog[open]'),
  url: location.pathname + location.search,
})

export async function press(name, path, o = {}) {
  const bad = []
  let done = 0
  const t = await open(typeof path === 'function' ? (i) => path(pick(i)) : path, o)
  const { page } = t
  page.setDefaultTimeout(1500)
  page.setDefaultNavigationTimeout(20_000)
  page.on('dialog', (d) => d.dismiss().catch(() => {}))
  const home = page.url()
  const pressed = new Set()
  const note = async (label) => {
    const s = await page.evaluate(state).catch(() => null)
    for (const e of t.errs.splice(0)) if (!/Failed to load resource|play\(\)|navigator.vibrate/.test(e)) bad.push(`after "${label}": ${e.slice(0, 220)}`)
    if (s?.text) bad.push(`after "${label}": text ${s.text}`)
    if (s?.blank) bad.push(`after "${label}": blank page`)
    return s
  }
  await note('opening')
  const round = async (trail, depth) => {
    for (;;) {
      if (done >= MAX) return
      const next = (await page.evaluate(kinds).catch(() => [])).find((b) => !pressed.has(`${depth}|${trail}|${b.id}`))
      if (!next) return
      pressed.add(`${depth}|${trail}|${next.id}`)
      done++
      const label = trail ? `${trail} > ${next.label}` : next.label
      const before = await page.evaluate(state).catch(() => ({}))
      const ok = await page.locator(`[data-press="${next.at}"]`).first().click({ force: depth > 0 }).then(() => true, () => false)
      if (!ok) continue
      await page.waitForTimeout(180)
      const now = await note(label)
      if (now?.dialog && !before.dialog && depth < 2) {
        await round(next.label, depth + 1)
        for (let k = 0; k < 3 && (await page.evaluate(state).catch(() => ({}))).dialog; k++) await page.keyboard.press('Escape').then(() => page.waitForTimeout(250))
        if ((await page.evaluate(state).catch(() => ({}))).dialog) await page.goto(home, { waitUntil: 'networkidle' })
      } else if (depth === 0 && new URL(page.url()).pathname !== new URL(home).pathname) {
        await page.goto(home, { waitUntil: 'networkidle' })
        await note(`back from ${label}`)
      } else if (depth > 0 && !now?.dialog) return
    }
  }
  try {
    await round('', 0)
  } finally {
    await t.ctx.close()
  }
  return [...new Set(bad)]
}

export const pressAll = () => PAGES.map(([name, path]) => [`press ${name}`, () => press(name, path)])
