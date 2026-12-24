// Runs the extension in a real browser against a made-up Onshape. It proves the panel's own logic
// (what it refuses, undo, putting things back), not that the real Onshape answers like this.
import { createRequire } from 'node:module'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const { chromium } = createRequire(import.meta.url)('playwright')

const id = (c) => c.repeat(24), COPY = id('a'), REAL = id('b'), W = id('c'), E = id('e'), V = id('d')
const fresh = () => ({
  features: [
    { btType: 'BTMSketch-151', featureType: 'newSketch', featureId: 'S1', name: 'Sketch 1', constraints: [{ parameters: [{ btType: 'BTMParameterQuantity-147', parameterId: 'length', expression: '20 mm' }] }] },
    { btType: 'BTMFeature-134', featureType: 'extrude', featureId: 'E1', name: 'Extrude 1', parameters: [] }],
  version: { id: V, name: 'V1', description: '' },
  parts: [
    { id: 'i1', name: 'Plate', documentId: COPY, elementId: E, partId: 'P1', type: 'Part' },
    { id: 'i2', name: 'Screw M5', documentId: id('f'), documentVersion: V, elementId: E, partId: 'P2', type: 'Part', isStandardContent: true, fullConfiguration: 'x=1' },
    { id: 'i3', name: 'Bearing', documentId: id('9'), documentVersion: V, elementId: E, partId: 'P3', type: 'Part' }],
})
let db = fresh(), writes = [], noToken = 0, breakUndo = false, state = 'OK', n = 0
const page = `<body ng-app><script>window.picked=[];class S{static getCurrentSelections(){return window.picked}}
window.angular={element:()=>({injector:()=>({get:()=>new S})})}</script>`

function answer(req) {
  const u = new URL(req.url()), p = u.pathname.replace('/api/v15', ''), m = req.method(), b = req.postDataJSON()
  if (m !== 'GET') { writes.push(p); if (req.headers()['x-xsrf-token'] !== 'to/ken') noToken++ }
  const list = () => ({ features: db.features, featureStates: {}, serializationVersion: '1', sourceMicroversion: 'm' })
  if (/^\/documents\/\w+$/.test(p)) return { name: p.includes(COPY) ? 'Test plate - Copy' : 'Robot 2027', parentId: 'F1', owner: { name: 'Someone' } }
  if (p === '/users/sessioninfo') return { id: 'U1', name: 'Someone' }
  if (p === '/globaltreenodes/folder/F1') return { pathToRoot: [{ name: 'Intake', owner: { name: 'Someone' } }] }
  if (p.endsWith('/versions')) return [{ id: 'x', name: 'Start' }, { ...db.version, creator: { name: 'Someone' } }]
  if (p.startsWith('/metadata')) {
    if (m === 'POST') for (const x of b.properties) db.version[x.propertyId] = x.value
    return { properties: [{ name: 'Name', propertyId: 'name', value: db.version.name }, { name: 'Description', propertyId: 'description', value: db.version.description }] }
  }
  if (p === '/comments') return { items: [{ message: 'write to someone@example.com', elementQuery: 'q', user: { name: 'Someone' } }] }
  if (p.startsWith('/assemblies')) {
    if (p.endsWith('/features')) return { features: [{ name: 'Fastened 1' }] }
    if (m === 'POST') { const o = db.parts.find((x) => x.partId === b.partId); db.parts.push({ ...o, id: 'new' + n++ }); return {} }
    if (m === 'DELETE') { db.parts = db.parts.filter((x) => x.id !== p.split('/').pop()); return {} }
    return { rootAssembly: { instances: db.parts } }
  }
  const fid = p.split('/featureid/')[1]
  if (m === 'DELETE') { db.features = db.features.filter((f) => f.featureId !== fid); if (breakUndo) db.features[1].name = 'Changed'; return {} }
  if (m === 'POST' && fid) { db.features = db.features.map((f) => (f.featureId === fid ? b.feature : f)); return { feature: b.feature, featureState: { featureStatus: state } } }
  if (m === 'POST') { const f = { ...b.feature, featureId: 'N' + n++ }; db.features.push(f); return { feature: f, featureState: { featureStatus: state } } }
  return list()
}

