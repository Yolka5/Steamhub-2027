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
const exp = Math.floor(Date.now() / 1000) + 3600 * 24
/** A signed-in session for one demo person (the mock never checks the token). */
function sessionFor(who) {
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

async function context(s) {
  const { db, files, ids } = seed()
  const who = s.user === 'pc' ? PC : ME
  const session = sessionFor(who)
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
  await ctx.addInitScript(
    ([key, sess, signedIn, dark]) => {
      if (signedIn) localStorage.setItem(key, JSON.stringify(sess))
      else localStorage.removeItem(key)
      localStorage.setItem('theme', dark ? 'dark' : 'light')
      sessionStorage.setItem('hero-played', '1')
      // Fixed clock, so "40 min ago" reads the same on every run.
      const fixed = Date.parse('2026-11-12T16:30:00Z')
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
    [`sb-${ref}-auth-token`, session, s.signedOut !== true, !!s.dark],
  )
  await ctx.routeWebSocket(/realtime/, () => {})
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
    let res
    if (url.includes('/rest/v1/')) res = mock.rest(req.method(), url, headers, body)
    else if (url.includes('/storage/v1/')) res = mock.storage(req.method(), url)
    else if (url.includes('/auth/v1/user')) res = { status: 200, json: user }
    else if (url.includes('/auth/v1/token')) res = { status: 200, json: session }
    else if (url.includes('/functions/v1/')) res = { status: 200, json: { ok: true } }
    else res = { status: 200, json: {} }
    const h = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...(res.headers ?? {}) }
    if (res.raw) return route.fulfill({ status: res.status, headers: h, body: res.raw })
    return route.fulfill({ status: res.status, headers: { ...h, 'content-type': 'application/json' }, body: res.json == null ? '' : JSON.stringify(res.json) })
  })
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
  await page.goto(BASE + (typeof path === 'function' ? path(ids) : path), { waitUntil: 'networkidle' })
  return { page, ctx, ids, db, errs }
}
