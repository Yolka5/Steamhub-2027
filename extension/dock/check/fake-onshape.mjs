// A small stand-in for Onshape: one document with a Part Studio and an assembly. The plate has one
// hole, sized and placed by a sketch, so its volume and inertia follow the features like real CAD.
import http from 'node:http'
export const DID = 'd'.repeat(24), WID = 'a'.repeat(24), STUDIO = 'e'.repeat(24), ASM = 'b'.repeat(24), VER = '1'.repeat(24)
const TOKEN = 'xsrf-test'
export const state = { name: 'Intake copy', did: DID, mv: 1, calls: [], dragged: 0, material: 'Aluminum - 6061', delay: 0,
  features: [
    { btType: 'BTMSketch-151', featureId: 'Fsketch', name: 'Holes', featureType: 'newSketch', nodeId: 'n1', suppressed: false, parameters: [], entities: [], constraints: [
      { entityId: 'dia', nodeId: 'n2', constraintType: 'DIAMETER', parameters: [{ btType: 'BTMParameterQuantity-147', parameterId: 'length', expression: '5 mm', nodeId: 'n3' }] },
      { entityId: 'pos', nodeId: 'n4', parameters: [{ btType: 'BTMParameterQuantity-147', parameterId: 'length', expression: '20 mm', nodeId: 'n5' }] }] },
    { btType: 'BTMFeature-134', featureId: 'Fext', name: 'Plate', featureType: 'extrude', nodeId: 'n6', suppressed: false, parameters: [{ btType: 'BTMParameterQuantity-147', parameterId: 'depth', expression: '5 mm', nodeId: 'n7' }] },
  ],
  // A mate with a hidden connector inside, like most mates people make.
  mates: [{ btType: 'BTMMate-64', featureId: 'Mfast', name: 'Fastened 1', featureType: 'mate', nodeId: 'Mfast', suppressed: false, parameters: [
    { btType: 'BTMParameterQueryWithOccurrenceList-67', parameterId: 'mateConnectorsQuery', queries: [{ btType: 'BTMFeatureQueryWithOccurrence-157', path: [], featureId: 'Minner' }] },
    { btType: 'BTMParameterQuantity-147', parameterId: 'mateOffsetDistanceZ', expression: '0 mm', nodeId: 'n8' }],
    mateConnectors: [{ btType: 'BTMMateConnector-66', featureId: 'Minner', nodeId: 'Minner', name: 'Mate connector', implicit: true, isHidden: true, featureType: 'mateConnector', suppressed: false, parameters: [] }] }],
  instances: [{ id: 'i1', name: 'Side plate <1>', type: 'Part', partId: 'JHD', documentId: DID, elementId: STUDIO }],
  versions: [{ id: VER, name: 'V2', description: '', createdAt: '2026-12-20T10:00:00Z' }] }
