// onshape.js alone against the stand-in Onshape: node extension/dock/check/onshape.mjs
// Counts how often it reads the feature list, because the real one allows about 100 a day.
import fs from 'node:fs'
import path from 'node:path'
import { serve, state, DID, WID, STUDIO } from './fake-onshape.mjs'
const server = serve(54511)
const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'onshape.js'), 'utf8')
let limit = Infinity, reads = 0, pass = 0, fail = 0
const LIST = `/e/${STUDIO}/features`
globalThis.location = { origin: 'http://127.0.0.1:54511', pathname: `/documents/${DID}/w/${WID}/e/${STUDIO}` }
globalThis.document = { cookie: 'XSRF-TOKEN=xsrf-test' }
globalThis.CONFIG = { ONLY_COPIES: true }
const real = fetch
globalThis.fetch = (url, o) => {
  if (o.method === 'GET' && String(url).endsWith(LIST) && ++reads > limit) return Promise.resolve(new Response('{"message":"Too many requests."}', { status: 429, headers: { 'retry-after': '84467' } }))
  return real(url, o)
}
const O = new Function(src + '\nreturn Onshape')()
const ok = (what, x, info) => { x ? pass++ : fail++; console.log(`${x ? 'ok  ' : 'FAIL'} ${what}${x ? '' : ' ' + JSON.stringify(info)}`) }
const said = (p) => p.then(() => null, (e) => e.message)
const now = () => JSON.stringify(state.features, (k, v) => (k === 'nodeId' ? undefined : v))
const start = now(), hole = () => state.features[0].constraints[0].parameters[0].expression
const count = async (fn) => { const n = reads; const r = await fn(); return [reads - n, r] }

let [n] = await count(async () => { await O.look('features'); await O.look('features'); await O.look('feature', { feature: 'Fsketch' }) })
ok('looking three times reads once', n === 1, n)
let e; [n, e] = await count(() => O.edit('set', { feature: 'Fsketch', values: { 'dia.length': '5.5 mm' } }))
ok('an edit reads once more', n === 1 && hole() === '5.5 mm', [n, hole()])
let redo; [n, redo] = await count(() => O.revert(e.undo))
ok('undo is exact', now() === start && n <= 1, n)
await O.revert(redo); ok('and can be brought back', hole() === '5.5 mm', hole())
await O.revert(e.undo); ok('and undone again', now() === start)
state.features[0].constraints[1].parameters[0].expression = '21 mm'; state.mv++
ok("someone else's change is seen", (await O.look('features'))[0].sizes['pos.length'] === '21 mm')
state.features[0].constraints[1].parameters[0].expression = '20 mm'; state.mv++
const a = await O.edit('set', { feature: 'Fsketch', values: { 'dia.length': '6 mm' } })
state.features[0].constraints[1].parameters[0].expression = '22 mm'; state.mv++
ok('undo refuses to take back what someone else did', /Someone changed/.test(await said(O.revert(a.undo))))
state.features[0].constraints[1].parameters[0].expression = '20 mm'; state.mv++; await O.revert(a.undo)
ok('a chamfer that fails is taken back', /taken back/.test(await said(O.edit('chamfer', { ids: ['JHe'], size: 9 }))) && now() === start, now())
const c = await O.edit('chamfer', { ids: ['JHe'], size: 0.5 }); await O.revert(c.undo); ok('a good chamfer goes in and out', now() === start)

await O.look('features'); limit = reads
const m1 = await said(O.edit('set', { feature: 'Fsketch', values: { 'dia.length': '5.5 mm' } }))
ok('the limit in the middle of a size change: taken back, and it says for how long', now() === start && /23 hours/.test(m1), m1)
limit = Infinity; await O.look('features'); limit = reads
const m2 = await said(O.edit('chamfer', { ids: ['JHe'], size: 0.5 }))
ok('the limit in the middle of a chamfer: taken back', now() === start && /taken back/.test(m2), m2)
state.name = 'Robot 2027'; ok("a document that isn't a copy is refused", /only changes documents/.test(await said(O.edit('chamfer', { ids: ['JHe'], size: 0.5 }))) && now() === start)
console.log(`${pass} ok, ${fail} failed`); server.close(); process.exit(fail ? 1 : 0)
