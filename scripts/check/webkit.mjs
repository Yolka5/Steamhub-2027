// The site in Safari's engine (WebKit), with demo data. Nothing real is touched.
//
//   apt-get install -y --no-install-recommends webkit2gtk-driver xvfb
//   npm run build
//   node scripts/check/webkit.mjs look [width height]   every page: crashes, too wide, cut words (PICS=dir keeps pictures)
//   node scripts/check/webkit.mjs press                 every button on every page
//   node scripts/check/webkit.mjs offline               changes made without signal wait, then arrive
//
// Not the same as an iPhone: no touch, no phone keyboard, and always like a private window.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createMock } from '../guide-shots/mock.mjs'
import { ME, seed } from '../guide-shots/seed.mjs'
import { inspect } from './look.mjs'
import { PAGES, pick } from './pages.mjs'
import { kinds, state } from './press.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const DIST = process.env.DIST ?? join(root, 'dist')
const SUPA = readFileSync(join(root, '.env'), 'utf8').match(/VITE_SUPABASE_URL=(\S+)/)[1]
const [what = 'look', W = 390, H = 844] = process.argv.slice(2)
const LANES = 3
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------- The built site and its demo data, on one address per lane ----------

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const exp = Math.floor(Date.now() / 1000) + 86400 * 300 // past the demo clock below
const user = { id: ME.id, aud: 'authenticated', role: 'authenticated', email: ME.email, app_metadata: { provider: 'google' }, user_metadata: { full_name: ME.name, name: ME.name }, created_at: '2026-11-01T00:00:00Z' }
const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME.id, role: 'authenticated', aud: 'authenticated', exp, email: ME.email })}.demo`, token_type: 'bearer', expires_in: 86400 * 300, expires_at: exp, refresh_token: 'demo', user }

function prepare(sess) {
  window.__errs = []
  addEventListener('error', (e) => window.__errs.push(`CRASH ${e.message}`))
  addEventListener('unhandledrejection', (e) => window.__errs.push(`CRASH ${e.reason?.message ?? e.reason}`))
  const log = console.error
  console.error = (...a) => (window.__errs.push(a.map(String).join(' ').slice(0, 300)), log(...a))
  localStorage.setItem('sb-localhost-auth-token', JSON.stringify(sess))
  localStorage.setItem('theme', 'light')
  sessionStorage.setItem('hero-played', '1')
  const Real = Date
  const off = Real.parse('2026-11-12T16:30:00Z') - Real.now()
  window.Date = class extends Real {
    constructor(...a) {
      super(...(a.length ? a : [Real.now() + off]))
    }
    static now() {
      return Real.now() + off
    }
  }
}
const HEAD = `<head><style>.lab-panel{display:none!important}</style><script>(${prepare})(${JSON.stringify(session)})</script>`
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json', '.html': 'text/html' }

function site(port) {
  const s = { down: false, reset: () => Object.assign(s, seed()) && (s.mock = createMock({ db: s.db, files: s.files, me: ME })) }
  s.reset()
  const here = `http://localhost:${port}`
  http
    .createServer(async (q, r) => {
      const parts = []
      for await (const c of q) parts.push(c)
      const url = here + q.url
      const { pathname } = new URL(url)
      const send = (status, type, body, more) => (r.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...more }), r.end(body))
      if (pathname === '/host') return send(200, 'text/html', '<!doctype html><body style="margin:0">')
      if (/^\/\w+\/v1\//.test(pathname)) {
        if (s.down) return q.socket.destroy()
        let body = null
        try {
          body = JSON.parse(Buffer.concat(parts).toString())
        } catch {
          /* a file, or nothing */
        }
        const res = pathname.startsWith('/rest') ? s.mock.rest(q.method, url, q.headers, body) : pathname.startsWith('/storage') ? s.mock.storage(q.method, url) : { status: 200, json: pathname.includes('/user') ? user : pathname.includes('/token') ? session : { ok: true } }
        return send(res.status, 'application/json', res.raw ?? (res.json == null ? '' : JSON.stringify(res.json)), res.headers)
      }
      let f = join(DIST, decodeURIComponent(pathname))
      if (!existsSync(f) || statSync(f).isDirectory()) f = extname(pathname) ? null : join(DIST, 'index.html')
      if (!f || pathname === '/sw.js') return send(404, 'text/plain', '')
      let d = readFileSync(f)
      if (f.endsWith('.js')) d = d.toString().replaceAll(SUPA, here).replaceAll('https://files.steamhub1577.com', here) // never the real server
      if (f.endsWith('index.html')) d = d.toString().replaceAll(SUPA, here).replace('<head>', HEAD)
      send(200, TYPES[extname(f)] ?? 'application/octet-stream', d)
    })
    .listen(port)
  return s
}

