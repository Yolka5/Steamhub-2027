// The whole chain on this computer, nothing outside it: the real extension in Chrome, the real
// connector and sync code, the real database rules, a fake Onshape, and this script as Claude.
// Needs: PSQL (a psql command for a database with every migration in it), POSTGREST and DENO (paths),
// DB (its address), OUT (a folder for screenshots). Run: node extension/dock/check/check.mjs
import { spawn, execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { serve, state, DID, WID, STUDIO, ASM, VER } from './fake-onshape.mjs'
const { chromium } = createRequire('/')('playwright')
const { PSQL, POSTGREST, DENO, DB, OUT } = process.env, HERE = import.meta.dirname, DOCK = path.join(HERE, '..')
const SECRET = 'a-local-test-secret-of-at-least-32-characters', ME = '00000000-0000-4000-8000-000000000001', DANA = '00000000-0000-4000-8000-000000000002', OTHER = '00000000-0000-4000-8000-000000000003'
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url')
const jwt = (c) => { const h = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ exp: Math.floor(Date.now() / 1000) + 3600, ...c }); return h + '.' + crypto.createHmac('sha256', SECRET).update(h).digest('base64url') }
const user = jwt({ sub: ME, role: 'authenticated' }), stranger = jwt({ sub: OTHER, role: 'authenticated' }), service = jwt({ role: 'service_role' }), anon = jwt({ role: 'anon' })
const sql = (q) => execSync(`${PSQL} -X -q -t -A -v ON_ERROR_STOP=1`, { input: q }).toString().trim()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0, fail = 0
const ok = (what, x, info) => { x ? pass++ : fail++; console.log(`${x ? 'ok  ' : 'FAIL'} ${what}${x || info === undefined ? '' : '\n     ' + JSON.stringify(info).slice(0, 600)}`) }
const until = async (fn, ms = 8000) => { const t = Date.now(); for (;;) { const x = await fn(); if (x || Date.now() - t > ms) return x; await sleep(120) } }

