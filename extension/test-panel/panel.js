// The test panel. Every button checks one line of step 2 in ONSHAPE_CLAUDE.md.
const API = location.origin + '/api/v15'
const results = []
let allowed = null // { did, name }: the one document this may change
let made = null // the chamfer it added
let sketch = null // a sketch as it was before the change
let version = null // a version's name and description as they were
let inserted = []

/* ---------- Onshape ---------- */

function where() {
  const m = location.pathname.match(/^\/documents\/([0-9a-f]{24})\/([wvm])\/([0-9a-f]{24})(?:\/e\/([0-9a-f]{24}))?/)
  if (!m) throw new Error('Open a document first')
  return { did: m[1], wvm: m[2], wid: m[3], eid: m[4] }
}

async function call(method, path, body) {
  const headers = { Accept: 'application/json' }
  if (method !== 'GET') {
    const token = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]*)/)
    if (token) headers['X-XSRF-TOKEN'] = decodeURIComponent(token[1])
    if (body) headers['Content-Type'] = 'application/json'
  }
  const r = await fetch(API + path, { method, headers, credentials: 'include', body: body && JSON.stringify(body) })
  const text = await r.text()
  if (!r.ok) throw new Error(`${method} ${path.split('?')[0]} answered ${r.status}: ${text.slice(0, 600)}`)
  try { return JSON.parse(text) } catch { return text }
}
const get = (path) => call('GET', path)

// The only way to change anything. Refuses every document but the copy.
async function write(method, path, body) {
  const at = where()
  if (!allowed || at.did !== allowed.did) throw new Error('Not the test document, nothing was changed')
  if (at.wvm !== 'w') throw new Error('This is an old version, open the workspace')
  if (!path.includes(`/d/${allowed.did}/`)) throw new Error('That address is outside the test document')
  return call(method, path, body)
}

const studio = () => { const a = where(); if (!a.eid) throw new Error('Open a tab first'); return `/partstudios/d/${a.did}/${a.wvm}/${a.wid}/e/${a.eid}` }
const assembly = () => { const a = where(); if (!a.eid) throw new Error('Open a tab first'); return `/assemblies/d/${a.did}/${a.wvm}/${a.wid}/e/${a.eid}` }
const definition = (list, feature) => ({ btType: 'BTFeatureDefinitionCall-1406', feature, serializationVersion: list.serializationVersion, sourceMicroversion: list.sourceMicroversion, rejectMicroversionSkew: false })
const changing = new Set(['nodeId', 'importMicroversion'])
const print = (features) => JSON.stringify(features, (k, v) => (changing.has(k) ? undefined : v))
const broken = (list) => Object.entries(list.featureStates || {}).filter(([, s]) => s.featureStatus === 'ERROR').map(([id]) => id)

function selection() {
  return new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error("The page script didn't answer, reload the tab")), 2000)
    addEventListener('steamhub-selection', (e) => {
      clearTimeout(timer)
      const out = JSON.parse(e.detail)
      if (out.error) fail(new Error(out.error)); else done(out.selections)
    }, { once: true })
    dispatchEvent(new CustomEvent('steamhub-read-selection'))
  })
}

/* ---------- The checks ---------- */