// ---------- The browser ----------

const kids = []
async function lane(n) {
  const port = 5400 + n
  const demo = site(port)
  const run = (cmd, args, env) => kids.push(spawn(cmd, args, { stdio: 'ignore', env: { ...process.env, ...env } }))
  run('Xvfb', [`:${90 + n}`, '-screen', '0', '1600x1400x24'])
  await sleep(700)
  run('WebKitWebDriver', [`--port=${4550 + n}`], { DISPLAY: `:${90 + n}`, WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: '1', WEBKIT_DISABLE_COMPOSITING_MODE: '1', LIBGL_ALWAYS_SOFTWARE: '1', GIO_USE_PROXY_RESOLVER: 'dummy' })
  const rq = async (method, path, body) => {
    const { value } = await (await fetch(`http://localhost:${4550 + n}${path}`, { method, body: body && JSON.stringify(body) })).json()
    if (value?.error) throw new Error(value.message)
    return value
  }
  for (let i = 0; i < 40 && !(await rq('GET', '/status').catch(() => null)); i++) await sleep(150)
  const { sessionId } = await rq('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: `/usr/lib/${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}-linux-gnu/webkit2gtk-4.1/MiniBrowser`, args: ['--automation'] } } } })
  const s = `/session/${sessionId}`
  await rq('POST', `${s}/window/rect`, { x: 0, y: 0, width: 1600, height: 1350 })
  await rq('POST', `${s}/url`, { url: `http://localhost:${port}/host` })
  const js = (f, ...args) => rq('POST', `${s}/execute/sync`, { script: `return (${f}).apply(null, arguments)`, args })
  /** Opens pages side by side, each in a frame of the asked size. */
  const show = async (list) => {
    const make = (l, w, h) => (document.body.innerHTML = l.map(([name, src]) => `<iframe name="${name}" src="${src}" style="width:${w}px;height:${h}px;border:0;margin-right:6px"></iframe>`).join('')) && 0
    await js(make, list.map(([name, p]) => [name, typeof p === 'function' ? p(pick(demo.ids)) : p]), +W, +H)
    for (let i = 0; i < 25; i++) {
      await sleep(200)
      if (await js(() => [...document.querySelectorAll('iframe')].every((f) => f.contentDocument?.querySelector('h1')))) break
    }
    await sleep(1000)
  }
  return { demo, js, show, shot: async (file) => writeFileSync(file, Buffer.from(await rq('GET', `${s}/screenshot`), 'base64')) }
}

// ---------- The checks ----------

const quiet = /sw\.js|^CONTRAST|^SMALL|^H1 0|Failed to load resource|play\(\)|AbortError|NotAllowedError/
let bad = 0
const tell = (name, found) => {
  const real = [...new Set(found.filter((x) => !quiet.test(x)))]
  if (real.length) console.log(`${name}\n  ${real.slice(0, 6).join('\n  ')}`)
  bad += real.length
}

async function look(l, list) {
  const per = Math.max(1, Math.floor(1590 / (+W + 6)))
  for (let k = 0; k < list.length; k += per) {
    await l.show(list.slice(k, k + per))
    const found = await l.js((src, w) => [...document.querySelectorAll('iframe')].map((f) => [f.name, [...f.contentWindow.__errs, ...f.contentWindow.eval(`(${src})`)(['webkit', w])]]), String(inspect), +W)
    for (const [n, f] of found) tell(n, f)
    if (process.env.PICS) await l.shot(join(process.env.PICS, `${list[k][0]}.png`))
  }
}

/** Runs in the host page: presses every kind of button in one frame, and inside the pop-ups it opens. */
function presser(kindsSrc, stateSrc) {
  window.found = {}
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  for (const f of document.querySelectorAll('iframe'))
    (async () => {
      const out = []
      const src = f.getAttribute('src')
      const seen = new Set()
      let done = 0
      const ask = (s) => f.contentWindow.eval(`(${s})()`)
      const load = async () => {
        f.src = src
        await new Promise((r) => (f.onload = r))
        for (let i = 0; i < 40 && !f.contentDocument.querySelector('h1'); i++) await wait(100)
        await wait(500)
      }
      const note = (label) => {
        const s = ask(stateSrc)
        for (const e of f.contentWindow.__errs?.splice(0) ?? []) out.push(`after "${label}": ${e}`)
        if (s.text) out.push(`after "${label}": text ${s.text}`)
        if (s.blank && label !== 'Try again') out.push(`after "${label}": blank page`)
        return s
      }
      const round = async (trail, depth) => {
        while (done < 30) {
          const next = ask(kindsSrc).find((b) => !seen.has(`${depth}${trail}${b.id}`))
          if (!next) return
          seen.add(`${depth}${trail}${next.id}`)
          done++
          const label = trail ? `${trail} > ${next.label}` : next.label
          const before = ask(stateSrc)
          f.contentDocument.querySelector(`[data-press="${next.at}"]`)?.click()
          await wait(200)
          const now = note(label)
          if (now.dialog && !before.dialog && depth < 2) {
            await round(next.label, depth + 1)
            for (let i = 0; i < 3 && ask(stateSrc).dialog; i++) {
              const top = [...f.contentDocument.querySelectorAll('dialog[open]')].at(-1)
              top.dispatchEvent(new f.contentWindow.Event('cancel', { cancelable: true }))
              await wait(280)
            }
            if (ask(stateSrc).dialog) await load()
          } else if (depth === 0 && f.contentWindow.location.pathname !== new URL(src, location.href).pathname) await load()
          else if (depth > 0 && !now.dialog) return
        }
      }
      await round('', 0).catch((e) => out.push(`the check itself failed: ${e.message}`))
      window.found[f.name] = out
    })()
}
async function press(l, list) {
  for (let k = 0; k < list.length; k += 4) {
    const now = list.slice(k, k + 4)
    l.demo.reset()
    await l.show(now)
    await l.js(presser, String(kinds), String(state))
    for (let i = 0; i < 100 && (await l.js(() => Object.keys(window.found).length)) < now.length; i++) await sleep(500)
    const found = await l.js(() => window.found)
    for (const [n] of now) tell(n, found[n] ?? ['did not finish'])
  }
}

async function offline(l) {
  const is = (what, ok) => ok || tell('offline', [what])
  const part = () => l.demo.db.parts.find((p) => p.part_no === 3001)
  const tap = (name, text) =>
    l.js((n, t) => [...document.querySelector(`iframe[name=${n}]`).contentDocument.querySelectorAll('button')].filter((b) => b.innerText.trim().startsWith(t)).at(t === 'Done' ? 0 : -1).click(), name, text)
  const text = (name) => l.js((n) => document.querySelector(`iframe[name=${n}]`).contentDocument.body.innerText, name)
  await l.show([['parts', '/manufacturing'], ['pit', '/pit']])
  const calls = l.demo.db.pit_calls?.length ?? 0
  l.demo.down = true
  await tap('parts', 'Done')
  await tap('pit', 'Call to pit')
  await sleep(600)
  await tap('pit', 'Call 3 people')
  await sleep(1200)
  is('it says a change is waiting', /waiting to send/.test(await text('parts')) && /waiting to send/.test(await text('pit')))
  is('no "undefined" on screen', !/undefined/.test((await text('parts')) + (await text('pit'))))
  l.demo.down = false
  await l.js(() => document.querySelectorAll('iframe').forEach((f) => f.contentWindow.dispatchEvent(new f.contentWindow.Event('online'))) ?? 0)
  await sleep(4000)
  is('the part arrives', part().status === 'done')
  is('the call arrives', (l.demo.db.pit_calls?.length ?? 0) === calls + 1)
}

process.on('exit', () => kids.forEach((k) => k.kill()))
const lanes = await Promise.all(Array.from({ length: what === 'offline' ? 1 : LANES }, (_, i) => lane(i + 1)))
if (what === 'offline') await offline(lanes[0])
else await Promise.all(lanes.map((l, i) => (what === 'press' ? press : look)(l, PAGES.filter((_, k) => k % LANES === i))))
console.log(`${what === 'offline' ? 'offline' : `${PAGES.length} pages`}, ${bad ? `${bad} things to look at` : 'all clean'}`)
process.exit(bad ? 1 : 0)
