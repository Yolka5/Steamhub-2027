// The site with demo data, for the checks in this folder. Supabase is never called: a demo session
// is put in the browser and every request is answered from scripts/guide-shots (mock.mjs, seed.mjs).
//
//   npm run dev -- --port 5199 &          then:  node scripts/check/run.mjs
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createMock } from '../guide-shots/mock.mjs'
import { ME, PC, seed } from '../guide-shots/seed.mjs'

// Playwright is not a project dependency; a global install is found through require.
const { chromium } = createRequire(import.meta.url)('playwright')

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
export const BASE = process.env.BASE ?? 'http://localhost:5199'

const env = Object.fromEntries(
  readFileSync(join(root, '.env'), 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => l.split('=').map((s) => s.trim())),
)
const SUPA = env.VITE_SUPABASE_URL
const ref = new URL(SUPA).hostname.split('.')[0]

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
/** NOW=2027-01-10T09:00:00Z: the day it is on the site. */
const NOW = process.env.NOW ?? '2026-11-12T16:30:00Z'
/** A signed-in session for one demo person (the mock never checks the token). */
function sessionFor(who, now) {
  const exp = Math.floor(Math.max(Date.now(), Date.parse(now)) / 1000) + 3600 * 24
  const user = {
    id: who.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: who.email ?? 'workshop@example.com',
    app_metadata: { provider: 'google' },
    user_metadata: { full_name: who.name, name: who.name },
    created_at: '2026-11-01T00:00:00Z',
  }
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: who.id, role: 'authenticated', aud: 'authenticated', exp, email: user.email })}.demo`
  return { access_token: jwt, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'demo', user }
}

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }
const DESK = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }

/**
 * OLD=1: Chrome without what an iPhone on iOS 15 lacks, so anything that leans on it fails here first.
 * Not the same as the phone: how CSS looks there still has to be read or seen.
 */
function oldPhone() {
  const drop = (o, ...names) => names.forEach((n) => delete o?.[n])
  drop(HTMLElement.prototype, 'showPopover', 'hidePopover', 'togglePopover', 'popover')
  drop(Document.prototype, 'startViewTransition')
  drop(Array.prototype, 'toSorted', 'toReversed', 'toSpliced', 'with')
  drop(Set.prototype, 'union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom')
  drop(Array, 'fromAsync')
  drop(Object, 'groupBy')
  drop(Map, 'groupBy')
  drop(Promise, 'withResolvers', 'try')
  drop(AbortSignal, 'timeout', 'any')
  drop(URL, 'canParse') // URL.parse stays: Playwright itself uses it
  drop(window, 'requestIdleCallback', 'cancelIdleCallback', 'OffscreenCanvas', 'scheduler', 'Notification', 'BarcodeDetector', 'EyeDropper')
  drop(Navigator.prototype, 'vibrate', 'setAppBadge', 'clearAppBadge', 'wakeLock', 'connection')
  drop(Element.prototype, 'checkVisibility', 'moveBefore')
  const animate = Element.prototype.animate
  Element.prototype.animate = function (frames, how) {
    if (String(how?.easing).includes('linear(')) throw new TypeError(`${how.easing.slice(0, 20)}: this easing is not on old iPhones`)
    return animate.call(this, frames, how)
  }
  const supports = CSS.supports
  CSS.supports = (...a) => (/linear\(|popover|color-mix|view-transition/.test(a.join()) ? false : supports.apply(CSS, a))
}

const oldCss = {}

/** Who is signed in: AS=student, mentor, captain, lead, new (first day, nothing assigned), pc, cnc, banned. The usual one is an admin. */
const NEW = { id: '00000000-0000-4000-8000-00000000beef', name: 'Tal Mizrahi', email: 'tal@example.com' }
function dress(db, as) {
  const me = db.profiles.find((p) => p.id === ME.id)
  if (as !== 'admin') me.is_admin = false
  if (as === 'mentor') me.mentor = true
  if (as === 'captain') me.captain = true
  if (as === 'lead') me.workshop_lead = true
  if (as === 'banned') me.banned = true
  if (as === 'cnc') db.profiles.find((p) => p.id === PC.id).room = 'cnc'
  if (as === 'new') db.profiles.push({ ...me, id: NEW.id, name: NEW.name, email: NEW.email, created_at: NOW })
}
/** EMPTY=1: a season nobody has touched yet. People, places and materials are there, nothing else. */
const KEEP = ['profiles', 'locations', 'materials', 'settings', 'cal_sections']

async function context(s) {
  const { db, files, ids } = seed()
  const as = s.as ?? process.env.AS ?? 'admin'
  dress(db, as)
  if (process.env.EMPTY) for (const t of Object.keys(db)) if (!KEEP.includes(t) && Array.isArray(db[t])) db[t] = []
  s.tweak?.(db, files, ids)
  const who = s.user === 'pc' || as === 'pc' || as === 'cnc' ? PC : as === 'new' ? NEW : ME
  const session = sessionFor(who, s.now ?? NOW)
  const user = session.user
  const mock = createMock({ db, files, me: who })
  const ctx = await browser.newContext({
    ...(s.desk ? DESK : PHONE),
    ...(s.viewport ? { viewport: s.viewport } : {}),
    colorScheme: s.dark ? 'dark' : 'light',
    serviceWorkers: 'block',
    permissions: ['clipboard-read', 'clipboard-write'],
    timezoneId: 'Asia/Jerusalem',
    locale: 'en-GB',
  })
  if (process.env.OLD) {
    await ctx.addInitScript(oldPhone)
    // CSS it doesn't know becomes CSS nobody knows, so the plain twins from vite.config.ts are used
    await ctx.route('**/*.css', async (route) => {
      const body = await (oldCss[route.request().url()] ??= fetch(route.request().url()).then(async (r) =>
        (await r.text()).replace(/color-mix\(/g, 'color-nix(').replace(/@container/g, '@nontainer').replace(/container-type/g, 'nontainer-type').replace(/dvh/g, 'xvh'),
      ))
      return route.fulfill({ contentType: 'text/css', body }).catch(() => {})
    })
  }
  await ctx.addInitScript(
    ([key, sess, signedIn, dark, today]) => {
      if (window.top !== window) return // a blocked stream's frame has no storage
      if (signedIn) localStorage.setItem(key, JSON.stringify(sess))
      else localStorage.removeItem(key)
      localStorage.setItem('theme', dark ? 'dark' : 'light')
      sessionStorage.setItem('hero-played', '1')
      // Fixed clock, so "40 min ago" reads the same on every run.
      const fixed = Date.parse(today)
      const offset = fixed - Date.now()
      const RealDate = Date
      class FixedDate extends RealDate {
        constructor(...a) {
          super(...(a.length ? a : [RealDate.now() + offset]))
        }
        static now() {
          return RealDate.now() + offset
        }
      }
      globalThis.Date = FixedDate
    },
    [`sb-${ref}-auth-token`, session, s.signedOut !== true, !!s.dark, s.now ?? NOW],
  )
  await ctx.routeWebSocket(/realtime/, () => {})
  // Nothing outside this computer is ever reached: not the team's file server, not The Blue Alliance, nothing.
  await ctx.route(
    (url) => /^https?:$/.test(url.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(url.hostname),
    (route) => route.abort().catch(() => {}),
  )
  await ctx.route(`${SUPA}/**`, async (route) => {
    const req = route.request()
    const url = req.url()
    const headers = req.headers()
    let body = null
    try {
      body = req.postDataJSON()
    } catch {
      body = null
    }
    // `net` can hold an answer back or cut it: { wait: ms, down: true }
    if (s.net?.wait) await new Promise((r) => setTimeout(r, s.net.wait))
    if (s.net?.down) return route.abort().catch(() => {})
    let res
    if (url.includes('/rest/v1/')) res = mock.rest(req.method(), url, headers, body)
    else if (url.includes('/storage/v1/')) res = mock.storage(req.method(), url)
    else if (url.includes('/auth/v1/user')) res = { status: 200, json: user }
    else if (url.includes('/auth/v1/token')) res = { status: 200, json: session }
    // `fn` answers for the edge functions: (name, body, ids) => json
    else if (url.includes('/functions/v1/')) res = { status: 200, json: s.fn?.(url.split('/functions/v1/')[1].split('?')[0], body, ids) ?? { ok: true } }
    else res = { status: 200, json: {} }
    const h = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...(res.headers ?? {}) }
    if (res.raw) return route.fulfill({ status: res.status, headers: h, body: res.raw })
    return route.fulfill({ status: res.status, headers: { ...h, 'content-type': 'application/json' }, body: res.json == null ? '' : JSON.stringify(res.json) })
  })
  // More of the backend, for a section with its own (scripts/beaver)
  await s.more?.(ctx, who)
  return { ctx, ids, db }
}

export const browser = await chromium.launch()

/** A page with demo data. `errs` collects crashes and console errors. */
export async function open(path = '/', o = {}) {
  const { ctx, ids, db } = await context(o)
  const page = await ctx.newPage()
  // The animation switch on test copies sits over the bottom right corner; the team never sees it.
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', '<style>.lab-panel{display:none!important}</style>')))
  const errs = []
  page.on('pageerror', (e) => errs.push(`CRASH ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 200)))
  await page.goto(BASE + (typeof path === 'function' ? path(ids) : path), { waitUntil: o.until ?? 'networkidle' })
  return { page, ctx, ids, db, errs }
}
