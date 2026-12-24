// Workshop internet. `slow`: every answer takes 2.5 seconds; until it comes a page may say it's
// loading, but not that there is nothing. `down`: the internet drops after the app opened; pressing
// through to a page has to end in words, not in a blank page or a lie.
import { open } from './site.mjs'
import { PAGES, pick } from './pages.mjs'

// What a page says when it has nothing to show
const NOTHING = /(^|\n)[^\n]*(\bno [a-z ]+ yet|nothing (here|for you|yet|matches|to)|not here|none yet|was deleted|doesn't exist|every(thing| [a-z]+) is (done|handed|reviewed)|isn't connected|not linked|\bno [a-z]+ (found|open))[^\n]*/gi
const said = (p) => p.evaluate(() => document.querySelector('.main')?.innerText ?? '')
const lines = (s) => [...new Set((s.match(NOTHING) ?? []).map((l) => l.trim()))]

async function slow(path) {
  const net = { wait: 2500 }
  const t = await open(typeof path === 'function' ? (i) => path(pick(i)) : path, { net, until: 'load' })
  const bad = []
  try {
    const seen = new Set()
    const until = Date.now() + 5200
    while (Date.now() < until) {
      for (const l of lines(await said(t.page))) seen.add(l)
      await t.page.waitForTimeout(150)
    }
    net.wait = 0
    await t.page.waitForLoadState('networkidle').catch(() => {})
    await t.page.waitForTimeout(600)
    const after = await said(t.page)
    for (const l of seen) if (!after.includes(l)) bad.push(`SAID TOO EARLY "${l.slice(0, 90)}"`)
    if (after.trim().length < 5) bad.push('blank page')
    bad.push(...t.errs.filter((e) => e.startsWith('CRASH')))
  } finally {
    await t.ctx.close()
  }
  return bad
}

async function down(path) {
  const net = {}
  // Home first, with internet, then the page without
  const t = await open('/tools', { net })
  const bad = []
  try {
    net.down = true
    const to = typeof path === 'function' ? path(pick(t.ids)) : path
    await t.page.evaluate((to) => {
      history.pushState({}, '', to)
      dispatchEvent(new PopStateEvent('popstate', { state: {} }))
    }, to)
    await t.page.waitForTimeout(3500)
    const text = await said(t.page)
    if (text.trim().length < 5) bad.push('blank page')
    for (const l of lines(text)) bad.push(`OFFLINE IT SAYS "${l.slice(0, 90)}"`)
    if (/^\s*loading\s*$/im.test(text)) bad.push('still says Loading')
    bad.push(...t.errs.filter((e) => e.startsWith('CRASH')))
  } finally {
    await t.ctx.close()
  }
  return bad
}

export const slowAll = () => PAGES.map(([name, path]) => [`slow ${name}`, () => slow(path)])
export const downAll = () => PAGES.map(([name, path]) => [`down ${name}`, () => down(path)])