const checks = [
  ['Reading', [
    ['Read the selection', async () => {
      const s = await selection()
      if (!s.length) throw new Error('Nothing is selected')
      return [`${s.length} selected: ${s.map((x) => [x.entityType || x.type, x.name, x.deterministicId].filter(Boolean).join(' ')).join(', ')}`, s]
    }],
    ['Make 20 calls', async () => {
      const { did } = where(), t = performance.now()
      for (let i = 0; i < 20; i++) await get(`/documents/${did}`)
      return [`20 calls in ${((performance.now() - t) / 1000).toFixed(1)} s. Now look at Onshape's own counter`]
    }],
    ['Read the features', async () => {
      const l = await get(studio() + '/features')
      return [`${l.features.length} features, ${broken(l).length} with errors`, l.features.map((f) => ({ id: f.featureId, type: f.featureType, name: f.name }))]
    }],
    ['Read who and where', async () => {
      const me = await get('/users/sessioninfo'), d = await get(`/documents/${where().did}`)
      if (!me.id) throw new Error("Onshape doesn't say who is signed in")
      if (!d.parentId) throw new Error("Knows who you are, but the document doesn't say which folder it's in")
      // Not in Onshape's public API spec, so this part may fail.
      const folder = await get(`/globaltreenodes/folder/${d.parentId}`).catch((e) => ({ failed: e.message }))
      return [`Knows who you are and the folder's id. ${folder.failed ? "Can't read the folder itself" : 'The folder can be read too'}`, { parentId: d.parentId, folder }]
    }],
    ['Read the comments', async () => {
      const c = await get(`/comments?did=${where().did}`)
      const items = c.items || c
      return [`${items.length} comments, ${items.filter((x) => x.elementQuery).length} pinned on geometry`, items]
    }],
  ]],
  ['Part Studio', [
    ['Add a 0.5 mm chamfer', async () => {
      if (made) throw new Error('Undo the last one first')
      const ids = (await selection()).map((s) => s.deterministicId).filter(Boolean)
      if (!ids.length) throw new Error('Select an edge or a face first')
      const before = await get(studio() + '/features')
      const p = (btType, parameterId, more) => ({ btType, parameterId, ...more })
      const r = await write('POST', studio() + '/features', definition(before, {
        btType: 'BTMFeature-134', featureType: 'chamfer', name: 'Claude: test chamfer', suppressed: false, namespace: '',
        parameters: [
          p('BTMParameterQueryList-148', 'entities', { queries: [{ btType: 'BTMIndividualQuery-138', deterministicIds: ids }] }),
          p('BTMParameterEnum-145', 'chamferType', { namespace: '', enumName: 'ChamferType', value: 'EQUAL_OFFSETS' }),
          p('BTMParameterQuantity-147', 'width', { expression: '0.5 mm', isInteger: false }),
          p('BTMParameterBoolean-144', 'tangentPropagation', { value: true }),
        ],
      }))
      made = { id: r.feature.featureId, path: studio(), before: print(before.features) }
      const state = r.featureState?.featureStatus
      if (state !== 'OK') throw new Error(`It was added, but its state is ${state}. Press Undo`)
      return ['Chamfer added. Look at it, then undo', r]
    }],
    ['Undo the chamfer', async () => {
      if (!made) throw new Error('Nothing to undo')
      if (studio() !== made.path) throw new Error('Go back to the tab the chamfer is in')
      await write('DELETE', `${made.path}/features/featureid/${encodeURIComponent(made.id)}`)
      const after = await get(made.path + '/features')
      const same = print(after.features) === made.before
      const gone = !after.features.some((f) => f.featureId === made.id)
      made = null
      if (!gone) throw new Error('The chamfer is still there')
      if (!same) throw new Error('The chamfer is gone, but something else changed since. Fine if you edited in between')
      return ['Only the chamfer is gone, everything else is the same']
    }],
    ['Change a sketch size', async () => {
      if (sketch) throw new Error('Put the last one back first')
      const list = await get(studio() + '/features')
      const picked = new Set((await selection().catch(() => [])).flatMap((s) => [s.selectionId, ...s.featureIds]))
      const all = list.features.filter((f) => f.btType === 'BTMSketch-151')
      all.sort((a, b) => picked.has(b.featureId) - picked.has(a.featureId))
      const size = (f) => (f.constraints || []).filter((c) => !c.drivenDimension).flatMap((c) => c.parameters || []).find((p) => p.btType === 'BTMParameterQuantity-147' && /^\s*[\d.]+\s*[a-z]+\s*$/i.test(p.expression || ''))
      const f = all.find(size)
      if (!f) throw new Error('No sketch here has a plain size, like "20 mm"')
      const was = structuredClone(f), p = size(f), old = p.expression
      const [, n, unit] = old.match(/([\d.]+)\s*([a-z]+)/i)
      p.expression = `${+(n * 1.05).toFixed(3)} ${unit}`
      sketch = { feature: was, old, path: studio() }
      const r = await write('POST', `${studio()}/features/featureid/${encodeURIComponent(f.featureId)}`, definition(list, f))
      const bad = broken(await get(studio() + '/features'))
      return [`${f.name}: ${old} is now ${p.expression}. State ${r.featureState?.featureStatus}, ${bad.length} features with errors`, r.featureState]
    }],
    ['Put the size back', async () => {
      if (!sketch) throw new Error('Nothing to put back')
      if (studio() !== sketch.path) throw new Error('Go back to the tab the sketch is in')
      const id = sketch.feature.featureId
      await write('POST', `${sketch.path}/features/featureid/${encodeURIComponent(id)}`, definition(await get(sketch.path + '/features'), sketch.feature))
      const now = (await get(sketch.path + '/features')).features.find((f) => f.featureId === id)
      if (print(now) !== print(sketch.feature)) throw new Error(`Sent back, but the sketch isn't exactly as before. Check that ${sketch.old} is there`)
      const old = sketch.old
      sketch = null
      return [`Back to ${old}, exactly as before`]
    }],
  ]],
  ['Versions', [
    ['Rename a version', async () => {
      if (version) throw new Error('Put the last one back first')
      const { did } = where()
      const v = (await get(`/documents/d/${did}/versions`)).filter((x) => x.name !== 'Start').pop()
      if (!v) throw new Error('No saved versions besides Start')
      const path = `/metadata/d/${did}/v/${v.id}`
      const find = (m, name) => m.properties?.find((p) => p.name === name)
      const meta = await get(path), name = find(meta, 'Name'), text = find(meta, 'Description')
      if (!name || !text) throw new Error('No Name and Description there. Properties: ' + (meta.properties || []).map((p) => p.name).join(', '))
      version = { path, name, text }
      await write('POST', path, { properties: [{ propertyId: name.propertyId, value: 'Claude test name' }, { propertyId: text.propertyId, value: 'Claude test description' }] })
      const now = (await get(`/documents/d/${did}/versions`)).find((x) => x.id === v.id)
      if (now.name !== 'Claude test name' || now.description !== 'Claude test description') throw new Error(`Onshape accepted it, but the version still says "${now.name}", "${now.description}"`)
      return [`"${v.name}" got a new name and description. Check it in the version list`]
    }],
    ['Put the name back', async () => {
      if (!version) throw new Error('Nothing to put back')
      await write('POST', version.path, { properties: [version.name, version.text].map((p) => ({ propertyId: p.propertyId, value: p.value ?? '' })) })
      const name = version.name.value
      version = null
      return [`Back to "${name}"`]
    }],
  ]],
  ['Assembly', [
    ['Read what is in it', async () => {
      const a = await get(assembly())
      const list = a.rootAssembly.instances
      const mates = await get(assembly() + '/features')
      return [`${list.length} parts, ${list.filter((i) => i.isStandardContent).length} from Onshape's library, ${mates.features?.length ?? 0} mates`, { list, mates: mates.features }]
    }],
    ['Insert the library screw again', () => again((i) => i.isStandardContent, "No screw from Onshape's library here yet, add one by hand")],
    ['Insert the other library part again', () => again((i) => !i.isStandardContent && i.documentId !== where().did, 'No part from another document here yet, add an FRCDesignLib part by hand')],
    ['Take out what I inserted', async () => {
      if (!inserted.length) throw new Error('Nothing to take out')
      const n = inserted.length
      while (inserted.length) {
        if (assembly() !== inserted.at(-1).path) throw new Error('Go back to the assembly it was added to')
        await write('DELETE', `${inserted.at(-1).path}/instance/nodeid/${encodeURIComponent(inserted.at(-1).id)}`)
        inserted.pop()
      }
      return [`${n} taken out`]
    }],
  ]],
]

