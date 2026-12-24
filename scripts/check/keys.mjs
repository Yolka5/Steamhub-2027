// The keyboard on a phone covers the bottom 40% of the screen. Taps every field on every page with
// it open: the field has to stay in sight, not under a bar that is stuck to the top or bottom.
import { open } from './site.mjs'
import { PAGES, pick } from './pages.mjs'

const FULL = { width: 390, height: 780 }
const TYPING = { width: 390, height: 440 }

async function keys(path) {
  const t = await open(typeof path === 'function' ? (i) => path(pick(i)) : path, { viewport: FULL })
  const p = t.page
  p.setDefaultTimeout(2000)
  const bad = []
  try {
    await p.waitForFunction(() => document.querySelector('h1'), null, { timeout: 4000 }).catch(() => {})
    await p.waitForTimeout(400)
    const fields = p.locator('main :is(input:not([type=checkbox],[type=radio],[type=file],[type=range],[type=hidden],[type=color]),textarea)')
    const n = Math.min(await fields.count(), 14)
    for (let i = 0; i < n; i++) {
      const f = fields.nth(i)
      if (!(await f.isVisible().catch(() => false)) || !(await f.isEnabled().catch(() => false))) continue
      await p.setViewportSize(FULL)
      if (!(await f.focus().then(() => true, () => false))) continue
      await p.setViewportSize(TYPING)
      await p.waitForTimeout(120)
      // What a phone does by itself when the keyboard opens
      await f.evaluate((e) => e.scrollIntoView({ block: 'nearest' })).catch(() => {})
      await p.waitForTimeout(120)
      const r = await f
        .evaluate((e) => {
          const b = e.getBoundingClientRect()
          const at = document.elementFromPoint(b.left + b.width / 2, b.top + Math.min(b.height, innerHeight - b.top) / 2)
          const name = e.labels?.[0]?.innerText || e.getAttribute('aria-label') || e.placeholder || ''
          const why = b.bottom < 10 || b.top > innerHeight - 10 ? 'out of sight' : at && (at === e || e.contains(at) || at.contains(e) || at.closest('label')?.contains(e)) ? null : `under ${at?.className || at?.tagName}`
          return { why, name: name.trim().slice(0, 40), font: parseFloat(getComputedStyle(e).fontSize) }
        })
        .catch(() => null)
      if (r?.why) bad.push(`HIDDEN "${r.name}" ${r.why}`)
      // Below 16 px an iPhone zooms the page in when you tap the field
      if (r && r.font < 16) bad.push(`ZOOMS "${r.name}" ${r.font}px`)
    }
    if (process.env.PICS && n) await p.screenshot({ path: `${process.env.PICS}/keys-${new URL(p.url()).pathname.replace(/\W+/g, '_')}.png` })
  } finally {
    await t.ctx.close()
  }
  return [...new Set(bad)]
}

export const keysAll = () => PAGES.map(([name, path]) => [`keys ${name}`, () => keys(path)])
