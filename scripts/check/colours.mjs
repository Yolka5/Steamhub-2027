// Calendar colours: the whole team's orange, an event's or a task's own colour, the team colour setting.
//   BASE=http://localhost:5199 node scripts/check/colours.mjs desk|ddark|phone|dark     PICS=<folder> also saves pictures
import { open, browser } from './site.mjs'
import { inspect, SIZES } from './look.mjs'

const mode = process.argv[2] ?? 'desk'
let bad = 0
const ok = (name, v, more = '') => {
  if (!v) bad++
  console.log(`${v ? 'pass' : 'FAIL'}  ${mode} ${name}${v ? '' : `  ${more}`}`)
}
const ORANGE = 'rgb(254, 106, 0)'
const phone = !SIZES[mode].desk
const t = await open('/calendar?view=calendar', {
  ...SIZES[mode],
  tweak: (db) => {
    const g = db.cal_groups.find((x) => x.name === 'Intake')
    const ev = (id, title, group_id, d, more = {}) => ({ id, title, kind: 'other', group_id, starts_at: `2026-11-${d}T14:00:00Z`, ends_at: `2026-11-${d}T16:00:00Z`, all_day: false, repeat_days: null, repeat_until: null, skip_days: [], reminders: [], notes: '', created_by: null, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', ...more })
    db.events.push(ev('ev-team', 'Practice', null, 12), ev('ev-group', 'Intake review', g.id, 12), ev('ev-own', 'Demo day', g.id, 26, { color: 'purple' }), ev('ev-hex', 'Trip', null, 27, { color: '#ffe066' }), ev('ev-done', 'Old meeting', null, 10, { status: 'done' }), ev('ev-google', 'Google talk', null, 19, { source: 'google' }))
  },
})
const { page, db, errs } = t
page.setDefaultTimeout(8000)
const shot = (n) => process.env.PICS && page.screenshot({ path: `${process.env.PICS}/${mode}-${n}.png` })
const bar = (title) => page.locator('.cal-bar-item', { hasText: title }).first()
const css = (l) => l.evaluate((e) => { const c = getComputedStyle(e); return { bg: c.backgroundColor, ink: c.color } })
const L = (rgb) => { const f = rgb.match(/[\d.]+/g).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2] }
const reads = ({ bg, ink }) => { const [a, b] = [L(bg), L(ink)]; return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5 }

await bar('Practice').waitFor()
const team = await css(bar('Practice'))
ok('whole-team event is orange', team.bg === ORANGE && reads(team), JSON.stringify(team))
ok('a group event is not', (await css(bar('Intake review'))).bg !== ORANGE)
const hex = await css(bar('Trip'))
ok('own hex colour, readable', hex.bg === 'rgb(255, 224, 102)' && reads(hex), JSON.stringify(hex))
ok('own colour beats the group', reads(await css(bar('Demo day'))) && !(await css(bar('Demo day'))).bg.startsWith('color'))
ok('done is struck through, not filled', (await css(bar('Old meeting'))).bg !== ORANGE)
await shot('month')

// An event's own colour
const go = (q) => page.evaluate((s) => { history.pushState({}, '', s); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }, `/calendar?view=calendar&${q}`)
await go('event=ev-team&on=2026-11-12')
const field = page.locator('.cal-colorfield__btn')
await field.waitFor()
ok('says whose colour it is', /Same as The whole team/.test(await field.innerText()), await field.innerText())
await field.scrollIntoViewIfNeeded()
await field.click()
await page.getByRole('radio', { name: 'Teal' }).waitFor()
await page.waitForTimeout(700)
ok('the choices come into view', await page.getByRole('radio', { name: 'Teal' }).evaluate((e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') === e }))
await shot('field')
const small = await page.locator('.cal-colors__grid--small .cal-colors__one').evaluateAll((l) => l.some((e) => { const r = e.getBoundingClientRect(); return r.width < 43 || r.height < 43 }))
ok('circles are big enough for a finger', !small)
ok('nothing sticks out', !(await page.evaluate(inspect, [mode, SIZES[mode].viewport.width])).some((x) => /^(WIDE|OUT|CONTRAST|NONAME|TEXT)/.test(x)), JSON.stringify(await page.evaluate(inspect, [mode, SIZES[mode].viewport.width])))
await page.getByRole('radio', { name: 'Teal' }).click()
ok('field shows the choice', /Teal/.test(await field.innerText()))
await page.getByRole('button', { name: 'Save event' }).click()
await page.waitForTimeout(400)
ok('event saved with its colour', db.events.find((e) => e.id === 'ev-team').color === 'teal')
ok('bar follows', (await css(bar('Practice'))).bg !== ORANGE)

await go('event=ev-team&on=2026-11-12')
await field.click()
await page.getByRole('button', { name: /Same as The whole team/ }).last().click()
await page.getByRole('button', { name: 'Save event' }).click()
await page.waitForTimeout(400)
ok('back to the team colour', db.events.find((e) => e.id === 'ev-team').color === null && (await css(bar('Practice'))).bg === ORANGE)

// A Google event saves it at once, with a custom colour
await go('event=ev-google&on=2026-11-19')
await field.click()
await page.getByText('Your own colour').click()
await page.locator('input[type=color]').fill('#12a0ff')
await page.getByRole('button', { name: 'Use it' }).click()
await page.waitForTimeout(400)
ok('google event takes a custom colour', db.events.find((e) => e.id === 'ev-google').color === '#12a0ff')
await page.keyboard.press('Escape')

// An event with no colour saves without the field, so nothing breaks on an old database
await go('event=ev-group&on=2026-11-12')
await page.getByRole('button', { name: 'Save event' }).click()
await page.waitForTimeout(400)
ok('no colour, nothing sent', !('color' in db.events.find((e) => e.id === 'ev-group')))

// A task
const task = db.tasks.find((x) => !x.parent_id && x.due_on?.startsWith('2026-11') && x.source !== 'github')
await go(`task=${task.id}`)
await field.click()
await page.getByRole('radio', { name: 'Orange' }).click()
await page.waitForTimeout(400)
ok('task saved with its colour', db.tasks.find((x) => x.id === task.id).color === 'orange')
await shot('task')

// The team's colour
await page.goto(page.url().split('/calendar')[0] + '/calendar/sections', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: /Colour of the whole team/ }).click()
await page.waitForTimeout(400)
ok('orange is the one picked', (await page.getByRole('radio', { name: 'Orange' }).getAttribute('aria-checked')) === 'true')
await shot('sections')
await page.getByRole('radio', { name: 'Magenta' }).click()
await page.waitForTimeout(400)
ok('team colour saved', db.settings.find((x) => x.key === 'calendar_team_color')?.value === 'magenta')
await shot('sections-after')
await page.goto(page.url().replace('/sections', '?view=calendar'), { waitUntil: 'networkidle' })
await bar('Practice').waitFor()
ok('and shows after a reload', (await css(bar('Practice'))).bg !== ORANGE)
ok('no errors', !errs.length, errs.join(' | '))
if (phone) await shot('month-after')
await browser.close()
process.exit(bad ? 1 : 0)
