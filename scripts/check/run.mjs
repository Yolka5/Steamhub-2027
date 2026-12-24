// Checks the whole site with demo data. Nothing real is touched.
//
//   npm run dev -- --port 5199 &      (or a build, faster: BASE=http://localhost:4173 after npm run build, npm run preview)
//   node scripts/check/run.mjs                 every page on a phone, on a computer, and every button
//   node scripts/check/run.mjs look:small      one screen size (phone small android desk dark ddark land tab fold lap big huge)
//   node scripts/check/run.mjs press [name]    every button, or only on one page
//   node scripts/check/run.mjs keys            every field on a phone with the keyboard open
//   node scripts/check/run.mjs forms           every pop-up form: keyboard, double taps, closed by accident
//   node scripts/check/run.mjs print           what comes out of the printer (PICS=dir keeps the PDFs)
//   node scripts/check/run.mjs slow            every page on slow internet (down: the internet drops)
//   OLD=1 node scripts/check/run.mjs press     the same without what an old iPhone lacks
//   AS=student NOW=2027-01-10T10:00:00Z EMPTY=1   as someone else (mentor captain lead new pc cnc banned), on another day, in an empty season
//   node scripts/check/run.mjs days            the start-to-finish days (days.mjs)
import { browser } from './site.mjs'
import { lookAll } from './look.mjs'
import { pressAll } from './press.mjs'
import { keysAll } from './keys.mjs'
import { printAll } from './print.mjs'
import { formsAll } from './forms.mjs'
import { downAll, slowAll } from './slow.mjs'

const [what, only] = process.argv.slice(2)
const jobs = []
if (!what) jobs.push(...lookAll('phone'), ...lookAll('desk'), ...pressAll())
else if (what.startsWith('look')) jobs.push(...lookAll(what.split(':')[1] ?? 'phone'))
else if (what === 'press') jobs.push(...pressAll())
else if (what === 'keys') jobs.push(...keysAll())
else if (what === 'print') jobs.push(...printAll())
else if (what === 'forms') jobs.push(...formsAll())
else if (what === 'slow') jobs.push(...slowAll())
else if (what === 'down') jobs.push(...downAll())
if (!what || what === 'days') jobs.push(...(await import('./days.mjs')).DAYS)

// PART=1/2 runs the first half, so two can run side by side
const [part, of] = (process.env.PART ?? '1/1').split('/').map(Number)
const list = (only ? jobs.filter(([n]) => n.endsWith(` ${only}`)) : jobs).filter((_, i) => i % of === part - 1)
let bad = 0
let at = 0
const work = async () => {
  while (at < list.length) {
    const [name, run] = list[at++]
    const found = await run().catch((e) => [`FAILED ${e.message.split('\n')[0].slice(0, 200)}`])
    if (found.length) {
      bad += found.length
      console.log(`${name}\n  ${found.join('\n  ')}`)
    }
  }
}
await Promise.all(Array.from({ length: Number(process.env.WORKERS ?? 5) }, work))
console.log(`${list.length} checks, ${bad ? `${bad} things to look at` : 'all clean'}`)
await browser.close()
process.exit(bad ? 1 : 0)
