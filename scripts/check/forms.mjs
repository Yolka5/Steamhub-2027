// Every pop-up form on a phone: with the keyboard open each field and the main button can be
// reached, a double tap on slow internet saves once, and closing by accident keeps what was typed.
import { open } from './site.mjs'
import { pick } from './pages.mjs'

const FULL = { width: 360, height: 740 }
const TYPING = { width: 360, height: 420 }

const FORMS = [
  ['new prototype', '/prototypes', 'New prototype'],
  ['reserve', '/stock', 'Reserve'],
  ['cut a piece', '/stock/TB-005', 'Cut'],
  ['add plate', '/stock/plates', 'Add plate'],
  ['add end mill', '/stock/end-mills', 'Add end mill'],
  ['wishlist item', '/manufacturing/wishlist', 'Add item'],
  ['new robot', '/manufacturing/robots', 'New robot'],
  ['new subsystem', (i) => `/manufacturing/r/${i.robot}`, 'New subsystem'],
  ['done with a note', (i) => `/manufacturing/p/${i.part}`, 'Done, with a note'],
  ['give to someone', (i) => `/manufacturing/p/${i.part}`, 'Give to someone'],
  ['library item', '/prototypes/library', 'New'],
  ['add battery', '/pit/batteries', 'Add battery'],
  ['debrief', '/pit/debriefs', 'Edit'],
  ['edit fix', '/pit/log', '\\d\\d:\\d\\d ?Swapped the intake belt'],
  ['call to pit', '/pit', 'Call to pit'],
]

const FIELD = ':is(input:not([type=checkbox],[type=radio],[type=file],[type=range],[type=hidden],[type=color]),textarea)'
/** Can a thumb get to it: in sight and nothing over it. */
const reach = (e) => {
  e.scrollIntoView({ block: 'nearest' })
  const b = e.getBoundingClientRect()
  if (b.bottom > innerHeight + 2 || b.top < -2) return `out of sight (${Math.round(b.top)} to ${Math.round(b.bottom)} of ${innerHeight})`
  const at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
  return at && (at === e || e.contains(at) || at.contains(e)) ? null : `under ${at?.className || at?.tagName}`
}

async function form(path, opener) {
  const net = {}
  const t = await open(typeof path === 'function' ? (i) => path(pick(i)) : path, { viewport: FULL, net })
  const p = t.page
  p.setDefaultTimeout(2500)
  const bad = []
  const posts = []
  p.on('request', (r) => r.method() === 'POST' && r.url().includes('/rest/v1/') && !r.url().includes('/rpc/') && posts.push(new URL(r.url()).pathname.split('/').pop()))
  const top = p.locator('dialog[open]').last()
  const show = async () => {
    await p.getByRole('button', { name: opener }).first().click()
    await p.waitForTimeout(700)
  }
  try {
    await p.waitForTimeout(700)
    await p.getByRole('button', { name: 'Dismiss' }).click({ timeout: 300 }).catch(() => {})
    await show()
    if (!(await top.count())) return ['no pop-up opened']
    const fields = top.locator(FIELD)
    const n = await fields.count()
    let typed = null
    for (let i = 0; i < n; i++) {
      const f = fields.nth(i)
      if (!(await f.isVisible().catch(() => false)) || !(await f.isEnabled())) continue
      await p.setViewportSize(TYPING)
      await f.focus()
      await p.waitForTimeout(100)
      const why = await f.evaluate(reach)
      const name = await f.evaluate((e) => (e.labels?.[0]?.innerText || e.getAttribute('aria-label') || e.placeholder || '').trim().slice(0, 40))
      if (why) bad.push(`FIELD "${name}" ${why}`)
      const kind = await f.evaluate((e) => `${e.type} ${e.inputMode}`)
      if (!(await f.inputValue())) {
        const v = /date/.test(kind) ? '2026-11-20' : /number|decimal|numeric/.test(kind) ? '7' : 'Test words'
        await f.fill(v).catch(() => {})
        if (/text|textarea/.test(kind) && !typed) typed = [i, v]
      }
    }
    const main = top.locator('.q-btn--main').last()
    if (await main.count()) {
      const why = await main.evaluate(reach)
      if (why) bad.push(`BUTTON "${(await main.innerText()).trim()}" ${why}`)
    }
    await p.setViewportSize(FULL)
    // Closed by accident: a tap beside the pop-up, then opened again
    if (typed) {
      await p.mouse.click(180, 8)
      await p.waitForTimeout(500)
      const ask = p.getByRole('button', { name: 'Keep writing' })
      if (await ask.count()) {
        await ask.click()
        if ((await top.locator(FIELD).nth(typed[0]).inputValue()) !== typed[1]) bad.push('Keep writing did not keep it')
      } else if (!(await top.count())) {
        await show()
        if ((await top.locator(FIELD).nth(typed[0]).inputValue().catch(() => '')) !== typed[1]) {
          bad.push('LOSES what was typed when you tap beside it')
          for (let i = 0; i < n; i++) if (!(await fields.nth(i).inputValue().catch(() => 'x'))) await fields.nth(i).fill('7').catch(() => fields.nth(i).fill('2026-11-20').catch(() => {}))
        }
      }
    }
    if (await main.count()) {
      net.wait = 700
      posts.length = 0
      await main.evaluate((e) => (e.click(), setTimeout(() => e.click(), 120), setTimeout(() => e.click(), 350)))
      await p.waitForTimeout(3200)
      const twice = [...new Set(posts)].filter((x) => !/notif|log|activity|event/.test(x) && posts.filter((y) => y === x).length > 1)
      if (twice.length) bad.push(`SAVED ${posts.filter((y) => y === twice[0]).length} TIMES in ${twice.join(', ')}`)
      if (process.env.TELL) console.log(opener, posts.join(' ') || 'nothing sent')
    }
    bad.push(...t.errs.filter((e) => e.startsWith('CRASH')))
  } finally {
    await t.ctx.close()
  }
  return bad
}

export const formsAll = () => FORMS.map(([name, path, opener]) => [`forms ${name}`, () => form(path, new RegExp(`^\\+? ?${opener}`))])