const ext = fileURLToPath(new URL('..', import.meta.url))
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'ext-')), { channel: 'chromium', headless: true, permissions: ['clipboard-read', 'clipboard-write'], args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'] })
await ctx.addCookies([{ name: 'XSRF-TOKEN', value: 'to%2Fken', url: 'https://cad.onshape.com' }])
await ctx.route('https://cad.onshape.com/**', (r) => (r.request().url().includes('/api/') ? r.fulfill({ json: answer(r.request()) }) : r.fulfill({ contentType: 'text/html', body: page })))
const tab = await ctx.newPage()
tab.setDefaultTimeout(6000)
const go = async (did, wvm = 'w') => { await tab.goto(`https://cad.onshape.com/documents/${did}/${wvm}/${W}/e/${E}`); await tab.getByRole('button', { name: 'Onshape test' }).click() }
const press = async (name) => {
  const log = tab.locator('.log p'), before = await log.count()
  await tab.getByRole('button', { name, exact: true }).click()
  await log.nth(before).waitFor({ timeout: 5000 })
  const p = log.first()
  return { ok: (await p.getAttribute('class')) !== 'no', text: await p.textContent() }
}
let bad = 0
const want = (what, yes, got) => { if (!yes) bad++; console.log(yes ? 'ok  ' : 'FAIL', what, yes ? '' : JSON.stringify(got)) }
const pick = (x) => tab.evaluate((s) => { window.picked = s }, x)
const edge = [{ type: 'ENTITY', name: 'Edge', selectionId: 's', entityMetaData: { deterministicId: 'JHd', featureIds: ['E1'] } }]
let r

await go(REAL)
await pick(edge)
r = await press('Read the selection'); want('reads the selection', r.ok && r.text.includes('JHd'), r)
r = await press('This is the test document'); want('refuses a document without "copy" in its name', !r.ok, r)
for (const b of ['Add a 0.5 mm chamfer', 'Change a sketch size', 'Rename a version', 'Insert the library screw again']) { r = await press(b); want(`"${b}" refused before a document is chosen`, !r.ok, r) }
want('nothing was sent to Onshape', writes.length === 0, writes)

await go(COPY)
r = await press('This is the test document'); want('accepts the copy', r.ok, r)
r = await press('Add a 0.5 mm chamfer'); want('no chamfer with nothing selected', !r.ok, r)
await pick(edge)
r = await press('Add a 0.5 mm chamfer'); want('adds a chamfer', r.ok && db.features.length === 3, r)
r = await press('Undo the chamfer'); want('undo leaves the rest alone', r.ok && db.features.length === 2, r)
await press('Add a 0.5 mm chamfer'); breakUndo = true
r = await press('Undo the chamfer'); want('undo notices another change', !r.ok, r); breakUndo = false
state = 'ERROR'; r = await press('Add a 0.5 mm chamfer'); want('a broken chamfer is reported', !r.ok, r); state = 'OK'
r = await press('Undo the chamfer'); want('and can still be undone', r.ok, r)
const size = () => db.features[0].constraints[0].parameters[0].expression
r = await press('Change a sketch size'); want('changes a sketch size', r.ok && size() === '21 mm', r)
r = await press('Put the size back'); want('puts the size back', r.ok && size() === '20 mm', r)
r = await press('Rename a version'); want('renames a version', r.ok && db.version.name === 'Claude test name', r)
r = await press('Put the name back'); want('puts the name back', r.ok && db.version.name === 'V1' && db.version.description === '', r)
r = await press('Insert the library screw again'); want('inserts the screw', r.ok && db.parts.length === 4, r)
r = await press('Insert the other library part again'); want('inserts the other library part', r.ok && db.parts.at(-1).name === 'Bearing', r)
r = await press('Take out what I inserted'); want('takes only those out', r.ok && db.parts.map((x) => x.id).join() === 'i1,i2,i3', r)
r = await press('Make 20 calls'); want('makes 20 calls', r.ok, r)
r = await press('Read the features'); want('reads the features', r.ok, r)
r = await press('Read what is in it'); want('reads the assembly', r.ok && r.text.includes('1 from'), r)
r = await press('Read who and where'); want('reads the account and the folder', r.ok && r.text.includes('can be read'), r)
r = await press('Read the comments'); want('reads the comments', r.ok, r)
await tab.screenshot({ path: process.argv[2] || join(tmpdir(), 'panel.png') })
await tab.getByRole('button', { name: 'Copy results' }).click()
const text = await tab.evaluate(() => navigator.clipboard.readText())
want('copied results have no people in them', text.includes('[email]') && !/Someone|someone@/.test(text), text.slice(0, 300))
want('every change carried the token', writes.length > 0 && noToken === 0, noToken)

const count = writes.length
await go(COPY, 'v'); await pick(edge)
r = await press('Add a 0.5 mm chamfer'); want('an old version is refused', !r.ok, r)
await go(REAL); await pick(edge)
r = await press('Add a 0.5 mm chamfer'); want('another document is still refused', !r.ok, r)
want('and nothing was sent', writes.length === count, writes.slice(count))
await ctx.close()
console.log(bad ? `${bad} failed` : 'All good')
process.exit(bad ? 1 : 0)