let n = 0
const mm = (s) => parseFloat(s)
const size = (id, c) => mm(state.features.find((f) => f.featureId === id).constraints.find((x) => x.entityId === c).parameters[0].expression)
/** Chamfers over 3 mm fail, and so does one on a missing edge. */
const lost = (f) => !f.suppressed && (f.parameters || []).some((p) => p.queries?.some((x) => x.featureId && !state.features.some((y) => y.featureId === x.featureId && !y.suppressed)))
export const bad = (f) => lost(f) || f.featureType === 'chamfer' && !f.suppressed && mm(f.parameters.find((p) => p.parameterId === 'width').expression) > 3
const list = () => ({ features: structuredClone(state.features), serializationVersion: '1.2', sourceMicroversion: 'm' + state.mv, featureStates: Object.fromEntries(state.features.map((f) => [f.featureId, { featureStatus: bad(f) ? 'ERROR' : 'OK' }])) })
function body() {
  const T = mm(state.features.find((f) => f.featureId === 'Fext').parameters[0].expression), d = size('Fsketch', 'dia'), x = size('Fsketch', 'pos')
  const cs = state.features.filter((f) => f.featureType === 'chamfer' && !f.suppressed).reduce((s, f) => s + mm(f.parameters.find((p) => p.parameterId === 'width').expression) ** 2 * 8, 0)
  const v = (100 * 50 * T - (Math.PI / 4) * d * d * T - cs) * 1e-9, m = v * 2700
  const i = [1e-6 * m * (208 + x * x * 0.001), 1e-6 * m * 833, 1e-6 * m * (1040 + x * x * 0.002)]
  return { volume: [v, v, v], mass: [m, m, m], hasMass: true, periphery: [(2 * 5000 + 300 * T + Math.PI * d * T) * 1e-6], centroid: [state.dragged, 0, 0], principalInertia: i }
}
const bs = (v) => Array.isArray(v) ? { btType: 'BTFSValueArray', value: v.map(bs) } : v && typeof v === 'object' ? { btType: 'BTFSValueMap', value: Object.entries(v).map(([key, value]) => ({ btType: 'BTFSValueMapEntry', key: bs(key), value: bs(value) })) } : { btType: 'BTFSValue', value: v }
/** A mate breaks when it points at a connector that isn't there. */
export const loose = (f) => !f.suppressed && (f.parameters || []).some((p) => p.queries?.some((x) => x.featureId && ![...(f.mateConnectors || []), ...state.mates.filter((m) => !m.suppressed)].some((m) => m.featureId === x.featureId)))
/** Onshape always gives the connector inside a new id. A new mate follows it, a changed one doesn't. */
function mate(f, fresh) {
  let s = JSON.stringify(f)
  for (const m of f.mateConnectors || []) { const id = 'M' + ++n + 'in'; s = fresh ? s.replaceAll(`"${m.featureId}"`, `"${id}"`) : s; const g = JSON.parse(s); Object.assign(g.mateConnectors.find((x) => x.featureId === (fresh ? id : m.featureId)), { featureId: id, nodeId: id }); s = JSON.stringify(g) }
  return JSON.parse(s)
}
/** An edge that's gone is given blank, and a blank one that's sent back makes Onshape crash. */
const edges = () => (state.features.some((f) => f.featureType === 'chamfer' && !f.suppressed) ? ['wall', 'worn'] : ['wall', 'sharp'])
const shown = (l) => JSON.parse(JSON.stringify(l), (k, v) => (k === 'deterministicIds' ? v.map((x) => (['worn', 'sharp'].includes(x) && !edges().includes(x) ? '' : x)) : v))
const past = []
function answer(method, path, q, input, headers) {
  if (past.at(-1)?.id !== 'mv' + state.mv) past.push({ id: 'mv' + state.mv, mates: shown(state.mates) })
  if (path.endsWith('/documenthistory')) return [200, past.slice(-50).reverse().map((x) => ({ microversionId: x.id, date: '', description: '' }))]
  const old = path.match(/\/assemblies\/.*\/m\/([^/]+)\/.*\/features$/)
  if (old) return [200, { features: past.find((x) => x.id === old[1]).mates }]
  if (method !== 'GET' && !headers.authorization && headers['x-xsrf-token'] !== TOKEN) return [403, { message: 'xsrf' }]
  const p = path.replace(/^\/api\/v\d+/, '')
  if (p === '/users/sessioninfo') return [200, { id: 'os-dana', name: 'Dana K' }]
  if (p === `/documents/${state.did}`) return [200, { name: state.name, parentId: 'f'.repeat(24) }]
  if (p.endsWith('/currentmicroversion')) return [200, { microversion: 'mv' + state.mv }]
  if (p.endsWith('/elements')) return [200, [{ id: STUDIO, name: 'Plates', elementType: 'PARTSTUDIO' }, { id: ASM, name: 'Intake', elementType: 'ASSEMBLY' }].filter((e) => !q.get('elementId') || e.id === q.get('elementId'))]
  if (p.endsWith('/versions')) return [200, state.versions]
  if (p.includes('/metadata/') && p.includes('/v/')) {
    const v = state.versions[0]
    if (method === 'GET') return [200, { properties: [{ name: 'Name', propertyId: 'pn', value: v.name }, { name: 'Description', propertyId: 'pd', value: v.description }] }]
    for (const x of input.properties) v[{ pn: 'name', pd: 'description' }[x.propertyId]] = x.value
    return [200, {}]
  }
  if (p.endsWith('/shadedviews')) return [200, { images: [state.picture] }]
  if (p.endsWith('/boundingboxes')) return [200, { lowX: 0, highX: 0.1, lowY: 0, highY: 0.05, lowZ: 0, highZ: 0.005 }]
  if (p.endsWith('/massproperties')) return [200, { bodies: { JHD: body() } }]
  if (p.endsWith('/bom')) return [200, { headers: ['Name', 'Quantity', 'Material', 'Mass'].map((x) => ({ name: x, id: x })), bomSource: { document: { name: state.name } }, rows: [{ headerIdToValue: { Name: 'Side plate', Quantity: 1, Material: { displayName: state.material }, Mass: `${body().mass[0]} kg` }, itemSource: { documentId: DID, elementId: STUDIO, wvmType: 'w', wvmId: WID, partId: 'JHD', viewHref: 'https://cad.onshape.com/x' } }] }]
  if (p.endsWith('/featurescript')) return [200, { serializationVersion: '1.2', result: bs([{ id: 'JHe', kind: 'circular edge', diameter: size('Fsketch', 'dia') }]), notices: [] }]
  if (p.includes('/assemblies/')) {
    if (p.endsWith('/instances')) { state.mv++; state.instances.push({ id: 'i' + ++n + 'x', name: 'Bolt <1>', type: 'Part', partId: input.partId, documentId: input.documentId, documentVersion: input.versionId, elementId: input.elementId, isStandardContent: true }); return [200, {}] }
    if (p.includes('/instance/nodeid/')) { state.mv++; state.instances = state.instances.filter((i) => i.id !== p.split('/').pop()); return [200, {}] }
    if (p.endsWith('/modify')) { state.mv++; for (const i of state.instances) { if (input.suppressInstances?.includes(i.id)) i.suppressed = true; if (input.unsuppressInstances?.includes(i.id)) i.suppressed = false } return [200, {}] }
    const st = (f) => ({ featureStatus: loose(f) || (f.suppressed && state.offFails) || (!f.suppressed && JSON.stringify(shown([f])).includes('"deterministicIds":[""]')) ? 'ERROR' : 'OK' })
    if (p.endsWith('/features') && method === 'POST') { state.mv++; const id = 'M' + ++n + 'new', f = { ...mate(input.feature, true), featureId: id, nodeId: id }; state.mates.push(f); return [200, { feature: f, featureState: state.noPoint?.(f) ? { featureStatus: 'ERROR' } : st(f) }] }
    if (p.endsWith('/features')) return [200, { features: shown(state.mates), featureStates: Object.fromEntries(state.mates.map((f) => [f.featureId, st(f)])), serializationVersion: '1.2', sourceMicroversion: 'm' + state.mv }]
    const one = p.match(/\/features\/featureid\/(.+)$/)
    if (one) {
      const i = state.mates.findIndex((f) => f.featureId === decodeURIComponent(one[1]))
      if (i < 0) return [404, { message: 'no feature' }]
      if (method === 'POST' && (state.crash?.(input.feature) || JSON.stringify(input.feature).includes('"deterministicIds":[""]'))) return [500, { message: 'An internal error has occurred' }]
      state.mv++
      if (method === 'DELETE') { state.mates.splice(i, 1); return [200, {}] }
      state.mates[i] = mate(input.feature, false); return [200, { feature: state.mates[i], featureState: st(state.mates[i]) }]
    }
    return [200, { rootAssembly: { occurrences: state.instances.map((i, k) => ({ path: [i.id], transform: k ? [-1, 0, 0, 0.01, 0, 1, 0, 0, 0, 0, -1, 0.02, 0, 0, 0, 1] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] })), instances: state.instances.filter((i) => !i.seeds?.some((s) => state.instances.find((x) => x.id === s)?.suppressed)) } }]
  }
  const at = p.match(/\/features\/featureid\/(.+)$/)
  if (at) {
    const i = state.features.findIndex((f) => f.featureId === decodeURIComponent(at[1]))
    if (i < 0) return [404, { message: 'no feature' }]
    state.mv++
    if (method === 'DELETE') { state.features.splice(i, 1); return [200, {}] }
    // Onshape gives new node ids on every save.
    const f = { ...structuredClone(input.feature), nodeId: 'n' + ++n + 'y' }
    state.features[i] = f
    return [200, { feature: f, featureState: { featureStatus: bad(f) ? 'ERROR' : 'OK' } }]
  }
  if (p.endsWith('/features') && method === 'POST') { state.mv++; const f = { ...structuredClone(input.feature), featureId: 'F' + ++n + 'new', nodeId: 'n' + n + 'z' }; state.features.push(f); return [200, { feature: f, featureState: { featureStatus: bad(f) ? 'ERROR' : 'OK' } }] }
  if (p.endsWith('/features')) return [200, list()]
  return [404, { message: 'fake Onshape has no ' + method + ' ' + p }]
}
const PAGE = `<!doctype html><html ng-app><title>Intake copy</title><style>body{margin:0;font:14px sans-serif;background:#e6e9ec}</style><body><div style="height:44px;background:#1b5faa"></div><input id="native">
<script>document.cookie='XSRF-TOKEN=${TOKEN}';window.picked=[];window.keys=[];document.addEventListener('keydown',e=>keys.push(e.key));
class S{static getCurrentSelections(){return window.picked}};window.angular={element:()=>({injector:()=>({get:()=>new S()})})}</script></body></html>`
export const serve = (port) => http.createServer((req, res) => {
  let b = ''; req.on('data', (x) => (b += x)).on('end', () => {
    const u = new URL(req.url, 'http://x')
    if (!u.pathname.startsWith('/api/')) return res.writeHead(200, { 'Content-Type': 'text/html' }).end(PAGE)
    state.calls.push(req.method + ' ' + u.pathname)
    let r; try { r = answer(req.method, u.pathname, u.searchParams, b ? JSON.parse(b) : null, req.headers) } catch (e) { r = [500, { message: e.stack }] }
    setTimeout(() => res.writeHead(r[0], { 'Content-Type': 'application/json' }).end(JSON.stringify(r[1])), state.delay)
  })
}).listen(port, '127.0.0.1')
