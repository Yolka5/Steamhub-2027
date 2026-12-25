// Everything the dock can do in Onshape, from the open tab, with the login that's signed in there.
// Reading is free to use. Changing goes through edit(), which only knows the operations below.
// Every edit gives back a record that takes it back, and taking it back gives one that redoes it.
const Onshape = (() => {
  const API = location.origin + '/api/v15'

  function here() {
    const m = location.pathname.match(/^\/documents\/([0-9a-f]{24})\/([wvm])\/([0-9a-f]{24})(?:\/e\/([0-9a-f]{24}))?/)
    return m && { did: m[1], wvm: m[2], wid: m[3], eid: m[4] ?? null }
  }

  /** How many full feature lists Onshape still gives this person today, once we've asked for one. */
  let reads = null
  async function call(method, path, body, tries = 0) {
    const headers = { Accept: 'application/json' }
    if (method !== 'GET') {
      const token = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]*)/)
      if (token) headers['X-XSRF-TOKEN'] = decodeURIComponent(token[1])
      if (body !== undefined) headers['Content-Type'] = 'application/json'
    }
    const r = await fetch(API + path, { method, headers, credentials: 'include', body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await r.text()
    if (method === 'GET' && /^\/partstudios\/.*\/features$/.test(path)) {
      const n = r.headers.get('x-rate-limit-remaining')
      if (n !== null || r.status === 429) reads = { left: +n, until: r.status === 429 ? Date.now() + (+r.headers.get('retry-after') || 60) * 1000 : null }
    }
    if (!r.ok) {
      if (r.status === 429) {
        const wait = +r.headers.get('retry-after') || 60
        if (wait <= 20 && tries < 3) { await new Promise((ok) => setTimeout(ok, wait * 1000)); return call(method, path, body, tries + 1) }
        const left = wait < 90 ? 'a minute' : wait < 5400 ? `${Math.ceil(wait / 60)} minutes` : `${Math.round(wait / 3600)} hours`
        throw new Error(`Onshape's limit for this kind of request is used up. It opens again in about ${left}. Trying again before that won't help${/^\/partstudios\/.*\/features$/.test(path) && !path.includes(here()?.eid) ? ". It does work in a Part Studio that's open on the screen, so ask the person with cad_ask to click that tab, then go on" : ''}`)
      }
      const why = { 401: "Onshape says you're signed out", 403: "Your Onshape account isn't allowed to do that" }[r.status]
      if (r.status >= 500) throw Object.assign(new Error(`Onshape had an error of its own (${r.status}). Something this needs is probably missing right now`), { crash: true })
      throw new Error(`${why || `Onshape answered ${r.status}`}: ${text.slice(0, 400)}`)
    }
    try { return JSON.parse(text) } catch { return text }
  }
  const get = (path) => call('GET', path)

  // Onshape lets one account read feature lists only about 100 times a day (found on 24 Dec 2026),
  // so it comes from the open page when it can, and is read again only after something changed.
  const lists = new Map(), pause = (ms) => new Promise((ok) => setTimeout(ok, ms))
  const microversion = async () => { const h = here(); return h.wvm === 'w' ? (await get(`/documents/d/${h.did}/w/${h.wid}/currentmicroversion`)).microversion : h.wid }
  /** `settle`: after an edit, give the page a moment to mark what broke. `full`: only Onshape's own complete list will do. */
  async function featureList(path, { settle = false, full = false } = {}) {
    let now = await microversion()
    const kept = lists.get(path)
    // The point in history is asked for first, so a change in between only means reading again.
    if (now && kept?.at === now && (!full || !kept.list.live)) return structuredClone(kept.list)
    if (!full && path === `/partstudios/d/${here().did}/w/${here().wid}/e/${here().eid}`) for (let i = 0; i < 40; i++) {
      let p = fromPage()
      if (!p || (p.error && p.error !== 'The page is still loading')) break
      if (p.at === now) {
        if (settle) { await pause(400); p = fromPage() }
        if (p?.at === now) {
          const list = { live: true, features: p.features, sourceMicroversion: now, serializationVersion: await serialization(path),
            featureStates: Object.fromEntries(p.errors.map((e) => [e.id, { featureStatus: ['OK', 'INFO', 'WARNING', 'ERROR'][e.type] || 'ERROR', text: e.text }])) }
          lists.set(path, { at: now, list })
          return structuredClone(list)
        }
      }
      await pause(200)
      if (i % 5 === 4) now = await microversion()
    }
    const list = await get(path + '/features')
    lists.set(path, { at: now, list })
    for (const f of list.features) await remember(path, f)
    return structuredClone(list)
  }
  /** What the open page has. The page answers right inside the first dispatch. */
  function fromPage() {
    let got = null
    const hear = (e) => { try { got = JSON.parse(e.detail) } catch { got = null } }
    addEventListener('steamhub-dock-feature-list', hear)
    try { dispatchEvent(new CustomEvent('steamhub-dock-features')) } finally { removeEventListener('steamhub-dock-feature-list', hear) }
    return got && !got.error && got.path !== location.pathname ? null : got
  }
  let format = null
  const serialization = async (path) => (format ??= (await call('POST', path + '/featurescript', { script: 'function(context is Context, queries) { return 1; }' })).serializationVersion)

  // The page leaves the outside references of a sketch blank, like the point a circle sits on, until
  // someone opens the sketch. Sending that back breaks the sketch (it did, on 24 Dec 2026), so blanks
  // are filled from a complete copy that's kept from the last full read.
  function queries(f, all) {
    const out = new Map()
    const go = (o, p) => {
      if (Array.isArray(o)) o.forEach((x, i) => go(x, `${p}/${x?.entityId || x?.parameterId || i}`))
      else if (o && typeof o === 'object') { if (o.btType === 'BTMIndividualQuery-138' || (all && Array.isArray(o.deterministicIds))) out.set(p, o); else for (const k in o) if (k !== 'filter') go(o[k], `${p}.${k}`) }
    }
    go(f, '')
    return out
  }
  const empty = (x) => !x.deterministicIds?.some(Boolean) && !x.queryString && !x.entityQuery
  const blanks = (f, all) => [...queries(f, all)].filter(([, x]) => empty(x))
  // In an assembly it's worse: once the edge a mate sits on is gone, like after a chamfer, Onshape gives that
  // reference blank to everyone, and taking the chamfer off doesn't help a blank. So they come from before that.
  function patch(f, from) {
    const have = from && queries(from, true)
    if (have) for (const [p, x] of blanks(f, true)) if (have.has(p) && !empty(have.get(p))) Object.assign(x, have.get(p), { nodeId: x.nodeId })
    return f
  }
  /** Fills them from the last moment in the document's history when they were all there. */
  async function heal(t, f) {
    const gone = t.assembly ? blanks(f, true).map(([p]) => p) : []
    if (!gone.length) return f
    try {
      const h = here(), list = await get(`/documents/d/${h.did}/w/${h.wid}/documenthistory`)
      const read = async (i) => {
        const l = await get(`${t.path.replace(`/w/${h.wid}/`, `/m/${list[i].microversionId}/`)}/features`), x = l.features.find((y) => y.featureId === f.featureId), have = x && queries(x, true)
        return x && { x, full: gone.every((p) => have.has(p) && !empty(have.get(p))) }
      }
      // Newest first, a few at a time. Before the feature was made there's nothing to find.
      for (let i = 0; i < list.length; i += 5) {
        const some = await Promise.all([0, 1, 2, 3, 4].filter((k) => i + k < list.length).map((k) => read(i + k))), hit = some.find((r) => r?.full)
        if (hit) return patch(f, hit.x)
        if (some.includes(undefined)) break
      }
      return f
    } catch { return f }
  }
  /** Fills them from the same feature somewhere else. A constraint's reference never changes, others can. */
  function fill(f, from, any) {
    const have = queries(from)
    for (const [p, x] of blanks(f)) { if (!have.has(p) || !(any || p.startsWith('.constraints'))) return false; Object.assign(x, have.get(p), { nodeId: x.nodeId }) }
    return true
  }
  const kept = new Map()
  const background = (m) => (globalThis.chrome?.runtime?.sendMessage ? chrome.runtime.sendMessage(m).then((r) => r?.ok, () => null) : null)
  async function save(key, feature) { kept.set(key, feature); await background({ do: 'keep', key, feature }) }
  /** Keeps a sketch with outside references, when it's complete. */
  async function remember(path, f) {
    if (f?.constraints && !blanks(f).length && [...queries(f).keys()].some((k) => k.startsWith('.constraints'))) await save(path + f.featureId, f)
  }
  /** A feature that's complete, so it can be sent back. Fills it in the list too. */
  async function whole(t, l, id) {
    const f = find(l, id)
    if (!l.live || !blanks(f).length) return f
    const copy = kept.get(t.path + id) || await background({ do: 'kept', key: t.path + id })
    if (copy && fill(f, copy, false)) return f
    const full = await featureList(t.path, { full: true }).catch((e) => { throw new Error(/limit/.test(e.message) ? `${e.message}. Only "${f.name}" needs this, because it's tied to other geometry and you didn't make it today. Sketches you made can still be changed with set, and so can other features` : e.message) })
    if (!fill(f, find(full, id), true)) throw new Error(`Couldn't read all of "${f.name}", so it wasn't touched. Try again`)
    return f
  }
  const q = encodeURIComponent

  /* ---------- Where things are ---------- */

  const kinds = new Map()
  /** { path, assembly } of a tab in the open document. Without a tab, the one that's open. */
  async function tab(eid) {
    const h = here()
    if (!h) throw new Error('No Onshape document is open in this tab')
    const e = eid || h.eid
    if (!/^[0-9a-f]{24}$/.test(e || '')) throw new Error('Open a Part Studio or an assembly first')
    if (!kinds.has(e)) {
      const list = await get(`/documents/d/${h.did}/${h.wvm}/${h.wid}/elements?elementId=${e}`)
      const kind = list[0]?.elementType
      if (!['PARTSTUDIO', 'ASSEMBLY'].includes(kind)) throw new Error("That tab isn't a Part Studio or an assembly")
      kinds.set(e, kind)
    }
    const assembly = kinds.get(e) === 'ASSEMBLY'
    return { eid: e, assembly, path: `/${assembly ? 'assemblies' : 'partstudios'}/d/${h.did}/${h.wvm}/${h.wid}/e/${e}` }
  }

  async function place() {
    const h = here()
    if (!h) return null
    const [d, tabs] = await Promise.all([get(`/documents/${h.did}`), h.eid ? get(`/documents/d/${h.did}/${h.wvm}/${h.wid}/elements?elementId=${h.eid}`).catch(() => []) : []])
    return { ...h, doc: d.name, tab: tabs[0]?.name ?? null, folder: d.parentId ?? null }
  }

  const who = async () => { const me = await get('/users/sessioninfo'); return { id: me.id ?? null, name: me.name ?? null } }

  /* ---------- Features ---------- */

  const moving = new Set(['nodeId', 'importMicroversion'])
  /** A feature as text, without what Onshape changes by itself. Two equal texts are the
   *  same feature. Sorted, because the database doesn't keep the order of fields. */
  const print = (f) => JSON.stringify(f, (k, v) => (moving.has(k) ? undefined
    // Blank or filled, it's the same reference.
    : k === 'constraints' && Array.isArray(v) ? v.map((c) => ({ ...c, parameters: (c.parameters || []).map(({ queries: _, ...p }) => p) }))
    : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v))
  // Onshape renames a mate by itself when its type changes (Slider 1 became Fastened 10), so a name isn't a change.
  const unnamed = (s) => { try { const { name: _, ...f } = JSON.parse(s); return JSON.stringify(f) } catch { return s } }
  // Nor is a reference that Onshape gives blank because its edge is gone, or that came back.
  function alike(now, was) {
    if (unnamed(print(now)) === unnamed(was)) return true
    const f = structuredClone(now); let w
    try { w = JSON.parse(was) } catch { return false }
    patch(f, w); patch(w, f)
    return unnamed(print(f)) === unnamed(print(w))
  }
  const auto = /^[A-Z][a-z]+( [a-z]+)* \d+$/
  /** Only the sizes. The page and the API write small things differently, so this compares across them. */
  const brief = (f) => JSON.stringify([!!f.suppressed, values(f).filter((v) => v.field === 'expression').map((v) => [v.key, v.value]).sort((a, b) => (a[0] < b[0] ? -1 : 1))])
  const left = (l, id) => ({ left: print(find(l, id)), live: !!l.live, sizes: brief(find(l, id)) })
  // Onshape can still call a feature that's turned off an error.
  const states = (l, status) => { const off = new Set(l.features.filter((f) => f.suppressed).map((f) => f.featureId)); return Object.entries(l.featureStates || {}).filter(([id, s]) => s.featureStatus === status && !off.has(id)).map(([id]) => id) }
  const warned = (l) => states(l, 'WARNING')
  const broken = (l) => states(l, 'ERROR')
  const find = (l, id) => { const f = l.features.find((x) => x.featureId === id); if (!f) throw new Error(`No feature with the id ${id} here`); return f }
  const pack = (l, feature) => ({ btType: 'BTFeatureDefinitionCall-1406', feature, serializationVersion: l.serializationVersion, sourceMicroversion: l.sourceMicroversion, rejectMicroversionSkew: false })

  /** Every value in a feature that can be changed, sketch sizes too. `key` is how set() finds it again. */
  function values(f) {
    const out = []
    const add = (list, before, kind) => { for (const p of list || []) {
      const key = before + p.parameterId
      // Where a dimension's label sits isn't a size, and there are three of those for each real one.
      if (kind && /^label/.test(p.parameterId)) continue
      if ('expression' in p) out.push({ key, value: p.expression, p, field: 'expression', kind })
      else if (p.btType === 'BTMParameterEnum-145' || p.btType === 'BTMParameterBoolean-144') out.push({ key, value: p.value, p, field: 'value' })
    } }
    add(f.parameters, '')
    for (const c of f.constraints || []) if (!c.drivenDimension) add((c.parameters || []).filter((p) => 'expression' in p), (c.entityId || c.nodeId) + '.', String(c.constraintType || 'size').toLowerCase())
    return out
  }

  const short = (l) => {
    const bad = new Set(broken(l))
    return l.features.map((f) => {
      const all = values(f).filter((v) => v.field === 'expression'), some = all.slice(0, 120), kinds = some.filter((v) => v.kind)
      return { id: f.featureId, name: f.name, type: f.featureType, ...(f.suppressed ? { suppressed: true } : {}), ...(bad.has(f.featureId) ? { error: true } : {}), ...(warned(l).includes(f.featureId) ? { warning: l.featureStates[f.featureId].text || true } : {}),
        sizes: Object.fromEntries(some.map((v) => [v.key, v.value])),
        // In a sketch: whether each size is a diameter, a distance, a pattern count...
        ...(kinds.length ? { kinds: Object.fromEntries(kinds.map((v) => [v.key, v.kind])) } : {}),
        ...(all.length > some.length ? { more_sizes: all.length - some.length } : {}) }
    })
  }

  /* ---------- FeatureScript, only to read ---------- */

  function plain(v) {
    if (v === null || typeof v !== 'object') return v
    const x = 'value' in v ? v.value : v
    if (Array.isArray(x)) return x.length && x.every((e) => e && 'key' in e && 'value' in e) ? Object.fromEntries(x.map((e) => [plain(e.key), plain(e.value)])) : x.map(plain)
    return x !== v ? plain(x) : null
  }
  async function script(path, code) {
    const r = await call('POST', `${path}/featurescript`, { script: code })
    const errors = (r.notices || []).filter((n) => n.level === 'ERROR')
    if (errors.length && !r.result) throw new Error('FeatureScript: ' + errors.map((e) => e.message).join('; ').slice(0, 600))
    return { value: plain(r.result), console: r.console || undefined }
  }
  const ABOUT = (ids) => `function(context is Context, queries) {
    var out = [];
    const mm = function(v) { return v / millimeter; };
    for (var id in ${JSON.stringify(ids)}) {
      const e = qTransient(id);
      var r = { "id" : id };
      const f = try silent(evSurfaceDefinition(context, { "face" : e }));
      if (f is Cylinder) { r.kind = "cylinder"; r.diameter = 2 * mm(f.radius); r.at = mapArray(f.coordSystem.origin, mm); r.axis = f.coordSystem.zAxis; }
      else if (f is Plane) { r.kind = "plane"; r.at = mapArray(f.origin, mm); r.normal = f.normal; }
      else if (f != undefined) { r.kind = "other face"; }
      const c = try silent(evCurveDefinition(context, { "edge" : e }));
      if (c is Circle) { r.kind = "circular edge"; r.diameter = 2 * mm(c.radius); r.at = mapArray(c.coordSystem.origin, mm); r.axis = c.coordSystem.zAxis; }
      else if (c != undefined) { r.kind = "edge"; r.length = mm(evLength(context, { "entities" : e })); }
      r.edges = transientQueriesToStrings(evaluateQuery(context, qAdjacent(e, AdjacencyType.EDGE, EntityType.EDGE)));
      r.body = transientQueriesToStrings(evaluateQuery(context, qOwnerBody(e)));
      out = append(out, r);
    }
    return out;
  }`

  /* ---------- Pictures ---------- */

  const VIEWS = ['front', 'back', 'top', 'bottom', 'left', 'right', 'isometric']
  const ISO = '0.612,0.612,0,0,-0.354,0.354,0.866,0,0.707,-0.707,0.707,0'
  async function picture({ tab: eid, view = 'isometric', w = 900, h = 600 } = {}) {
    if (!VIEWS.includes(view)) throw new Error(`Views: ${VIEWS.join(', ')}`)
    const t = await tab(eid)
    const r = await get(`${t.path}/shadedviews?viewMatrix=${q(view === 'isometric' ? ISO : view)}&outputWidth=${w}&outputHeight=${h}&pixelSize=0&edges=show`)
    if (!r.images?.[0]) throw new Error('Onshape gave no picture')
    return r.images[0]
  }

  /* ---------- Looking ---------- */

  const looks = {
    features: async (a) => short(await featureList((await tab(a.tab)).path)),
    // Only to look at, blanks are fine. Changing it fills them in, or refuses.
    feature: async (a) => {
      const t = await tab(a.tab), l = await featureList(t.path), f = find(l, a.feature)
      if (!l.live || !blanks(f).length) return f
      const copy = kept.get(t.path + a.feature) || await background({ do: 'kept', key: t.path + a.feature })
      return copy && fill(f, copy, false) ? f : { ...f, note: 'References with no ids point outside this sketch. They are kept when you change a size with set.' }
    },
    about: async (a) => (await script((await tab(a.tab)).path, ABOUT((a.ids || []).map(String).filter((x) => /^[\w+/=]{2,40}$/.test(x)).slice(0, 40)))).value,
    script: async (a) => {
      const t = await tab(a.tab)
      if (t.assembly) throw new Error('Onshape only runs scripts in a Part Studio. Give the tab id of the Part Studio, or use positions in an assembly')
      return script(t.path, String(a.script))
    },
    tabs: async () => { const h = here(); return (await get(`/documents/d/${h.did}/${h.wvm}/${h.wid}/elements`)).map((e) => ({ id: e.id, name: e.name, type: e.elementType })) },
    parts: async (a) => {
      const h = here(), t = await tab(a.tab)
      return (await get(`/parts/d/${h.did}/${h.wvm}/${h.wid}/e/${t.eid}`)).map((p) => ({ id: p.partId, name: p.name, number: p.partNumber, material: p.material?.displayName ?? null, state: p.state }))
    },
    part: async (a) => { const h = here(), t = await tab(a.tab); return get(`/metadata/d/${h.did}/${h.wvm}/${h.wid}/e/${t.eid}/p/${q(a.part)}`) },
    mass: async (a) => get((await tab(a.tab)).path + '/massproperties'),
    assembly: async (a) => {
      const t = await tab(a.tab)
      if (!t.assembly) throw new Error("That tab isn't an assembly")
      const [d, f] = [await get(t.path), await featureList(t.path)]
      // The same part 33 times is one line with a count, so a big assembly still fits in one answer.
      const group = (list, ids) => {
        const out = new Map()
        for (const i of list) {
          const row = { name: i.name.replace(/ <\d+>$/, ''), count: 0, type: i.type, part: i.partId, document: i.documentId, version: i.documentVersion, from_tab: i.elementId, configuration: i.fullConfiguration || i.configuration, ...(i.isStandardContent ? { onshapeLibrary: true } : {}) }
          const k = JSON.stringify(row), g = out.get(k) || out.set(k, ids ? { ...row, instance_ids: [] } : { name: row.name, count: 0 }).get(k)
          g.count++
          if (ids) g.instance_ids.push(i.id)
          if (i.suppressed) (g.suppressed ??= []).push(i.id)
        }
        return [...out.values()]
      }
      const top = d.rootAssembly.instances, conf = (x) => x.fullConfiguration || x.configuration
      const inside = (d.subAssemblies || []).map((x) => ({ assembly: top.find((i) => i.type === 'Assembly' && i.elementId === x.elementId && conf(i) === conf(x))?.name || 'deeper down', parts: group(x.instances || []) }))
      const idle = /^-?0(\.0*)?( \w+)?$/
      return { total: top.length, parts: group(top, true), ...(inside.length ? { inside_subassemblies: inside } : {}), mates: short(f).map((m) => ({ ...m, sizes: Object.fromEntries(Object.entries(m.sizes).filter(([, v]) => !idle.test(v))) })) }
    },
    /** Where parts are in the assembly, in mm, also the ones hidden behind others. name: a piece of the part's name. */
    positions: async (a) => {
      const t = await tab(a.tab)
      if (!t.assembly) throw new Error("That tab isn't an assembly")
      const d = await get(t.path), all = new Map([d.rootAssembly, ...(d.subAssemblies || [])].flatMap((x) => (x.instances || []).map((i) => [i.id, i])))
      const want = String(a.name || '').trim().toLowerCase()
      if (!want) throw new Error('Give a piece of the part name. Every part at once takes too long')
      const hits = d.rootAssembly.occurrences.map((o) => ({ o, i: all.get(o.path.at(-1)), up: o.path.slice(0, -1).map((x) => all.get(x)?.name || '') }))
        .filter(({ i, up }) => i?.type === 'Part' && !i.suppressed && [i.name, ...up].some((n) => n.toLowerCase().includes(want)))
      if (!hits.length) throw new Error(`No part here has "${a.name}" in its name`)
      const boxes = new Map(), box = (i) => {
        const p = `/parts/d/${i.documentId}/${i.documentVersion ? 'v/' + i.documentVersion : 'm/' + i.documentMicroversion}/e/${i.elementId}/partid/${q(i.partId)}/boundingboxes?configuration=${q(i.fullConfiguration || i.configuration || '')}`
        if (!boxes.has(p)) boxes.set(p, i.documentVersion ? sizeOf(p) : get(p).catch(() => null))
        return boxes.get(p)
      }
      const mm = (x) => Math.round(x * 1e5) / 100, n = (x) => Math.round(x * 1000) / 1000 + 0
      const waiting = new Set(), soon = (i) => Promise.race([box(i), pause(20000).then(() => { waiting.add(i.name); return null })])
      const rows = await Promise.all(hits.slice(0, 60).map(async ({ o, i, up }) => {
        const m = o.transform, b = await soon(i), row = { name: i.name, ...(up.length ? { inside: up.join(' / ') } : {}), id: o.path.join('/') }
        if (b?.lowX !== undefined) ['x', 'y', 'z'].forEach((k, r) => {
          const e = [[b.lowX, b.highX], [b.lowY, b.highY], [b.lowZ, b.highZ]].map(([lo, hi], c) => [m[r * 4 + c] * lo, m[r * 4 + c] * hi].sort((u, v) => u - v))
          row[k] = [mm(m[r * 4 + 3] + e[0][0] + e[1][0] + e[2][0]), mm(m[r * 4 + 3] + e[0][1] + e[1][1] + e[2][1])]
        })
        else row.origin = [mm(m[3]), mm(m[7]), mm(m[11])]
        return { ...row, own_z_points: [n(m[2]), n(m[6]), n(m[10])] }
      }))
      return { ...(waiting.size ? { still_measuring: [...waiting], how: 'Onshape is slow with these the first time. Look again in half a minute, meanwhile origin is where they are' } : {}), note: 'x, y and z are from-to in mm, in the assembly. A box is bigger than the part when the part is turned at an angle. Copies whose own_z_points are opposite face opposite ways', total: hits.length, parts: rows }
    },
    versions: async () => (await get(`/documents/d/${here().did}/versions`)).map((v) => ({ id: v.id, name: v.name, description: v.description, at: v.createdAt })),
    compare: async (a) => {
      const h = here(), t = await tab(a.tab)
      if (t.assembly) throw new Error('Onshape only compares Part Studios')
      return get(`/partstudios/d/${h.did}/v/${q(a.version)}/e/${t.eid}/compare?${a.other ? `versionId=${q(a.other)}` : `workspaceId=${h.wid}`}`)
    },
    comments: async () => {
      const c = await get(`/comments?did=${here().did}`)
      return (c.items || c).map((x) => ({ id: x.id, text: x.message, by: x.user?.name, at: x.createdAt, resolved: !!x.resolvedAt, tab: x.elementId, on: x.elementQuery || x.elementFeature || null, replies: x.replyCount }))
    },
    picture,
    prints: async (a) => {
      const out = {}
      for (const eid of [...new Set(a.features.map((x) => x.tab))]) {
        const l = await tab(eid).then((t) => featureList(t.path)).catch(() => null)
        for (const x of a.features.filter((y) => y.tab === eid)) { const f = l?.features.find((y) => y.featureId === x.feature); out[x.feature] = f ? brief(f) : null }
      }
      return out
    },
  }

  /* ---------- Changing ---------- */

  const MINE = 'Claude: '
  const mine = (name) => (String(name || 'edit').startsWith(MINE) ? String(name) : MINE + (name || 'edit'))
  function writable() {
    const h = here()
    if (!h) throw new Error('No Onshape document is open in this tab')
    if (h.wvm !== 'w') throw new Error("This is a saved version, so it can't be changed. Open the workspace")
    return h
  }
  const at = (t, id) => `${t.path}/features/featureid/${q(id)}`

  // Most mates have a hidden connector inside. When a mate is changed from outside, Onshape gives that one a new
  // id while the mate still points at the old one, so the mate breaks, even when nothing in it changed. So the
  // connector gets a feature of its own first, in the same place, and nothing moves.
  const inside = (t, f) => (t.assembly && f.mateConnectors?.length ? f.mateConnectors : [])
  async function points(t, l, f) {
    const made = new Map()
    try {
      for (const [i, m] of inside(t, f).entries()) {
        const x = await call('POST', t.path + '/features', pack(l, { ...bare(m), implicit: false, isHidden: true, name: `${MINE}point${i ? ` ${i + 1}` : ''} of ${f.name}` }))
        made.set(m.featureId, { id: x.feature.featureId, name: x.feature.name, was: print(m) })
        if (x.featureState?.featureStatus === 'ERROR') throw Object.assign(new Error(`Onshape can't change "${f.name}" from outside, because of the connector inside it. Change this one by hand`), { crash: true })
      }
    } catch (e) { await unmake(t, made); throw e }
    return made
  }
  const unmake = async (t, made) => { for (const x of made.values()) await call('DELETE', at(t, x.id)) }
  /** The feature with those connectors instead of the same ones inside it. */
  function onto(f, made) {
    const same = (f.mateConnectors || []).filter((m) => made.get(m.featureId)?.was === print(m))
    if (!same.length) return f
    let s = JSON.stringify({ ...f, mateConnectors: f.mateConnectors.filter((m) => !same.includes(m)) })
    for (const m of same) s = s.replaceAll(JSON.stringify(m.featureId), JSON.stringify(made.get(m.featureId).id))
    return JSON.parse(s)
  }
  // Those connectors stay when their mate is taken back, for "Bring it back". While nothing uses one it's turned off,
  // so it can't fail or show, and it goes on again right before something that uses it.
  const isPoint = (f) => f.name?.startsWith(`${MINE}point`) && / of /.test(f.name)
  const turnPoint = (t, l, f, suppressed) => call('POST', at(t, f.featureId), pack(l, { ...f, suppressed }))
  async function wake(t, l, f) {
    if (!t.assembly) return
    const s = JSON.stringify(f)
    for (const x of l.features) if (isPoint(x) && x.suppressed && s.includes(JSON.stringify(x.featureId))) await turnPoint(t, l, x, false)
  }
  async function tidy(t) {
    if (!t.assembly) return
    const l = await featureList(t.path), used = l.features.filter((f) => !isPoint(f)).map((f) => JSON.stringify(f)).join('')
    for (const x of l.features) if (isPoint(x) && !x.suppressed && !used.includes(JSON.stringify(x.featureId))) await turnPoint(t, l, x, true)
  }
  async function put(t, l, f, made) {
    await wake(t, l, f)
    made ??= await points(t, l, f)
    try { return await call('POST', at(t, f.featureId), pack(l, onto(f, made))) } catch (e) { await unmake(t, made); throw e }
  }

  /** Stops when someone else changed the feature after Claude did. */
  function untouched(l, u) {
    const now = find(l, u.feature.featureId)
    // Compared in full when both came from the same place, otherwise by the sizes.
    const same = !u.left || (!!u.live === !!l.live ? alike(now, u.left) : !u.sizes || brief(now) === u.sizes)
    if (!same) throw new Error(`Someone changed "${now.name}" after Claude did. Undo would take that back too`)
  }

  /** Takes back what was just sent, without reading anything. */
  const back = (t, before, u) => (u.t === 'remove' ? call('DELETE', at(t, u.id))
    : u.t === 'set' ? put(t, before, u.feature)
      : call('POST', t.path + '/features', pack(before, bare(u.feature))))
  const bare = ({ featureId: _, nodeId: __, ...rest }) => rest

  // A part from a version never changes, and Onshape can take 50 seconds to measure one, so that's done once.
  const sizes = new Map()
  function sizeOf(p) {
    if (!sizes.has(p)) sizes.set(p, (async () => {
      const had = await background({ do: 'kept', key: p, where: 'boxes' })
      if (had) return had
      const b = await get(p)
      if (b?.lowX !== undefined) await background({ do: 'keep', key: p, feature: b, where: 'boxes' })
      return b
    })().catch(() => { sizes.delete(p); return null }))
    return sizes.get(p)
  }

  /** What fails in the assemblies of this document. A part that changes can break mates in a tab nobody is looking at. */
  async function around() {
    const h = here(), all = await get(`/documents/d/${h.did}/${h.wvm}/${h.wid}/elements`).catch(() => [])
    return Promise.all(all.filter((e) => e.elementType === 'ASSEMBLY').slice(0, 6).map(async (e) => {
      const l = await Promise.race([tab(e.id).then((t) => featureList(t.path)).catch(() => null), pause(8000).then(() => null)])
      return { name: e.name, fails: l && [...broken(l), ...warned(l)].map((id) => ({ id, name: find(l, id).name })) }
    }))
  }
  const newly = (was, now) => now.flatMap((a, i) => (a.fails && was[i]?.fails ? a.fails.filter((x) => !was[i].fails.some((y) => y.id === x.id)).map((x) => `${a.name}: ${x.name}`) : []))

  /** Sends one feature change and checks the whole tab after it. If something new breaks, takes it back. */
  async function guarded(t, before, send, undoOf, sent) {
    const asm = t.assembly ? [] : await around()
    const was = new Set(broken(before)), warnedBefore = new Set(warned(before))
    const r = await send()
    const undo = undoOf(r)
    let after
    try { after = await featureList(t.path, { settle: true }) } catch (e) {
      // Without this check the edit can't be trusted, so it goes back right away, with no more reading.
      await back(t, before, undo)
      throw new Error(`Couldn't check the edit, so it was taken back. ${e.message}`)
    }
    const bad = broken(after).filter((id) => !was.has(id))
    const own = r?.feature?.featureId && r.featureState?.featureStatus === 'ERROR' ? [r.feature.featureId] : []
    // A new warning on the feature that was changed means something in it got lost.
    const warnings = warned(after).filter((id) => !warnedBefore.has(id)), lost = undo.t === 'set' ? warnings.filter((id) => id === undo.feature.featureId) : []
    const all = [...new Set([...own, ...bad, ...lost])]
    if (all.length) {
      const names = all.map((id) => after.features.find((f) => f.featureId === id)?.name || id).join(', ')
      await back(t, before, undo)
      throw new Error(`It made these fail, so it was taken back: ${names}`)
    }
    // What was just sent is complete, so the next change to it doesn't need a limited read.
    if (r?.feature) { await remember(t.path, r.feature); if (sent && blanks(r.feature).length) await remember(t.path, { ...sent, featureId: r.feature.featureId }) }
    const name = (id) => after.features.find((f) => f.featureId === id)?.name || id
    const mates = asm.length ? newly(asm, await around()) : [], unread = asm.filter((a) => !a.fails).map((a) => a.name)
    return { undo, after, feature: r?.feature, more: { ...(mates.length ? { now_failing_in_assembly: mates } : {}), ...(unread.length ? { assemblies_not_checked: unread } : {}), ...(warnings.length ? { new_warnings: warnings.map((id) => `${name(id)}: ${after.featureStates[id].text || 'warning'}`) } : {}) } }
  }

  async function setFeature(t, before, next) {
    let old = await heal(t, structuredClone(await whole(t, before, next.featureId)))
    if (!fill(next, old, true)) throw new Error('Some references in it are blank. Read the feature again and keep them')
    const made = await points(t, before, next)
    next = onto(next, made); old = onto(old, made)
    const r = await guarded(t, before, () => put(t, before, next, made),
      () => ({ t: 'set', eid: t.eid, feature: old }), next)
    Object.assign(r.undo, left(r.after, next.featureId))
    return { undo: r.undo, result: { changed: next.name, ...(made.size ? { note: `The connector inside it is now a hidden feature of its own (${[...made.values()].map((x) => x.name).join(', ')}), in the same place, because Onshape breaks the mate otherwise. Keep it` } : {}), ...r.more } }
  }
  async function addFeature(t, feature) {
    const before = await featureList(t.path)
    const { featureId: _, nodeId: __, ...rest } = feature
    const r = await guarded(t, before, () => call('POST', t.path + '/features', pack(before, { ...rest, name: mine(feature.name) })),
      (x) => ({ t: 'remove', eid: t.eid, id: x.feature.featureId }), rest)
    return { undo: r.undo, result: { added: r.feature.name, id: r.feature.featureId, ...r.more } }
  }

  const ids = (list) => { const x = (list || []).map(String); if (!x.length) throw new Error('Give the ids of the edges'); return { btType: 'BTMParameterQueryList-148', parameterId: 'entities', queries: [{ btType: 'BTMIndividualQuery-138', deterministicIds: x }] } }
  const size = (parameterId, mm) => { if (!(+mm > 0)) throw new Error('Give a size in mm above 0'); return { btType: 'BTMParameterQuantity-147', parameterId, expression: `${+mm} mm`, isInteger: false } }
  const bool = (parameterId, value) => ({ btType: 'BTMParameterBoolean-144', parameterId, value })
  const pick = (parameterId, enumName, value) => ({ btType: 'BTMParameterEnum-145', parameterId, namespace: '', enumName, value })
  const base = (featureType, name, parameters) => ({ btType: 'BTMFeature-134', featureType, name, namespace: '', suppressed: false, parameters })

  async function property(path, name, value) {
    const m = await get(path), p = m.properties?.find((x) => x.name === name)
    if (!p) throw new Error(`No property called ${name}. There is: ${(m.properties || []).map((x) => x.name).join(', ')}`)
    if (p.editable === false) throw new Error(`Onshape doesn't let ${name} be changed`)
    await call('POST', path, { properties: [{ propertyId: p.propertyId, value }] })
    return { t: 'property', path, name, value: p.value ?? '' }
  }

  const edits = {
    /** values: { key: new value }, with the keys that `features` or `feature` show. */
    async set(a) {
      const t = await tab(a.tab), l = await featureList(t.path), next = structuredClone(await whole(t, l, a.feature))
      const have = values(next)
      for (const [key, value] of Object.entries(a.values || {})) {
        const v = have.find((x) => x.key === key)
        if (!v) throw new Error(`${next.name} has no value called ${key}. There is: ${have.map((x) => x.key).join(', ')}`)
        if (/^(diameter|radius|length|distance)$/.test(v.kind) && (/^\s*-/.test(value) || parseFloat(value) === 0)) throw new Error(`${key} is a ${v.kind}, so it has to be above 0`)
        v.p[v.field] = value
      }
      if (print(next) === print(find(l, a.feature))) throw new Error('Those are already the values')
      return setFeature(t, l, next)
    },
    async replace(a) {
      const t = await tab(a.tab)
      if (!a.definition?.featureId) throw new Error("Send the whole feature, with its featureId")
      return setFeature(t, await featureList(t.path), a.definition)
    },
    async add(a) {
      if (!a.definition?.btType) throw new Error('Send the whole feature, with its btType')
      return addFeature(await tab(a.tab), { ...a.definition, name: a.name || a.definition.name })
    },
    async chamfer(a) {
      return addFeature(await tab(a.tab), base('chamfer', a.name || 'chamfer', [ids(a.ids), pick('chamferType', 'ChamferType', 'EQUAL_OFFSETS'), size('width', a.size), bool('tangentPropagation', a.tangent ?? false)]))
    },
    async fillet(a) {
      return addFeature(await tab(a.tab), base('fillet', a.name || 'fillet', [ids(a.ids), size('radius', a.size), bool('tangentPropagation', a.tangent ?? true)]))
    },
    /** Deletes only what Claude made. Anything else is turned off, so its place in the list and what uses it stay. */
    async remove(a) {
      const t = await tab(a.tab), l = await featureList(t.path), f = await whole(t, l, a.feature)
      if (!f.name.startsWith(MINE)) { const r = await setFeature(t, l, { ...structuredClone(f), suppressed: true }); return { undo: r.undo, result: { suppressed: f.name } } }
      const r = await guarded(t, l, () => call('DELETE', at(t, a.feature)), () => ({ t: 'add', eid: t.eid, feature: f }))
      return { undo: r.undo, result: { deleted: f.name, ...r.more } }
    },
    async rename_version(a) {
      const v = (await get(`/documents/d/${here().did}/versions`)).find((x) => x.id === a.version)
      if (!v) throw new Error('No version with that id in this document')
      const undo = await setVersion(v.id, a.name, a.description)
      return { undo, result: { was: v.name, now: a.name ?? v.name } }
    },
    async save_version(a) {
      const h = here()
      const v = await call('POST', `/documents/d/${h.did}/versions`, { documentId: h.did, workspaceId: h.wid, name: String(a.name), description: a.description || '' })
      return { undo: null, result: { saved: v.name, id: v.id, note: "A saved version can't be undone" } }
    },
    /** A part's property, like Name, Part number or Material. */
    async property(a) {
      const h = here(), t = await tab(a.tab)
      return { undo: await property(`/metadata/d/${h.did}/w/${h.wid}/e/${t.eid}/p/${q(a.part)}`, a.property, a.value), result: { changed: a.property } }
    },
    async insert(a) {
      const t = await tab(a.tab)
      if (!t.assembly) throw new Error("That tab isn't an assembly")
      const from = { documentId: a.document, versionId: a.version, elementId: a.from_tab, partId: a.part, configuration: a.configuration, isAssembly: !!a.is_assembly && !a.part, isWholePartStudio: false }
      return insert(t, from)
    },
    async suppress(a) {
      const t = await tab(a.tab)
      if (!t.assembly) throw new Error("That tab isn't an assembly")
      const off = a.on !== false, ids = [...new Set((a.ids || []).map(String))], before = await instances(t)
      const gone = ids.filter((id) => !before.has(id))
      if (!ids.length || gone.length) throw new Error(ids.length ? `Not in this assembly: ${gone.slice(0, 5).join(', ')}. Read the assembly again` : 'Which parts? Send instance_ids')
      const was = Object.fromEntries(ids.map((id) => [id, !!before.get(id).suppressed]))
      await turnTo(t, Object.fromEntries(ids.map((id) => [id, off])))
      const after = await instances(t)
      // Turning off a part that a replicate or pattern copies takes away every copy, and what's copied with it.
      const side = [...before.values()].filter((i) => !(i.id in was) && !i.suppressed && (!after.has(i.id) || after.get(i.id).suppressed))
      for (const i of side) was[i.id] = false
      const also = tally(side)
      if (side.length && !a.others_ok) {
        await turnTo(t, was)
        const seeds = [...new Set(ids.filter((id) => after.get(id)?.suppressed).map((id) => before.get(id).name))].slice(0, 6).join(', ')
        throw new Error(`Taken back, because these went away too: ${also}. A replicate or pattern copies them together with ${seeds}. Leave those out of instance_ids and only their copies go off, or ask the person and send others_ok: true`)
      }
      return { undo: { t: 'suppress', eid: t.eid, was }, result: { [off ? 'off' : 'on']: ids.length, ...(also ? { also_off: also } : {}) } }
    },
  }

  async function setVersion(vid, name, description) {
    const path = `/metadata/d/${here().did}/v/${vid}`, was = {}
    if (name !== undefined) was.name = (await property(path, 'Name', name)).value
    if (description !== undefined) was.description = (await property(path, 'Description', description)).value
    return { t: 'version', vid, ...was }
  }
  async function insert(t, from) {
    const known = new Set((await get(t.path)).rootAssembly.instances.map((x) => x.id))
    await call('POST', t.path + '/instances', from)
    const fresh = (await get(t.path)).rootAssembly.instances.filter((x) => !known.has(x.id))
    if (!fresh.length) throw new Error('Onshape accepted it, but nothing new is in the assembly')
    return { undo: { t: 'take-out', eid: t.eid, ids: fresh.map((x) => x.id), from }, result: { inserted: fresh.map((x) => ({ id: x.id, name: x.name })), note: "It isn't mated yet" } }
  }
  const instances = async (t) => new Map((await get(t.path)).rootAssembly.instances.map((i) => [i.id, i]))
  const tally = (list) => {
    const n = {}
    for (const i of list) { const k = i.name.replace(/ <\d+>$/, ''); n[k] = (n[k] || 0) + 1 }
    return Object.entries(n).map(([k, v]) => `${v}x ${k}`).join(', ')
  }
  /** Turns parts off (true) or on (false) and checks it really happened. Copies of a part only come back
   *  once that part is on, still turned off themselves, so it can take a few rounds. */
  async function turnTo(t, want) {
    for (let round = 0; ; round++) {
      const now = await instances(t), ids = Object.keys(want)
      const on = ids.filter((id) => want[id] === false && now.get(id)?.suppressed), off = ids.filter((id) => want[id] === true && now.has(id) && !now.get(id).suppressed)
      if (!on.length && !off.length) {
        const lost = ids.filter((id) => want[id] === false && !now.has(id))
        if (lost.length) throw new Error(`${lost.length} parts didn't come back on. Use Onshape's own undo`)
        return
      }
      if (round > 4) throw new Error("Onshape didn't turn all the parts on or off. Check the assembly")
      if (on.length) await call('POST', t.path + '/modify', { unsuppressInstances: on })
      if (off.length) await call('POST', t.path + '/modify', { suppressInstances: off })
    }
  }

  /** Takes one edit back and returns the record that brings it back. */
  async function revert(u, force = false, known = new Map()) {
    writable()
    if (u.t === 'property') return property(u.path, u.name, u.value)
    if (u.t === 'version') return setVersion(u.vid, u.name, u.description)
    const t = await tab(u.eid)
    if (u.t === 'suppress') {
      const want = u.was || Object.fromEntries(u.ids.map((id) => [id, u.on])), now = await instances(t)
      // null is a copy that isn't there now, because the part it copies is off.
      const was = Object.fromEntries(Object.keys(want).map((id) => [id, now.has(id) ? !!now.get(id).suppressed : null]))
      await turnTo(t, want)
      return { t: 'suppress', eid: t.eid, was }
    }
    if (u.t === 'take-out') { for (const id of u.ids) await call('DELETE', `${t.path}/instance/nodeid/${q(id)}`); return { t: 'insert', eid: t.eid, from: u.from } }
    if (u.t === 'insert') return (await insert(t, u.from)).undo
    const l = await featureList(t.path)
    if (u.t === 'remove') {
      if (!l.features.some((x) => x.featureId === u.id)) throw new Error('That feature is already gone')
      // Without the complete feature there's no "Bring it back", but undo never waits for it.
      const f = await whole(t, l, u.id).then((x) => patch(structuredClone(x), known.get(u.id)), () => null)
      await call('DELETE', at(t, u.id))
      return f && { t: 'add', eid: t.eid, feature: f }
    }
    if (u.t === 'add') {
      await wake(t, l, u.feature)
      const r = await call('POST', t.path + '/features', pack(l, bare(u.feature))), id = r.feature.featureId
      if (r.featureState?.featureStatus === 'ERROR') { await call('DELETE', at(t, id)); throw new Error(`"${u.feature.name}" doesn't work any more, so it wasn't added`) }
      await remember(t.path, { ...u.feature, featureId: id })
      return { t: 'remove', eid: t.eid, id, was: u.feature.featureId }
    }
    if (u.t === 'set') {
      const now = structuredClone(find(l, u.feature.featureId))
      if (!force) untouched(l, u)
      // Without the complete feature there's no "bring it back", but undo still works.
      const redo = await whole(t, l, now.featureId).then((f) => patch(structuredClone(f), known.get(f.featureId)), () => null)
      // A name that a person gave it since then stays.
      const old = u.left && JSON.parse(u.left).name, theirs = old && now.name !== old && !auto.test(now.name)
      await put(t, l, theirs ? { ...u.feature, name: now.name } : u.feature)
      known.set(now.featureId, u.feature)
      // It's back already. Not being able to read it again only means redo can't check for others' changes.
      const after = await featureList(t.path, { settle: true }).catch(() => null)
      return redo && { t: 'set', eid: t.eid, feature: redo, ...(after ? left(after, u.feature.featureId) : {}) }
    }
    throw new Error("Don't know how to take that back")
  }

  /** Takes back (or brings back) several edits in order: all of them, or none.
   *  Onshape gives a feature that's added again a new id, so the edits after it are pointed at that one. */
  async function revertAll(list, force = false) {
    const ids = new Map(), point = (u) => { let s = JSON.stringify(u); for (const [a, b] of ids) s = s.replaceAll(a, b); return JSON.parse(s) }
    const known = new Map(), done = [], step = async (u, f) => { const r = await revert(point(u), f, known); if (r?.was && r.t === 'remove') ids.set(r.was, r.id); return r }
    // What worked before has to work after. Without a list to compare, undo still goes on.
    const tabs = [...new Set(list.filter((u) => ['add', 'remove', 'set'].includes(u.t)).map((u) => u.eid))]
    const fails = (o) => Promise.all(tabs.map(async (eid) => { try { const l = await featureList((await tab(eid)).path, o); return broken(l).map((id) => ({ id, name: find(l, id).name })) } catch { return null } }))
    const before = await fails()
    // Every reference as it is now, because they go blank one by one while the parts change.
    for (const eid of tabs) { const t = await tab(eid); if (t.assembly) for (const f of (await featureList(t.path)).features) known.set(f.featureId, structuredClone(f)) }
    const news = (after) => after.flatMap((l, i) => (l && before[i] ? l.filter((x) => !before[i].some((y) => y.id === x.id)).map((x) => `"${x.name}"`) : []))
    const breaks = (names) => { if (names.length) throw new Error(`This would break ${names.join(', ')}, which was made later. Undo that first`) }
    // A feature that's gone can't get its old id back. So when something else could use it, it's only turned off
    // until everything is taken back and still works, and deleted after that.
    const loose = new Set(await Promise.all(tabs.map(async (eid) => {
      const t = await tab(eid), l = await featureList(t.path).catch(() => null), gone = list.filter((u) => u.t === 'remove' && u.eid === eid).map((u) => u.id)
      const at0 = l ? l.features.findIndex((f) => gone.includes(f.featureId)) : -1
      return at0 >= 0 && (t.assembly || list.some((u) => u.eid !== eid) || !l.features.slice(at0).every((f) => gone.includes(f.featureId))) ? eid : null
    })))
    // Onshape crashes on a feature that points at something that isn't there yet, like a mate on an edge a chamfer
    // took away, and a connector there fails. So that step waits for the others, and so do the ones after it on the same feature.
    const inTurn = async (order, act) => {
      const later = [], on = (i) => list[i].t === 'set' && list[i].feature.featureId
      let why
      for (const i of order) {
        if (on(i) && later.some((x) => on(x) === on(i))) { later.push(i); continue }
        try { await act(i) } catch (e) { if (!e.crash || !on(i)) throw e; why = e; later.push(i) }
      }
      if (later.length === order.length && later.length) throw why
      if (later.length) await inTurn(later, act)
    }
    // Looked at before anything is touched, because Onshape rewrites some mates by itself while the parts change.
    const checked = new Set()
    if (!force) {
      const seen = new Set()
      for (const [i, u] of list.entries()) {
        if (u.t !== 'set' || seen.has(u.feature.featureId)) continue
        seen.add(u.feature.featureId)
        const l = await featureList((await tab(u.eid)).path)
        // One that isn't there comes back in an earlier step, and is looked at then.
        if (l.features.some((f) => f.featureId === u.feature.featureId)) { untouched(l, u); checked.add(i) }
      }
    }
    const off = new Map(), went = []
    let at1 = null
    try {
      await inTurn([...list.keys()], async (i) => {
        at1 = i
        const u = point(list[i])
        if (u.t === 'remove' && loose.has(u.eid)) {
          const t = await tab(u.eid), l = await featureList(t.path)
          const f = l.features.some((x) => x.featureId === u.id) && await whole(t, l, u.id).then((x) => patch(structuredClone(x), known.get(u.id)), () => null)
          if (f) {
            off.set(i, { t, f })
            if (!f.suppressed) await call('POST', at(t, u.id), pack(l, { ...f, suppressed: true }))
            done[i] = { t: 'add', eid: t.eid, feature: f }; went.push(i); return
          }
        }
        done[i] = await step(list[i], force || checked.has(i)); went.push(i)
      })
      at1 = null
      for (const eid of tabs) await tidy(await tab(eid))
      breaks(news(await fails({ settle: true })))
      for (const [i, { t, f }] of [...off]) { await call('DELETE', at(t, f.featureId)); off.delete(i) }
    } catch (e) {
      const again = [...list], lost = () => new Error(`${e.message}. Part of it is already changed and couldn't be put back. Use Onshape's own undo`)
      // One that was being turned off when it failed isn't in `done` yet.
      const late = at1 !== null && !went.includes(at1) && off.get(at1)
      if (late) await put(late.t, await featureList(late.t.path), late.f).catch(() => { throw lost() })
      await inTurn(went.reverse(), async (i) => {
        if (!done[i]) throw 0
        const x = off.get(i)
        if (x) await put(x.t, await featureList(x.t.path), x.f)
        else again[i] = await step(done[i], true)
      }).catch(() => { throw lost() })
      for (const eid of tabs) await tab(eid).then(tidy).catch(() => {})
      // What was put back can have new ids, so the records have to follow.
      throw Object.assign(e, ids.size ? { records: again.map((r) => r && point(r)), ids: [...ids] } : {})
    }
    // An early record can hold an id that changed later on.
    return { records: done.map((r) => r && point(r)), ids: [...ids] }
  }

  return {
    here, place, who, picture, revert, revertAll,
    /** { left, until }, or null when we haven't asked today. */
    reads: () => reads,
    versions: looks.versions,
    async look(op, args = {}) { if (!Object.hasOwn(looks, op)) throw new Error(`Can't look at "${op}"`); return looks[op](args) },
    async edit(op, args = {}) {
      if (!Object.hasOwn(edits, op)) throw new Error(`Can't do "${op}"`)
      if (CONFIG.CHANGES === false && !['rename_version', 'save_version'].includes(op)) throw new Error("Claude doesn't change designs any more, it only checks them")
      const h = writable()
      if (CONFIG.ONLY_COPIES) { const d = await get(`/documents/${h.did}`); if (!/copy|^\s*exten[ts]ion test\s*$/i.test(d.name)) throw new Error('For now Claude only changes documents with "copy" in their name, and "extention test"') }
      return edits[op](args)
    },
  }
})()
