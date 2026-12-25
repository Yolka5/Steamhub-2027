// onshape.js alone against the stand-in Onshape: node extension/dock/check/onshape.mjs
// Counts how often it reads the feature list, because the real one allows about 100 a day.
import fs from 'node:fs'
import path from 'node:path'
import { serve, state, bad, loose, DID, WID, STUDIO, ASM } from './fake-onshape.mjs'
const server = serve(54511)
const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'onshape.js'), 'utf8')
let limit = Infinity, reads = 0, pass = 0, fail = 0
const LIST = `/e/${STUDIO}/features`
globalThis.location = { origin: 'http://127.0.0.1:54511', pathname: `/documents/${DID}/w/${WID}/e/${STUDIO}` }
globalThis.document = { cookie: 'XSRF-TOKEN=xsrf-test' }
globalThis.CONFIG = { ONLY_COPIES: true, CHANGES: true }
// The page: off at first, then it answers like Onshape's page, with outside references left blank.
const page = new EventTarget(); let pageOn = false, warn = null, lag = 0
for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) globalThis[k] = page[k].bind(page)
page.addEventListener('steamhub-dock-features', () => {
  if (!pageOn) return
  const features = structuredClone(state.features)
  for (const f of features) for (const c of f.constraints || []) for (const p of c.parameters) for (const q of p.queries || []) q.deterministicIds = []
  const errors = features.filter((f) => f.featureType === 'chamfer' && parseFloat(f.parameters.find((p) => p.parameterId === 'width').expression) > 3).map((f) => ({ id: f.featureId, type: 3, text: 'failed' }))
  if (warn) errors.push({ id: warn, type: 2, text: 'Some external references are missing.' })
  dispatchEvent(new CustomEvent('steamhub-dock-feature-list', { detail: JSON.stringify({ at: 'mv' + (lag-- > 0 ? 'old' : state.mv), path: location.pathname, features, errors }) }))
})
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
{ const was = state.features[0].name, again = async (n) => { const x = await O.edit('set', { feature: 'Fsketch', values: { 'dia.length': '6 mm' } }); state.features[0].name = n; state.mv++; const m = await said(O.revert(x.undo)); const r = [m, state.features[0].name]; state.features[0].name = was; state.mv++; return r }
  const x = await again('Fastened 10'), y = await again('Motor hole')
  ok("a name Onshape gave doesn't stop undo and goes back", !/Someone/.test(x[0]) && x[1] === was, x)
  ok("a name a person gave doesn't stop undo and stays", !/Someone/.test(y[0]) && y[1] === 'Motor hole', y) }
