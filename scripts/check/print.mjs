// What comes out of the printer: the menus must not be on the paper, nothing may be cut on the right.
import { open } from './site.mjs'
import { PAGES, pick } from './pages.mjs'

const PRINTED = ['stock-cut', 'label', 'drawings', 'part', 'cal-summary', 'proto-summary', 'guide', 'mfg', 'wishlist', 'screws', 'calc', 'tap', 'cal', 'pit-robot', 'proto', 'hb-design']

async function print(name, path) {
  // From a dark computer: paper stays white
  const t = await open(typeof path === 'function' ? (i) => path(pick(i)) : path, { desk: true, dark: true, viewport: { width: 1280, height: 800 } })
  const p = t.page
  try {
    await p.waitForTimeout(700)
    await p.evaluate(() => dispatchEvent(new Event('beforeprint')))
    await p.emulateMedia({ media: 'print' })
    // A4 with normal margins
    await p.setViewportSize({ width: 718, height: 1040 })
    await p.waitForTimeout(300)
    const bad = await p.evaluate(() => {
      const out = []
      for (const s of ['.tabbar', '.topbar', '.rail', '.toast', '.map-tab'])
        for (const e of document.querySelectorAll(s)) if (e.getBoundingClientRect().height && getComputedStyle(e).visibility !== 'hidden') out.push(`ON PAPER ${s}`)
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`WIDE ${document.documentElement.scrollWidth}`)
      const c = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g).map(Number)
      if (c[0] < 200 && (c[3] ?? 1) > 0) out.push(`DARK PAPER ${c}`)
      return [...new Set(out)]
    })
    if (process.env.PICS) await p.pdf({ path: `${process.env.PICS}/print-${name}.pdf`, format: 'A4' })
    return bad
  } finally {
    await t.ctx.close()
  }
}

export const printAll = () => PAGES.filter(([n]) => PRINTED.includes(n)).map(([n, path]) => [`print ${n}`, () => print(n, path)])
