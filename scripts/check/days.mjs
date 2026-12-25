// Real days in the workshop, start to finish, on a phone with demo data. Each one presses what a
// person would press and then looks at what was saved, not only at the screen.
import { pick } from './pages.mjs'
import { open } from './site.mjs'

const wait = (p, ms = 500) => p.waitForTimeout(ms)
const button = (p, name) => p.getByRole('button', { name }).first()

/** Runs a day and gathers what went wrong. `is` notes a failed check and goes on. */
const day = (name, path, steps, o) => [
  `day ${name}`,
  async () => {
    const bad = []
    const t = await open(path, o)
    t.page.setDefaultTimeout(4000)
    const is = (what, ok) => ok || bad.push(what)
    try {
      await steps(t.page, t.db, is, t)
    } catch (e) {
      bad.push(`stopped: ${e.message.split('\n').slice(0, 4).join(' ').slice(0, 260)}`)
      if (process.env.PICS) await t.page.screenshot({ path: `${process.env.PICS}/day-${name.replace(/\W+/g, '-')}.png` })
    }
    bad.push(...t.errs.filter((e) => e.startsWith('CRASH')))
    await t.ctx.close()
    return bad
  },
]

/** Takes the part. A CNC part first asks which plate goes on the machine. */
const take = async (p) => {
  await button(p, "I'll make it").click()
  await button(p, /start anyway/).click({ timeout: 2500 }).catch(() => {})
  await wait(p, 900)
}
const part = (db, no) => db.parts.find((p) => p.part_no === no)