ok('a chamfer that fails is taken back', /taken back/.test(await said(O.edit('chamfer', { ids: ['JHe'], size: 9 }))) && now() === start, now())
const c = await O.edit('chamfer', { ids: ['JHe'], size: 0.5 }); await O.revert(c.undo); ok('a good chamfer goes in and out', now() === start)
{ // A sketch, a cut that uses it, and changes to both. Everything added again gets a new id.
  const s = await O.edit('add', { name: 'pocket', definition: { ...structuredClone(state.features[0]), featureId: undefined, name: 'pocket' } }), sid = s.result.id
  const x = await O.edit('add', { name: 'cut', definition: { btType: 'BTMFeature-134', featureType: 'extrude', name: 'cut', suppressed: false, parameters: [{ btType: 'BTMParameterQueryList-148', parameterId: 'entities', queries: [{ btType: 'BTMIndividualSketchRegionQuery-140', featureId: sid }] }, { btType: 'BTMParameterQuantity-147', parameterId: 'depth', expression: '5 mm', nodeId: 'z' }] } })
  const y = await O.edit('set', { feature: sid, values: { 'dia.length': '6 mm' } }), z = await O.edit('set', { feature: x.result.id, values: { depth: '3 mm' } })
  const full = () => state.features.slice(2).map((f) => f.name + ' ' + (f.constraints?.[0].parameters[0].expression || f.parameters[1].expression)).join() + state.features.filter(bad).length, was = full()
  const R = (l) => O.revertAll(l).then((k) => k.records)
  ok('undo that would break a later feature is stopped', /would break "Claude: cut"/.test(await said(O.revertAll([y.undo, s.undo]))) && full() === was, full())
  let r = await R([z, y, x, s].map((k) => k.undo)); ok('a job of four steps comes off', now() === start)
  r = await R(r.reverse()); ok('and comes back whole, with new ids', full() === was, full())
  r = await R(r.reverse()); ok('and off again', now() === start)
  r = await R(r.reverse()); ok('and on again', full() === was, full())
  const mid = state.features.at(-2).constraints[0].parameters[0]; mid.expression = '9 mm'; state.mv++
  const off = [...r].reverse(), err = await R(off).then(() => null, (e) => e)
  ok('someone else changed a step in the middle: it all stays', /Someone changed/.test(err?.message) && state.features.length === 4 && full().includes('9 mm') && full().includes('3 mm'), [err?.message, full()])
  mid.expression = '6 mm'; state.features.at(-2).constraints[0].parameters[0].expression = '6 mm'; state.mv++
  // A step that can't come back takes the ones before it off again.
  r = await R(off); r.reverse(); r[1].feature.parameters[0].queries[0].featureId = 'Fgone'
  ok("a step that can't come back leaves nothing behind", /doesn't work any more/.test(await said(O.revertAll(r))) && now() === start, now())
}
{ // Something that was there moves onto a new thing Claude made, like a mate onto a new connector.
  const sketch = (name) => O.edit('add', { name, definition: { ...structuredClone(state.features[0]), featureId: undefined, name } })
  const A = await sketch('a'), use = (id) => [{ btType: 'BTMParameterQueryList-148', parameterId: 'entities', queries: [{ btType: 'BTMIndividualSketchRegionQuery-140', featureId: id }] }]
  const cut = await O.edit('add', { name: 'cut', definition: { btType: 'BTMFeature-134', featureType: 'extrude', name: 'cut', suppressed: false, parameters: use(A.result.id) } })
  const B = await sketch('b'), one = await O.edit('chamfer', { ids: ['JHe'], size: 0.5 })
  const f = structuredClone(state.features.find((x) => x.featureId === cut.result.id)); f.parameters = use(B.result.id)
  const m = await O.edit('replace', { definition: f }), full = () => state.features.map((x) => x.name + (x.suppressed ? ' off' : '')).join() + state.features.filter(bad).length, on = full()
  const uses = () => state.features.find((x) => x.featureId === cut.result.id).parameters[0].queries[0].featureId
  let r = (await O.revertAll([m.undo, B.undo])).records
  ok('a mate moved onto a new connector goes back', uses() === A.result.id && !full().includes('Claude: b') && full().endsWith('0'), full())
  r = (await O.revertAll(r.reverse())).records
  ok('and onto it again', !full().includes('off') && full().endsWith('0') && state.features.find((x) => x.featureId === uses())?.name === 'Claude: b', full())
  const later = await O.edit('chamfer', { ids: ['JHe'], size: 0.4 }), g = structuredClone(state.features.find((x) => x.featureId === later.result.id)); g.parameters[0].queries = [{ btType: 'BTMIndividualSketchRegionQuery-140', featureId: uses() }]
  const h = await O.edit('replace', { definition: g }), before = full(), to = uses()
  ok('unless something later uses it too: all of it stays', /would break/.test(await said(O.revertAll([...r].reverse()))) && full() === before && uses() === to, full())
  await O.revert(h.undo); await O.revertAll([...r].reverse()); await O.revertAll([later, one, cut, A].map((k) => k.undo)); ok('and the document is clean', now() === start, now())
}
{ // Where parts are, one of them turned around.
  state.instances.push({ ...state.instances[0], id: 'turned', name: 'Side plate <2>' }); state.mv++
  const r = await O.look('positions', { tab: ASM, name: 'side PLATE' }); state.instances.pop(); state.mv++
  ok('positions need a name, scripts a Part Studio', /piece of the part name/.test(await said(O.look('positions', { tab: ASM }))) && /Part Studio/.test(await said(O.look('script', { tab: ASM, script: 'x' }))))
  ok('positions of parts, turned ones too', JSON.stringify([r.parts[0].x, r.parts[0].z, r.parts[1].x, r.parts[1].z, r.parts[1].own_z_points]) === '[[0,100],[0,5],[-90,10],[15,20],[0,0,-1]]', r.parts)
}
{ // Onshape breaks a mate with a connector inside when it's changed, even with the same values.
  const F = () => state.mates.find((m) => m.featureId === 'Mfast'), z = () => F().parameters[1].expression, fine = () => !state.mates.some(loose), many = () => state.mates.length
  const e1 = await O.edit('set', { tab: ASM, feature: 'Mfast', values: { mateOffsetDistanceZ: '5 mm' } })
  ok('a mate with a connector inside can be changed', z() === '5 mm' && fine() && many() === 2 && /point of Fastened 1/.test(e1.result.note), [z(), many(), e1.result])
  const e2 = await O.edit('set', { tab: ASM, feature: 'Mfast', values: { mateOffsetDistanceZ: '7 mm' } })
  ok('and again, without another connector', z() === '7 mm' && fine() && many() === 2)
  let r = (await O.revertAll([e2.undo, e1.undo])).records; ok('undo works on a mate', z() === '0 mm' && fine(), z())
  r = (await O.revertAll(r.reverse())).records; ok('and bring back', z() === '7 mm' && fine(), z())
  await O.revertAll(r.reverse())
  // A new mate of Claude's, with its connector inside, turned into something that fails.
  const a = await O.edit('add', { tab: ASM, definition: { ...structuredClone(state.mates[0]), featureId: undefined, name: 'Nut', mateConnectors: [{ ...structuredClone(state.mates[1]), featureId: 'Mmine', implicit: true }], parameters: [{ ...structuredClone(F().parameters[0]), queries: [{ btType: 'BTMFeatureQueryWithOccurrence-157', path: [], featureId: 'Mmine' }] }, structuredClone(F().parameters[1])] } })
  const id = a.result.id, bad = structuredClone(state.mates.find((m) => m.featureId === id)); bad.mateConnectors = []; bad.parameters[0].queries[0].featureId = 'Mgone'
  ok('a change that breaks a mate is really taken back', /taken back/.test(await said(O.edit('replace', { tab: ASM, definition: bad }))) && fine(), state.mates.filter(loose).map((m) => m.name))
  { // A mate on an edge: 1 mm needs the sharp edge, 2 mm the chamfered one, like Replicate 3 on 25 Dec.
    const sharp = () => !state.features.some((f) => f.featureType === 'chamfer' && !f.suppressed), set = (v) => O.edit('set', { tab: ASM, feature: 'Mfast', values: { mateOffsetDistanceZ: v } })
    const base = z(), m0 = many(); await set('1 mm')
    state.crash = (f) => { const v = f.parameters?.find((p) => p.parameterId === 'mateOffsetDistanceZ')?.expression; return v === '1 mm' ? !sharp() : v === '2 mm' ? sharp() : false }
    const c = await O.edit('chamfer', { ids: ['JHe'], size: 1 }), m = await set('2 mm')
    let q = (await O.revertAll([m.undo, c.undo])).records; ok('a step Onshape crashes on waits for the others', z() === '1 mm' && sharp() && fine(), z())
    q = (await O.revertAll([...q].reverse())).records; ok('and bring back too', z() === '2 mm' && !sharp() && fine(), z())
    state.mates[0].parameters[1].expression = '2 mm'
    const cid = () => state.features.find((f) => f.featureType === 'chamfer')?.featureId, had = cid(); const crash = state.crash; state.crash = (f) => crash(f) || f.parameters?.[1]?.expression === '1 mm'
    const e = await O.revertAll([...q].reverse()).catch((x) => x), err = e.message; ok('when it never works, all of it stays', /error of its own/.test(err) && z() === '2 mm' && !sharp() && fine() && cid() === had, [err, z(), had, cid()])
    state.crash = crash; await O.revertAll(e.records || [...q].reverse()); state.crash = null
    { // The same, when what fails is the connector inside the old mate.
      const at = F().parameters[0].queries[0].featureId, d = { ...structuredClone(F()), mateConnectors: [{ ...structuredClone(state.mates.find((m) => m.featureId === at)), featureId: 'Mold', implicit: true, isHidden: true }] }; d.parameters[0].queries[0].featureId = 'Mold'
      state.offFails = true; state.noPoint = (f) => f.featureType === 'mateConnector' && !sharp()
      const c2 = await O.edit('chamfer', { ids: ['JHe'], size: 1 }), l2 = await set('3 mm'), n0 = many()
      const rec = (await O.revertAll([{ ...l2.undo, feature: d }, c2.undo])).records, was = !!state.mates.find((m) => m.featureId === at).suppressed; state.noPoint = null
      ok('a connector on a missing edge waits too', z() === '1 mm' && sharp() && fine() && many() === n0 + 1, [z(), many(), n0])
      const old = () => state.mates.find((m) => m.featureId === at).suppressed, k2 = (await O.revertAll([...rec].reverse())).records, on = !old() && z() === '3 mm' && fine()
      await O.revertAll([...k2].reverse()); ok('a helper connector goes off when nothing uses it, and on again', was && on && old() && z() === '1 mm' && fine() && many() === n0 + 1, [was, on, old(), z(), many() - n0])
      const p = state.mates.pop(); F().parameters[0].queries[0].featureId = at; state.mv++; if (!/^Claude: point/.test(p.name)) throw new Error('not the point: ' + p.name) }
    await set(base); ok('and nothing is left behind', z() === base && many() === m0, [z(), many(), m0]) }
  { // The reference itself goes blank when its edge is gone. It has to come back from before the chamfer.
    const edge = () => F().parameters[0].queries[1]?.deterministicIds[0], start = structuredClone(state.mates)
    F().parameters[0].queries.push({ btType: 'BTMIndividualQueryWithOccurrence-811', path: ['i1'], deterministicIds: ['sharp'], nodeId: 'nq' }); state.mv++
    const c = await O.edit('chamfer', { ids: ['JHe'], size: 1 }), d = structuredClone(F()); d.parameters[0].queries[1].deterministicIds = ['worn']
    ok('a part change says which mates it broke', c.result.now_failing_in_assembly?.[0] === 'Intake: Fastened 1', c.result)
    const m = await O.edit('replace', { tab: ASM, definition: d }); ok('a blank reference is saved from before', edge() === 'worn' && JSON.stringify(m.undo).includes('sharp'), edge())
    let q = (await O.revertAll([m.undo, c.undo])).records; ok('undo puts the old edge back', edge() === 'sharp' && !state.features.some((f) => f.featureType === 'chamfer'), edge())
    q = (await O.revertAll([...q].reverse())).records; ok('bring back the new one', edge() === 'worn' && state.features.some((f) => f.featureType === 'chamfer'), edge())
    await O.revertAll([...q].reverse()); ok('and undo again', edge() === 'sharp', edge())
    state.mates = start; state.mv++ }
  const w = many(); r = (await O.revertAll([a.undo])).records; ok('a mate Claude made comes off', many() === w - 1 && fine())
  await O.revertAll(r); ok('and back on', many() === w && fine())
}

await O.look('features'); limit = reads
const m1 = await said(O.edit('set', { feature: 'Fsketch', values: { 'dia.length': '5.5 mm' } }))
ok('the limit in the middle of a size change: taken back, and it says for how long', now() === start && /23 hours/.test(m1), m1)
limit = Infinity; await O.look('features'); limit = reads
const m2 = await said(O.edit('chamfer', { ids: ['JHe'], size: 0.5 }))
ok('the limit in the middle of a chamfer: taken back', now() === start && /taken back/.test(m2), m2)
state.name = 'Robot 2027'; ok("a document that isn't a copy is refused", /only changes documents/.test(await said(O.edit('chamfer', { ids: ['JHe'], size: 0.5 }))) && now() === start)

/* ---------- With the page answering ---------- */
state.name = 'Intake copy'; limit = Infinity; pageOn = true
const outside = { btType: 'BTMParameterQueryList-148', parameterId: 'externalFirst', queries: [{ btType: 'BTMIndividualQuery-138', nodeId: 'q1', deterministicIds: ['IB'] }] }
state.features[0].constraints[1].parameters.push(outside); state.mv++
const whole = now(), ref = () => state.features[0].constraints[1].parameters[1].queries[0].deterministicIds?.[0]
;[n] = await count(() => O.look('features')); ok('looking reads nothing from the API', n === 0, n)
;[n, e] = await count(() => O.edit('set', { feature: 'Fext', values: { depth: '4 mm' } })); ok('an extrude edit reads nothing', n === 0, n)
;[n] = await count(() => O.revert(e.undo)); ok('nor does its undo, and it is exact', n === 0 && now() === whole, n)
;[n, e] = await count(() => O.edit('set', { feature: 'Fsketch', values: { 'dia.length': '5.5 mm' } }))
ok('a sketch with outside references reads once, and keeps them', n === 1 && ref() === 'IB' && hole() === '5.5 mm', [n, ref(), hole()])
;[n] = await count(async () => { await O.revert(e.undo); for (let i = 1; i < 6; i++) { const x = await O.edit('set', { feature: 'Fsketch', values: { 'dia.length': `${5 + i / 10} mm` } }); await O.revert(x.undo) } })
ok('after that, five more edits and undos read nothing', n === 0 && now() === whole, [n, ref()])
state.features[0].constraints[1].parameters[0].expression = '25 mm'; state.mv++
;[n, e] = await count(() => O.edit('set', { feature: 'Fsketch', values: { 'dia.length': '6 mm' } }))
ok('also after someone moved the hole by hand', n === 0 && ref() === 'IB' && state.features[0].constraints[1].parameters[0].expression === '25 mm', n)
state.features[0].constraints[1].parameters[0].expression = '26 mm'; state.mv++
ok('undo still sees that someone changed it', /Someone changed/.test(await said(O.revert(e.undo))))
state.features[0].constraints[1].parameters[0].expression = '25 mm'; state.mv++; await O.revert(e.undo)
const base2 = now()
ok('a failing chamfer is taken back', /taken back/.test(await said(O.edit('chamfer', { ids: ['JHe'], size: 9 }))) && now() === base2)
{ const send = O.edit('set', { feature: 'Fsketch', values: { 'dia.length': '7 mm' } }); setTimeout(() => { warn = 'Fsketch' }, 60); const m = await said(send); warn = null
  ok('a new warning on what was changed: taken back', /taken back/.test(m) && now() === base2, m) }
ok('a size below 0 is refused', /above 0/.test(await said(O.edit('set', { feature: 'Fsketch', values: { 'dia.length': '-5 mm' } })) ?? ''))
; [n] = await count(() => O.look('feature', { feature: 'Fsketch' })); ok('looking at a sketch never needs the limited read', n === 0, n)
lag = 3; [n] = await count(() => O.look('feature', { feature: 'Fext' })); state.mv++; lag = 3; const [n2] = await count(() => O.look('features')); ok('waits for a page that is a moment behind', n === 0 && n2 === 0, [n, n2])
{ const [n4] = await count(async () => { const a = await O.edit('add', { name: 'new', definition: { ...structuredClone(state.features[0]), featureId: undefined, name: 'new' } })
  const id = a.result.id, b = await O.edit('set', { feature: id, values: { 'dia.length': '6.5 mm' } }); ok('changing a sketch it just made keeps its references', state.features.find((f) => f.featureId === id).constraints[1].parameters[1].queries[0].deterministicIds?.[0] === 'IB'); await O.revert(b.undo); await O.revert(a.undo) })
  ok('and needs no limited read', n4 === 0, n4) }
limit = 0; const fsk = state.features[0]; fsk.constraints.push({ entityId: 'new', nodeId: 'n99', parameters: [structuredClone(outside)] }); state.mv++; const before3 = now()
const m3 = await said(O.edit('set', { feature: 'Fsketch', values: { 'dia.length': '8 mm' } }))
ok('a reference it has never seen, with the limit used up: nothing is touched', /23 hours/.test(m3) && now() === before3 && O.reads().until > Date.now(), m3)
const back4 = await O.revert({ t: 'remove', eid: O.here().eid, id: 'Fsketch' })
ok('undo takes a new sketch away even with the limit used up', back4 === null && !state.features.some((f) => f.featureId === 'Fsketch'), back4)
// A screw and a spacer, copied together 3 times by a replicate.
state.instances = [{ id: 'S0', name: 'Screw <1>', type: 'Part' }, { id: 'P0', name: 'Spacer <1>', type: 'Part' },
  ...[1, 2, 3].flatMap((k) => [{ id: 'S' + k, name: `Screw <${k + 1}>`, type: 'Part', seeds: ['S0', 'P0'] }, { id: 'P' + k, name: `Spacer <${k + 1}>`, type: 'Part', seeds: ['S0', 'P0'] }])]
const all = () => state.instances.map((i) => i.id + (i.suppressed ? '-' : '+')).join(' '), was0 = all(), screws = ['S0', 'S1', 'S2', 'S3']
const m5 = await said(O.edit('suppress', { tab: ASM, instance_ids: screws, ids: screws }))
ok('turning off screws that take spacers with them is taken back', /3x Spacer/.test(m5) && /Screw <1>/.test(m5) && all() === was0, m5)
const s1 = await O.edit('suppress', { tab: ASM, ids: screws, others_ok: true })
ok('with a yes it is done, and says so', s1.result.also_off === '3x Spacer', s1.result)
const again = await O.revert(s1.undo)
ok('undo brings every copy back on', all() === was0, all())
const s2 = await O.revert(again); await O.revert(s2)
ok('bring back and undo again too', all() === was0, all())
const s3 = await O.edit('suppress', { tab: ASM, ids: ['S1', 'S2', 'S3'] })
ok('only the copies: nothing else goes', !s3.result.also_off && state.instances.filter((i) => i.suppressed).length === 3, s3.result)
await O.revert(s3.undo)
const list1 = await O.look('assembly', { tab: ASM })
ok('the assembly is one line per part, with counts', list1.total === 8 && list1.parts.length === 2 && list1.parts[0].count === 4 && list1.parts[0].instance_ids.length === 4, list1)
CONFIG.CHANGES = false
const no = await O.edit('set', { feature: 'x', values: {} }).then(() => null, (e) => e.message)
ok('with changes off the design is left alone', /only checks/.test(no), no)
console.log(`${pass} ok, ${fail} failed`); server.close(); process.exit(fail ? 1 : 0)