// Onshape's screw list doesn't say which document a screw is in, so copy one that's already there.
async function again(wanted, none) {
  const before = (await get(assembly())).rootAssembly.instances
  const i = before.find(wanted)
  if (!i) throw new Error(none)
  await write('POST', assembly() + '/instances', {
    documentId: i.documentId, versionId: i.documentVersion, elementId: i.elementId, partId: i.partId,
    configuration: i.fullConfiguration || i.configuration, isAssembly: i.type === 'Assembly', isWholePartStudio: false,
  })
  const known = new Set(before.map((x) => x.id))
  const fresh = (await get(assembly())).rootAssembly.instances.filter((x) => !known.has(x.id))
  inserted.push(...fresh.map((x) => ({ id: x.id, path: assembly() })))
  if (fresh.length !== 1) throw new Error(`Expected 1 new part, got ${fresh.length}`)
  return [`Added "${fresh[0].name}". It isn't mated yet`, { from: i, now: fresh[0] }]
}

/* ---------- The panel ---------- */

// Results get pasted into a public repo's notes, so people are left out.
const people = new Set(['creator', 'lastModifier', 'user', 'owner', 'assignee', 'resolvedBy', 'reopenedBy', 'createdBy', 'modifiedBy'])
const clean = (v) => JSON.stringify(v, (k, x) => (people.has(k) ? undefined : x), 1)?.replace(/[^\s"@]+@[^\s"@]+\.\w+/g, '[email]')