export const DAYS = [
  day('CAD to robot: take a part, make it, it shows done', (i) => `/manufacturing/p/${i.part(3002)}`, async (p, db, is, t) => {
    await take(p)
    is('taking the part saves it as in progress', part(db, 3002).status === 'doing')
    is('it says who makes it', !!part(db, 3002).maker_id)
    // Done waits a moment after Start, so a double tap can't finish the part
    await wait(p, 900)
    await button(p, /^Done$/).click()
    await wait(p, 900)
    // CNC parts ask which plate, and that may be skipped
    const sheet = p.locator('dialog[open]')
    if (await sheet.count()) {
      await sheet.getByRole('button', { name: /Used up|Some left|Skip|Not from|No plate|Don't/ }).first().click()
      await wait(p, 700)
    }
    is('finishing saves it as done', part(db, 3002).status === 'done')
    await p.goto(new URL(`/manufacturing/r/${t.ids.robot}`, p.url()).href)
    await wait(p, 900)
    is('the robot page counts it', /2 made/.test(await p.locator('.mfg-sub', { hasText: 'Intake' }).innerText()))
  }),

  day('two people take the same part', (i) => `/manufacturing/p/${i.part(3002)}`, async (p, db, is) => {
    // Someone else took it a second ago and this phone doesn't know yet
    const other = db.profiles.find((x) => x.name.startsWith('Omer'))
    Object.assign(part(db, 3002), { status: 'doing', maker_id: other.id, maker_name: other.name })
    await take(p)
    is("it doesn't take the part from the other person", part(db, 3002).maker_id === other.id)
    is('it says someone else has it', /Omer|Someone else/.test(await p.locator('body').innerText()))
  }),

  day('stock: add a tube, find it, cut it, put the rest back', '/stock/add', async (p, db, is) => {
    const before = db.pieces.length
    await p.getByRole('radio', { name: 'Round' }).or(button(p, 'Round')).first().click()
    await p.getByLabel('OD (mm)').fill('16')
    await p.getByLabel(/^ID \(mm\)/).fill('13')
    await p.getByLabel('Length (mm)').fill('900')
    await button(p, /^Save as/).click()
    await wait(p, 900)
    is('the new piece is saved', db.pieces.length === before + 1)
    const id = db.pieces.at(-1).id
    is('with its length', Number(db.pieces.at(-1).length) === 900)
    await p.goto(new URL('/stock?q=16/13%20850', p.url()).href)
    await wait(p, 900)
    await p.getByText('Aluminum').first().waitFor().catch(() => {})
    is(`searching by size finds ${id}`, (await p.locator('main').innerText()).includes(id))
    if (process.env.PICS) await p.screenshot({ path: `${process.env.PICS}/s1.png` })
    await p.goto(new URL(`/stock/${id}`, p.url()).href)
    await wait(p, 700)
    await button(p, /^Cut/).click()
    await wait(p)
    const cut = p.locator('dialog[open], main').last()
    await cut.locator('input[inputmode]').first().fill('250')
    await wait(p, 300)
    await cut.getByRole('button', { name: /Cut|Save/ }).last().click()
    await wait(p, 900)
    const left = db.pieces.filter((x) => x.id === id || x.parent_id === id || x.cut_from === id).map((x) => Number(x.length))
    is(`the rest goes back shorter (${left})`, left.some((l) => l < 900 && l > 600))
  }),

  day('prototype: a new one, a test, and it shows', '/prototypes', async (p, db, is) => {
    await button(p, 'New prototype').click()
    await p.getByLabel('Name', { exact: true }).fill('Triple roller')
    await button(p, 'Create prototype').click()
    await wait(p, 900)
    const made = db.prototypes.find((x) => x.name === 'Triple roller')
    is('the prototype is saved', !!made)
    await p.goto(new URL(`/prototypes/${made.id}/test`, p.url()).href)
    await wait(p, 900)
    await p.getByRole('radio', { name: 'Worked' }).click()
    await p.getByLabel('Note').fill('First run, no jams')
    await button(p, 'Save test').click()
    await wait(p, 1200)
    const test = db.prototype_tests.find((x) => x.prototype_id === made.id)
    is('the test is saved with its result', test?.result === 'worked')
    await p.goto(new URL(`/prototypes/${made.id}`, p.url()).href)
    await wait(p, 900)
    if (process.env.PICS) await p.screenshot({ path: `${process.env.PICS}/s2.png` })
    is('the prototype shows it', (await p.locator('main').innerText()).includes('First run, no jams'))
  }),

  day('meeting: add changes, tick one, it stays ticked', (i) => `/manufacturing/s/${i.sub(4)}`, async (p, db, is, t) => {
    const group = t.ids.group('Shooter')
    const box = p.getByLabel(/^New change/)
    await box.fill('Wider flywheel gap')
    await box.press('Enter')
    await wait(p, 700)
    const c = db.changes.find((x) => x.text === 'Wider flywheel gap')
    is('the change is saved in the right subsystem', c?.group_id === group)
    await p.getByLabel('Done: Wider flywheel gap').click()
    await wait(p, 700)
    is('ticking it saves it as done', db.changes.find((x) => x.id === c.id).status === 'done')
    await button(p, 'Undo').click()
    await wait(p, 700)
    is('Undo opens it again', db.changes.find((x) => x.id === c.id).status === 'todo')
    // Typed in one change, then tapped another: the text waits
    const row = (text) => p.locator('.chg__main', { hasText: text }).first()
    await box.fill('Second one')
    await box.press('Enter')
    await wait(p, 700)
    await row('Wider flywheel gap').click()
    await p.getByLabel('Change', { exact: true }).fill('Wider flywheel gap, 2 mm')
    await row('Second one').click()
    is("it says what isn't saved", /Not saved yet/.test(await row('Wider flywheel gap').innerText()))
    await row('Wider flywheel gap').click()
    is('the typed text is still there', (await p.getByLabel('Change', { exact: true }).inputValue()) === 'Wider flywheel gap, 2 mm')
    await p.locator('.chg__edit').getByRole('button', { name: 'Save' }).click()
    await wait(p, 700)
    is('and saves', db.changes.find((x) => x.id === c.id).text === 'Wider flywheel gap, 2 mm')
    is('then nothing is waiting', !/Not saved yet/.test(await p.locator('main').innerText()))
  }),

  day('prototype: a test with a video', (i) => `/prototypes/${pick(i).proto}/test`, async (p, db, is) => {
    // The demo keeps no files, and the workshop PC isn't part of it
    await p.route(/workshop/, (r) => (/supabase|localhost|127\.0\.0\.1/.test(r.request().url()) ? r.fallback() : r.abort()))
    const before = db.prototype_tests.length
    await p.locator('input[type=file]').last().setInputFiles(new URL('./clip.webm', import.meta.url).pathname)
    await wait(p, 800)
    is('the picked video shows before saving', /clip\.webm|1 video|Video 1/i.test(await p.locator('main').innerText()) || (await p.locator('main video').count()) > 0)
    await p.getByRole('radio', { name: 'Worked' }).or(button(p, 'Worked')).first().click()
    await p.getByLabel('Note').fill('Filmed from the side')
    await button(p, 'Save test').click()
    await wait(p, 900)
    is('the test is saved without waiting for the video', db.prototype_tests.length === before + 1)
    const test = db.prototype_tests.find((x) => x.note === 'Filmed from the side')
    for (let i = 0; i < 30 && !test?.video_path; i++) await wait(p, 500)
    is('then the video is on it', !!test?.video_path)
    is('nothing says it failed', !/failed|Try again/i.test(await p.locator('main').innerText()))
  }),

  day('meeting: paste the summary, check it, save', '/calendar/changes/import', async (p, db, is) => {
    const before = db.changes.length
    await p.getByRole('tab', { name: 'Text' }).click()
    await button(p, 'Read it').click()
    await wait(p, 400)
    is('an empty box saves nothing', !(await button(p, /^Save/).count()))
    await p.locator('textarea').first().fill('Intake: plate 3001 to 3 mm, move the block 10 mm up. Shooter: thicker hood. Someone: order bearings')
    await button(p, 'Read it').click()
    await wait(p, 900)
    const lines = p.getByLabel('Change', { exact: true })
    is(`every line is there to check (${await lines.count()} of 4)`, (await lines.count()) === 4)
    await button(p, /^Save/).click()
    await wait(p, 500)
    is("a line with no group isn't saved quietly", db.changes.length === before)
    await button(p, 'Delete: Order bearings').click()
    await lines.first().fill('Plate 3001 to 3 mm, both sides')
    await button(p, /^Save/).click()
    await wait(p, 1200)
    const made = db.changes.slice(before).map((c) => c.text)
    is(`the checked lines are saved (${made.length} of 3)`, made.length === 3)
    is('with the correction', made.includes('Plate 3001 to 3 mm, both sides'))
    is('each group gets its own review', db.change_reviews.filter((r) => r.title === 'CAD review 12 Nov').length === 2)
  }, {
    fn: (name, body, ids) =>
      name === 'claude' && body?.feature === 'meeting_changes'
        ? { title: 'CAD review 12 Nov', held_on: '2026-11-12', chars: 110, unsure: ['Order bearings'], groups: [{ group_id: ids.group('Intake'), changes: ['Plate 3001 to 3 mm', 'Move the block 10 mm up'] }, { group_id: ids.group('Shooter'), changes: ['Thicker hood'] }] }
        : null,
  }),

  day('the daily update', '/calendar/update', async (p, db, is) => {
    const box = p.locator('textarea').first()
    await box.fill('Rollers grip at 18 mm. Side plates tomorrow.')
    await button(p, /^(Save the change|Send)/).click()
    await wait(p, 900)
    is('the update is saved', db.cal_updates.some((u) => u.text === 'Rollers grip at 18 mm. Side plates tomorrow.'))
    await p.goto(new URL('/calendar/summary', p.url()).href)
    await wait(p, 900)
    is('everyone sees it on Updates', (await p.locator('main').innerText()).includes('Rollers grip at 18 mm'))
  }),

  day('competition: a fix, written down as it happens', '/pit', async (p, db, is) => {
    const field = p.getByLabel('What did you do to the robot?')
    const log = () => db.pit_log ?? []
    await field.fill('Changed the shooter belt')
    await p.goto(new URL('/pit', p.url()).href)
    await field.fill('Changed the climber rope')
    await p.locator('.pit-tabs').getByText('Robot').click()
    await p.locator('.pit-subtabs').getByText('Fix log').click()
    is('a half-written fix waits on the other tab', (await field.inputValue()) === 'Changed the climber rope')
    await field.press('Enter')
    await p.locator('.fixlog__row', { hasText: 'Changed the climber rope' }).waitFor()
    await p.waitForTimeout(300)
    const saved = log().filter((x) => x.text === 'Changed the climber rope')
    is('the fix is saved once, with a name and the event', saved.length === 1 && !!saved[0].by_name && saved[0].event_key === 'demo')
    is('the field is empty again', (await field.inputValue()) === '')
    await p.getByRole('button', { name: 'Add', exact: true }).click()
    is('an empty fix says what to do', await p.getByText('Write what you did first.').isVisible())
    await p.locator('.fixlog__row', { hasText: 'climber rope' }).click()
    await p.locator('dialog[open] textarea').fill('Changed the climber rope, 6 mm')
    await p.locator('dialog[open]').getByRole('button', { name: 'Save' }).click()
    await p.waitForTimeout(400)
    is('the edit is saved', log().some((x) => x.text === 'Changed the climber rope, 6 mm'))
    await p.locator('.fixlog__row', { hasText: 'climber rope' }).click()
    await p.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click()
    await p.waitForTimeout(400)
    is('the fix is deleted', !log().some((x) => /climber rope/.test(x.text)))
    await p.getByRole('button', { name: 'Undo' }).click()
    await p.waitForTimeout(400)
    is('undo brings it back', log().filter((x) => /climber rope/.test(x.text)).length === 1)
  }),
  day('competition: checklist, battery, debrief', '/pit/robot', async (p, db, is) => {
    await button(p, 'Dismiss').click().catch(() => {})
    for (const step of ['Radio powered and linked', 'Latest code deployed']) await p.locator('main').getByRole('button', { name: step }).first().click()
    await wait(p, 700)
    const check = (db.pit_checks ?? []).at(-1)
    is(`ticks are saved (${Object.keys(check?.items ?? {}).length} of 4)`, Object.values(check?.items ?? {}).filter(Boolean).length === 4)
    await p.goto(new URL('/pit/batteries', p.url()).href)
    await wait(p, 700)
    await button(p, 'Dismiss').click({ timeout: 800 }).catch(() => {})
    await button(p, 'Add battery').click()
    await p.getByLabel('Number or name').fill('B21')
    await p.locator('dialog[open]').getByRole('button', { name: 'Add battery' }).click()
    await wait(p, 700)
    is('the battery is saved', (db.pit_batteries ?? []).some((b) => b.name === 'B21'))
    await p.goto(new URL('/pit/debriefs', p.url()).href)
    await wait(p, 700)
    await button(p, 'Dismiss').click({ timeout: 800 }).catch(() => {})
    // Qual 3 has one already; adding to it keeps the rest
    await button(p, 'Edit').click()
    await p.getByLabel('What broke or needs fixing').fill('Intake belt slipped')
    await button(p, 'Save debrief').click()
    await wait(p, 700)
    is('the debrief is saved', (db.pit_debriefs ?? []).some((d) => d.broke === 'Intake belt slipped' && d.worked === 'Auto scored both'))
    is('and shows on its match', (await p.locator('main').innerText()).includes('Intake belt slipped'))
  }),

  day('the internet drops in the middle', (i) => `/manufacturing/p/${i.part(3002)}`, async (p, db, is, t) => {
    await wait(p, 600)
    // The demo answers inside the browser, so "offline" also has to cut that
    const cut = (r) => r.abort('internetdisconnected')
    await t.ctx.route(/supabase\.co/, cut)
    await t.ctx.setOffline(true)
    await take(p)
    is('the page goes on as if it was saved', await button(p, /^Done$/).isVisible())
    is('nothing reached the server yet', part(db, 3002).status === 'todo')
    is('it says a change is waiting', /wait|offline|No connection/i.test(await p.locator('body').innerText()))
    await t.ctx.unroute(/supabase\.co/, cut)
    await t.ctx.setOffline(false)
    await wait(p, 4000)
    is('it is sent when the internet is back', part(db, 3002).status === 'doing')
  }),

  day('a new member: not signed in, then finds what to do', '/', async (p, db, is) => {
    is('the way in is one button', await button(p, 'Sign in with Google').isVisible())
    is('and it says how to ask for access', /access|join/i.test(await p.locator('body').innerText()))
  }, { signedOut: true }),
]
