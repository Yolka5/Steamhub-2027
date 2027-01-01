// The countdown on Home without seconds, moving on to our next event after kickoff, and calls to
// the pit only around a competition.   BASE=... node scripts/check/season.mjs desk|dark|phone|small     PICS=<folder>
import { open, browser } from './site.mjs'
import { inspect, SIZES } from './look.mjs'
const mode = process.argv[2] ?? 'desk'
let bad = 0
const ok = (name, v, more = '') => { if (!v) bad++; console.log(`${v ? 'pass' : 'FAIL'}  ${mode} ${name}${v ? '' : `  ${more}`}`) }
const real = (db) => { db.team_events = db.team_events.filter((e) => e.key !== '2026isdemo') }
const at = async (name, now, o = {}) => {
  const t = await open('/', { ...SIZES[mode], now, tweak: real, ...o })
  t.page.setDefaultTimeout(6000)
  const c = t.page.locator('.countdown:not(.season-card)').first()
  await t.page.waitForTimeout(1200)
  if (await c.count()) await c.scrollIntoViewIfNeeded()
  await t.page.waitForTimeout(900)
  const words = (await c.count()) ? `${await c.getAttribute('aria-label')} | ${await c.textContent()}`.replace(/\s+/g, ' ') : ''
  const units = words ? await c.locator('.countdown__unit').count() : 0
  if (process.env.PICS && words) await c.screenshot({ path: `${process.env.PICS}/${mode}-count-${name}.png` })
  const found = (await t.page.evaluate(inspect, [mode, SIZES[mode].viewport.width])).filter((x) => /^(WIDE|OUT|CUT)/.test(x))
  ok(`${name}: fits`, !found.length, found.join('; '))
  ok(`${name}: no errors`, !t.errs.length, t.errs.join('; '))
  return { ...t, words, units }
}
const runs = [
  async () => { const t = await at('kickoff', '2027-01-01T10:00:00Z'); ok('kickoff: days, hours, minutes', t.units === 3 && /8 days, 6 hours to kickoff/.test(t.words) && !/Seconds/.test(t.words), t.words); await t.ctx.close() },
  async () => { const t = await at('first', '2027-01-20T10:00:00Z'); ok('after kickoff: our first event', /to ISR District Event #1/.test(t.words) && /28 February to .*2 March/.test(t.words), t.words); ok('the season card is still there', (await t.page.locator('.season-card').count()) === 1); await t.ctx.close() },
  async () => { const t = await at('during', '2027-03-01T10:00:00Z'); ok('on the day: day 2 of 3', /Day 2 of 3/.test(t.words), t.words); await t.ctx.close() },
  async () => { const t = await at('second', '2027-03-03T10:00:00Z'); ok('the day after: the next event', /to ISR District Event #5/.test(t.words), t.words); await t.ctx.close() },
  async () => { const t = await at('none', '2027-05-01T10:00:00Z'); ok('nothing ahead: no empty countdown', !t.words, t.words); await t.ctx.close() },
  async () => { const t = await at('shared', '2027-05-01T10:00:00Z', { as: 'pc' }); ok('workshop screen says so', /No competition ahead/.test(t.words), t.words); await t.ctx.close() },
  ...[['2027-02-26T12:00:00Z', false], ['2027-02-27T06:00:00Z', true], ['2027-03-03T20:00:00Z', true], ['2027-03-04T08:00:00Z', false]].map(([now, yes]) => async () => {
    const t = await open('/pit', { ...SIZES[mode], now, tweak: real })
    t.page.setDefaultTimeout(6000)
    await t.page.getByRole('button', { name: /Call to pit/ }).first().click()
    await t.page.locator('.pit-form').waitFor()
    await t.page.waitForTimeout(500)
    const form = await t.page.getByText('Their phone rings for 5 minutes').count()
    ok(`calls on ${now.slice(0, 10)}: ${yes ? 'open' : 'closed'}`, !!form === yes, await t.page.locator('.pit-form').innerText())
    if (!yes && process.env.PICS) await t.page.screenshot({ path: `${process.env.PICS}/${mode}-call-${now.slice(0, 10)}.png` })
    await t.ctx.close()
  }),
]
for (let i = 0; i < runs.length; i += 2) await Promise.all(runs.slice(i, i + 2).map((r) => r().catch((e) => ok('ran', false, e.message.slice(0, 300)))))
await browser.close()
process.exit(bad ? 1 : 0)