/* ---------- Everything that has to run ---------- */
sql(`truncate cad_chats, cad_places, cad_notes, cad_tabs, onshape_links, notifications cascade; delete from parts where part_no=3012; delete from subsystems where number=3000 and name='Intake'; delete from robots where name like 'Test V%';
insert into auth.users(id,email) values('${ME}','a@test'),('${DANA}','b@test'),('${OTHER}','c@test') on conflict do nothing;
insert into profiles(id,name) values('${ME}','Yoni'),('${DANA}','Dana'),('${OTHER}','Omer') on conflict(id) do update set name=excluded.name;
delete from onshape_accounts; insert into onshape_accounts(user_id,onshape_name,onshape_id) values('${DANA}','Dana K','os-dana');
delete from vault.decrypted_secrets; insert into vault.decrypted_secrets(name,decrypted_secret) values('onshape_key_${DANA}','{"a":"x","s":"y"}');
insert into robots(id,name) values('00000000-0000-4000-8000-0000000000a1','Test V1'),('00000000-0000-4000-8000-0000000000a2','Test V2');
insert into subsystems(id,robot_id,number,name,lead_id) values('00000000-0000-4000-8000-0000000000b1','00000000-0000-4000-8000-0000000000a1',3000,'Intake','${DANA}'),('00000000-0000-4000-8000-0000000000b2','00000000-0000-4000-8000-0000000000a2',3000,'Intake','${DANA}');`)
const SUB = '00000000-0000-4000-8000-0000000000b2'
const kids = [], run = (cmd, args, env) => { const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'pipe'] }); p.stderr.on('data', (d) => process.env.LOUD && process.stderr.write(d)); kids.push(p) }
run(POSTGREST, [], { PGRST_DB_URI: DB, PGRST_DB_SCHEMAS: 'public', PGRST_DB_EXTRA_SEARCH_PATH: 'public,extensions', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: SECRET, PGRST_SERVER_PORT: '54300', PGRST_SERVER_HOST: '127.0.0.1' })
const fnEnv = { SUPABASE_URL: 'http://127.0.0.1:54400', SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service, FAKE_ONSHAPE: 'http://127.0.0.1:54500', CAD_WAIT_MS: '6000', CAD_PICKUP_MS: '3500' }
for (const [f, p] of [['mcp', '54401'], ['onshape', '54402']]) run(DENO, ['run', '-A', '--no-check', '--no-config', '--node-modules-dir=none', path.join(HERE, 'function.ts'), f, p], fnEnv)
const onshape = serve(54500), fired = []
let refuse = null
const gate = http.createServer((req, res) => {
  const parts = []; req.on('data', (x) => parts.push(x)).on('end', async () => {
    const body = Buffer.concat(parts), send = (c, o) => res.writeHead(c, { 'Content-Type': 'application/json' }).end(JSON.stringify(o))
    if (req.url.startsWith('/v1/claude_code/routines/')) { if (refuse) return send(refuse, {}); fired.push({ url: req.url, headers: req.headers, ...JSON.parse(body) }); return send(200, { claude_code_session_id: 's', claude_code_session_url: 'https://claude.ai/code/session_test' }) }
    if (req.url.startsWith('/auth/v1/user')) { const c = JSON.parse(Buffer.from(req.headers.authorization.split('.')[1], 'base64url')); return send(200, { id: c.sub, aud: 'authenticated', role: 'authenticated', email: 'x@test' }) }
    if (req.url.startsWith('/auth/v1/oauth/token')) return send(200, { access_token: user, refresh_token: 'r2', expires_in: 3600 })
    const to = req.url.startsWith('/rest/v1') ? 'http://127.0.0.1:54300' + req.url.slice(8) : req.url.startsWith('/functions/v1/onshape') ? 'http://127.0.0.1:54402' : req.url.startsWith('/functions/v1/mcp') ? 'http://127.0.0.1:54401' : null
    if (!to) return send(404, {})
    const h = { ...req.headers }; for (const k of ['host', 'connection', 'content-length', 'transfer-encoding']) delete h[k]
    try { const r = await fetch(to, { method: req.method, headers: h, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }); res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json', ...(r.headers.get('content-range') ? { 'content-range': r.headers.get('content-range') } : {}) }).end(Buffer.from(await r.arrayBuffer())) } catch (e) { send(502, { message: e.message }) }
  })
}).listen(54400, '127.0.0.1')
/** One connector tool, called the way Claude calls it. */
async function claude(name, args, token = user) {
  const r = await (await fetch('http://127.0.0.1:54400/functions/v1/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json()
  const c = r.result?.content?.[0]; if (c?.type === 'image') return { image: c.mimeType }
  if (r.result?.isError || r.error) return { error: c?.text ?? r.error?.message }
  try { return JSON.parse(c.text) } catch { return { text: c?.text } }
}
const cron = (body) => fetch('http://127.0.0.1:54402', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user}` }, body: JSON.stringify(body) }).then((r) => r.json())

let ctx
const stop = async (code) => { await ctx?.close().catch(() => {}); kids.forEach((k) => k.kill()); gate.close(); onshape.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(code ?? (fail ? 1 : 0)) }
process.on('exit', () => kids.forEach((k) => k.kill()))
process.on('unhandledRejection', (e) => { console.log('FAIL', e); fail++; stop(1) })
await until(async () => { try { return (await fetch('http://127.0.0.1:54300/robots?limit=1')).status < 500 && (await claude('whoami', {})) && (await cron({ action: 'x' })) } catch { return false } }, 30000)

/* ---------- The extension, pointed at the local servers ---------- */
const ext = fs.mkdtempSync(path.join(OUT, 'ext-'))
for (const f of fs.readdirSync(DOCK).filter((x) => /\.(js|html|json)$/.test(x))) fs.copyFileSync(path.join(DOCK, f), path.join(ext, f))
fs.writeFileSync(path.join(ext, 'config.js'), `var CONFIG={SUPABASE:'http://127.0.0.1:54400',KEY:'${anon}',CLAUDE:'http://127.0.0.1:54400',ONLY_COPIES:true}`)
const man = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'))); man.host_permissions = ['https://cad.onshape.com/*', 'http://127.0.0.1/*']; fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(man))
ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(OUT, 'profile-')), { channel: 'chromium', viewport: { width: 1280, height: 800 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] })
// The dock's shadow is closed to the page. Only this test opens it.
await ctx.route('https://cad.onshape.com/**', async (r) => { const q = r.request(), u = new URL(q.url()); const x = await fetch('http://127.0.0.1:54500' + u.pathname + u.search, { method: q.method(), headers: await q.allHeaders().then((h) => Object.fromEntries(Object.entries(h).filter(([k]) => !k.startsWith(':') && !['host', 'content-length'].includes(k)))), body: q.postData() ?? undefined }); await r.fulfill({ status: x.status, contentType: x.headers.get('content-type'), body: Buffer.from(await x.arrayBuffer()) }) })
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker')
await sleep(500); const shotTab = await ctx.newPage(); await shotTab.setContent('<body style="margin:0;background:#9fb4c7"><div style="width:120px;height:60px;margin:30px 100px;background:#5c7285">'); state.picture = (await shotTab.screenshot({ clip: { x: 0, y: 0, width: 320, height: 120 } })).toString('base64'); await shotTab.close()
const settings = await until(() => ctx.pages().find((p) => p.url().endsWith('options.html'))); ok('installing it opens the settings', !!settings); const errors = []; settings.on('pageerror', (e) => errors.push('settings: ' + e.message))
ok('settings ask to sign in', await until(async () => (await settings.locator('#sign').textContent()) === 'Sign in'))
await settings.fill('#url', 'https://api.anthropic.com/v1/claude_code/routines/trig_01TEST/fire'); await settings.fill('#token', 'nope'); await settings.click('#form button')
ok('a wrong token is refused', await until(async () => /starts with sk-ant/.test(await settings.locator('#msg').textContent())))
await settings.fill('#token', 'sk-ant-oat01-test'); await settings.click('#form button')
ok('the Claude task is saved', await until(async () => (await settings.locator('#msg').textContent()) === 'Saved'))
await sw.evaluate((t) => store.set({ client: 'c', session: { access: t, refresh: 'r', until: Date.now() - 1 } }), user)
await settings.reload(); ok('signed in, after renewing an old sign-in', await until(async () => /as Yoni/.test(await settings.locator('#who').textContent())))

const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push('page: ' + e.message)); page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()))
const cdp = await ctx.newCDPSession(page)
await page.goto(`https://cad.onshape.com/documents/${DID}/w/${WID}/e/${STUDIO}`)
/** Runs in the dock itself, which a page can't see into. */
const worlds = []; cdp.on('Runtime.executionContextCreated', (e) => worlds.push(e.context)); await cdp.send('Runtime.enable')
const dock = async (code) => { const w = worlds.findLast((x) => x.origin.startsWith('chrome-extension://')); const r = await cdp.send('Runtime.evaluate', { contextId: w.id, expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value }
const text = (id) => dock(`return $('${id}').hasAttribute('data-on') ? $('${id}').innerText : ''`)
const click = (sel) => dock(`const b=root.querySelector(${JSON.stringify(sel)}); if(!b) return false; b.click(); return true`)
const picture = (name) => sleep(700).then(() => page.screenshot({ path: path.join(OUT, name + '.png') }))
const type = async (t) => { if (!(await text('prompt'))) await click('#b-ask'); await dock(`$('ask').focus()`); await page.keyboard.type(t); await page.keyboard.press('Enter') }
const job = (q = '') => { const r = sql(`select row_to_json(j) from cad_jobs j ${q} order by created_at desc limit 1`); return r ? JSON.parse(r) : null }
const dia = () => state.features[0].constraints[0].parameters[0].expression

ok('the dock is on the page', await until(() => dock(`return !host.hidden && !!$('b-ask')`)))
ok('Steamhub knows the document is open', await until(() => sql(`select place->>'doc' from cad_tabs`) === 'Intake copy'))
ok('it knows who is signed in to Onshape', await until(() => sql(`select place->>'person_name' from cad_tabs`) === 'Dana', 40000) || sql(`select place from cad_tabs`), sql(`select place from cad_tabs`))

/* ---------- One change, from the request to Undo ---------- */
await click('#b-select'); await page.evaluate(() => { picked = [{ type: 'edge', name: 'Edge of Holes', selectionId: 's1', entityMetaData: { deterministicId: 'JHe' }, getType: () => 'EDGE' }] })
ok('a pick in Onshape shows as a chip', await until(async () => /Edge of Holes/.test(await text('prompt'))))
await picture('1-picked')
await type('Make the hole 5.5 mm sx')
ok("typing doesn't reach Onshape's shortcuts", (await page.evaluate(() => keys.length)) === 0, await page.evaluate(() => keys))
ok('Claude is started once, with the right headers', await until(() => fired.length === 1) && fired[0].headers.authorization === 'Bearer sk-ant-oat01-test' && !!fired[0].headers['anthropic-version'], fired)
const j1 = job(); ok('the request is saved with the pick and the person', j1?.person_name === 'Dana' && j1.picked[0].deterministicId === 'JHe', j1)
ok('it shows as started right away', /Starting Claude/.test(await text('card')), await text('card')); await picture('2-working')
let b = await claude('cad_start', { job: j1.id })
ok('Claude gets the request', /5.5 mm/.test(b.request) && /know which subsystem/.test(b.subsystem), b)
ok('a second chat cannot take the same job', /already has/.test((await claude('cad_start', { job: j1.id })).error))
ok("another person can't read it", /No job/.test((await claude('cad_look', { job: j1.id, op: 'features' }, stranger)).error))
ok('Claude saves where the document belongs', /folder/.test((await claude('cad_place', { job: j1.id, subsystem: '3000', robot: 'V2' })).for))
let r = await claude('cad_look', { job: j1.id, op: 'features', say: 'Reading the features' })
ok('Claude sees features with their sizes', r.result?.[0]?.sizes?.['dia.length'] === '5 mm', r)
r = await claude('cad_look', { job: j1.id, op: 'about', ids: ['JHe'] }); ok('Claude can measure what was picked', r.result?.[0]?.diameter === 5, r)
ok('Claude can see a picture', (await claude('cad_look', { job: j1.id, op: 'picture' })).image === 'image/png')
r = await claude('cad_edit', { job: j1.id, op: 'set', feature: 'Fsketch', values: { 'dia.length': '5.5 mm' }, say: 'Making the hole 5.5 mm' })
ok('the size changes in Onshape', dia() === '5.5 mm' && !!r.call, r)
r = await claude('cad_edit', { job: j1.id, op: 'chamfer', ids: ['JHe'], size: 9, say: 'Too big on purpose' })
ok('an edit that breaks something is taken back', /taken back/.test(r.error) && state.features.length === 2, r)
const asked = claude('cad_ask', { job: j1.id, question: 'The screw head is 10 mm. Countersink it too?', options: ['Yes', 'No'] })
ok('the question shows in the dock', await until(async () => /Countersink it too/.test(await text('card')))); await picture('3-question')
await click('#card [data-a=o0]'); r = await asked; ok('the answer gets back to Claude', /Yes/.test(r.answer), r)
r = await claude('cad_edit', { job: j1.id, op: 'chamfer', ids: ['JHe'], size: 2.25, name: 'countersink', say: 'Adding the countersink' })
ok('the countersink is added and named', state.features[2]?.name === 'Claude: countersink', r)
ok('a reason is saved', (await claude('cad_remember', { job: j1.id, question: 'Why 5.5 and not 5?', reason: 'The insert needs it', feature: 'Holes', feature_id: 'Fsketch' })).under === 'Test V2, 3000 Intake')
await claude('cad_done', { job: j1.id, summary: 'Hole 5 to 5.5 mm, with a 10 mm countersink.' })
ok('the result shows with before and after', await until(() => dock(`return !!$('card').querySelector('.cmp img')`)), await text('card')); await picture('4-done')
await click('#card [data-a=undo]')
ok('Undo takes everything back', await until(() => dia() === '5 mm' && state.features.length === 2 && job().status === 'undone'), [dia(), state.features.length, job().status])
await click('#card [data-a=redo]'); ok('and it can be brought back', await until(() => dia() === '5.5 mm' && state.features.length === 3 && job().status === 'kept'), [dia(), state.features.map((f) => f.name), job().status])

/* ---------- The same chat, and the reasons ---------- */
const wait = claude('cad_next', { chat: j1.chat_id }); await sleep(400)
await type('Check my holes'); r = await wait
ok('the next request goes to the waiting chat, without a new one', /Check my holes/.test(r.request) && fired.length === 1, [r, fired.length])
ok('Claude knows the subsystem, the reason and its past edits', r.subsystem?.number === 3000 && /insert/.test(r.saved_answers?.[0]?.reason) && !r.saved_answers[0].changed && r.your_earlier_edits.length === 2, r)
await claude('cad_edit', { job: r.job, op: 'set', feature: 'Fsketch', values: { 'dia.length': '6 mm' }, say: 'x' })
state.features[0].constraints[0].parameters[0].expression = '7 mm'; state.mv++ // Someone else, by hand
await claude('cad_done', { job: r.job, summary: 'Hole 6 mm.' }); await until(async () => /Hole 6 mm/.test(await text('card')))
await click('#card [data-a=undo]'); ok("Undo doesn't silently erase someone's later change", await until(async () => /Someone changed/.test(await text('card'))) && dia() === '7 mm')
await picture('5-conflict'); await click('#card .oops .try'); ok('unless they say so', await until(() => dia() === '5.5 mm'), dia())
const st = claude('cad_next', { chat: j1.chat_id }); await sleep(300); await type('Another one'); r = await st
ok('nothing marked changed after going back', !r.saved_answers[0].changed, r.saved_answers)
await until(async () => /Another one/.test(await text('card'))); await click('#card [data-a=stop]'); await until(() => job().status === 'stopped')
ok('Stop really stops Claude', /pressed Stop/.test((await claude('cad_edit', { job: r.job, op: 'set', feature: 'Fsketch', values: { 'dia.length': '9 mm' }, say: 'x' })).error) && dia() === '5.5 mm')

/* ---------- From the Claude app, versions, assembly ---------- */
r = await claude('cad_start', { request: 'Name my versions' }); ok('a request can start in the Claude app', r.document === '«Intake copy»', r)
const rows = claude('cad_ask', { job: r.job, question: 'These names?', options: ['Rename'], rows: [{ id: VER, was: 'V2', name: 'Intake, wider plate', description: 'Hole to 5.5' }] })
await until(async () => /These names/.test(await text('card'))); await picture('6-versions')
await dock(`root.querySelector('[data-r="0"][data-c="name"]').value='Wider plate'`); await click('#card [data-a=o0]')
const named = await rows; ok('names can be fixed before saying yes', named.rows?.[0]?.name === 'Wider plate', named)
await claude('cad_edit', { job: r.job, op: 'rename_version', version: VER, name: 'Wider plate', description: 'Hole to 5.5', say: 'Renaming' }); ok('the version is renamed', state.versions[0].name === 'Wider plate')
let e2 = await claude('cad_edit', { job: r.job, op: 'insert', tab: ASM, document: DID, version: VER, from_tab: STUDIO, part: 'P', say: 'Adding a bolt' })
ok('a part goes into the assembly', state.instances.length === 2, e2); await claude('cad_undo', { job: r.job, edit: e2.call }); ok('and Claude can take it out', state.instances.length === 1)
e2 = await claude('cad_edit', { job: r.job, op: 'remove', feature: 'Fext', say: 'x' }); ok("someone's feature is turned off, not deleted", state.features.find((f) => f.featureId === 'Fext')?.suppressed === true, e2); await claude('cad_undo', { job: r.job, edit: e2.call })
state.name = 'Intake'; r = { ...r, e: await claude('cad_edit', { job: r.job, op: 'fillet', ids: ['JHe'], size: 1, say: 'x' }) }; ok('a document without "copy" in its name is refused', /copy/.test(r.e.error), r.e); state.name = 'Intake copy'
await claude('cad_done', { job: r.job, summary: 'Renamed.' })

/* ---------- A released part that changes ---------- */
sql(`insert into parts(id,subsystem_id,part_no,sig,name,qty,machine,material,status) values('00000000-0000-4000-8000-0000000000c1','${SUB}',3012,'s','Side plate',1,'CNC','Aluminum 6061','todo'); insert into onshape_links(subsystem_id,did,wid,eid) values('${SUB}','${DID}','${WID}','${ASM}');`)
const part = () => JSON.parse(sql(`select row_to_json(p) from parts p where part_no=3012`)), bells = () => Number(sql(`select count(*) from notifications where kind='cad_changed'`)), people = Number(sql(`select count(*) from profiles where not coalesce(banned,false)`))
await cron({ action: 'opened', did: DID }); sql(`update parts set released_at=now() where part_no=3012`)
let s = await cron({ action: 'released', subsystem_id: SUB }); ok('releasing writes the shape down, even if nothing moved since the last sync', !!part().cad_print?.base, [s, part().cad_print])
state.dragged = 0.4; state.mv++; await cron({ action: 'opened', did: DID, edited: true }); ok('dragging it is not a change', !part().cad_changed_at && bells() === 0, part().cad_change)
state.features[0].constraints[1].parameters[0].expression = '25 mm'; state.mv++; await cron({ action: 'opened', did: DID, edited: true })
ok('moving a hole is', /moved or changed/.test(part().cad_change), part().cad_change); ok('everyone hears about it', bells() === people && people >= 3, [bells(), people]); console.log('     ' + sql(`select text from notifications where kind='cad_changed' limit 1`))
await cron({ action: 'opened', did: DID, edited: true }); ok('but only once', bells() === people)
let stopped = ''; try { sql(`update parts set status='doing' where part_no=3012`) } catch (e) { stopped = e.message } ok('nobody can start making it', /out of date/.test(stopped), stopped)
ok("Claude is told it's out of date", /old drawing/.test((await claude('get_part', { part: '3012' })).out_of_date ?? ''))
state.features[0].constraints[1].parameters[0].expression = '20 mm'; state.mv++; await cron({ action: 'opened', did: DID, edited: true }); ok('changing it back clears it', !part().cad_changed_at)
state.features[0].constraints[0].parameters[0].expression = '5.6 mm'; state.mv++; await cron({ action: 'opened', did: DID, edited: true }); ok('0.1 mm on one hole is noticed', /volume went down/.test(part().cad_change), part().cad_change)
sql(`update parts set sig='s2' where part_no=3012`); ok('a new STEP settles it', !part().cad_changed_at); sql(`update parts set status='doing' where part_no=3012; update parts set status='todo' where part_no=3012`)
await cron({ action: 'released', subsystem_id: SUB }); state.material = 'Steel'; state.mv++; await cron({ action: 'opened', did: DID, edited: true }); ok('another material is noticed', /material is now Steel/.test(part().cad_change), part().cad_change)
r = await claude('cad_start', { request: 'Change the released one' }); ok('Claude is stopped at released parts until someone says yes', /3012/.test((await claude('cad_edit', { job: r.job, op: 'set', feature: 'Fsketch', values: { 'dia.length': '8 mm' }, say: 'x' })).error) && r.released_parts?.length === 1); await claude('cad_done', { job: r.job, summary: 'Nothing changed.' })

/* ---------- When things go wrong ---------- */
await sleep(1500); await click('#card [data-a=keep]'); await click('#b-new'); refuse = 401; await type('With a dead token'); ok('a refused token is explained', await until(async () => /Paste a new one/.test(await text('card'))), await text('card')); await picture('7-error'); refuse = null
await click('#card [data-a=retry]'); ok('and Try again works', await until(() => fired.length === 2), fired.length); await click('#card [data-a=stop]')
r = await claude('cad_start', { request: 'The tab closes' }); await page.goto('about:blank'); await sleep(300); ok('a closed tab is reported, and nothing runs later', /didn't answer/.test((await claude('cad_look', { job: r.job, op: 'features' })).error) && sql(`select count(*) from cad_calls where status='waiting'`) === '0')
ok('no errors in the browser', !errors.filter((e) => !/status of 40[34]/.test(e)).length, errors)
await stop()