const host = document.createElement('div')
const root = host.attachShadow({ mode: 'open' })
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n }
const css = `:host{all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483000;font:14px/1.45 system-ui,sans-serif;color:#141413}
.box{width:340px;max-height:80vh;display:flex;flex-direction:column;background:#fff;border:1px solid rgba(0,0,0,.12);border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.16)}
.box[hidden]{display:none}.top,.end{padding:12px 14px;display:flex;gap:8px;align-items:center}.top b{flex:1}
.mid{overflow:auto;padding:0 14px 12px}h3{font-size:13px;margin:14px 0 6px;color:#5e5d59;font-weight:500}
button{font:inherit;border:0;border-radius:9px;padding:7px 11px;background:#efeee9;color:inherit;cursor:pointer}button:hover{background:#e4e3dc}
button.main{background:#fe6a00;color:#1c0d02}.row{display:flex;flex-wrap:wrap;gap:6px}
input{font:inherit;width:100%;box-sizing:border-box;padding:7px 10px;border:1px solid #d5d4cd;border-radius:9px;margin:6px 0}
p{margin:4px 0}.log{flex:none;max-height:150px;overflow:auto;padding:0 14px;border-block:1px solid #e6e5df}.log:empty{display:none}.mid{padding-top:10px}.log p{padding:7px 0;border-bottom:1px solid #f0efea;overflow-wrap:anywhere}
.no{color:#b3261e}`
const box = el('div', { className: 'box', hidden: true })
const open = el('button', { className: 'main', textContent: 'Onshape test', onclick: () => { box.hidden = false; open.hidden = true } })
const doc = el('div'), log = el('div', { className: 'log' }), mid = el('div', { className: 'mid' }, doc)
const bar = el('div', { className: 'top' }, el('b', { textContent: 'Onshape test' }))

function say(name, ok, text, raw) {
  results.unshift({ check: name, ok, text, raw })
  log.prepend(el('p', { className: ok ? '' : 'no', textContent: `${name}: ${text}` }))
}

let busy = false
async function run(name, fn) {
  if (busy) return
  busy = true
  try { const [text, raw] = await fn(); say(name, true, text, raw) } catch (e) { say(name, false, e.message) }
  busy = false
}

function showDoc() {
  doc.replaceChildren(el('p', { textContent: allowed ? `May change: ${allowed.name}` : "Can't change anything yet. Open the copied document and press this:" }),
    el('div', { className: 'row' }, el('button', { textContent: allowed ? 'Use the open document instead' : 'This is the test document', onclick: () => run('Test document', async () => {
      const { did } = where(), d = await get(`/documents/${did}`)
      if (!/copy|^\s*exten[ts]ion test\s*$/i.test(d.name)) throw new Error(`"${d.name}" doesn't have "copy" in its name, so it could be real CAD. Rename the copy and try again`)
      if (made || sketch || version || inserted.length) throw new Error('Undo the open changes first')
      allowed = { did, name: d.name }
      await chrome.storage.local.set({ allowed })
      showDoc()
      return [`Only "${d.name}" can be changed`]
    }) })))
}

for (const [title, list] of checks) mid.append(el('h3', { textContent: title }), el('div', { className: 'row' }, ...list.map(([name, fn]) => el('button', { textContent: name, onclick: () => run(name, fn) }))))
const copy = el('button', { textContent: 'Copy results', onclick: async () => { await navigator.clipboard.writeText(clean(results)); copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy results' }, 1500) } })
bar.append(copy, el('button', { textContent: 'Close', onclick: () => { box.hidden = true; open.hidden = false } }))
box.append(bar, log, mid)
root.append(el('style', { textContent: css }), box, open)
document.documentElement.append(host)
chrome.storage.local.get('allowed').then((s) => { allowed = s.allowed || null; showDoc() })
