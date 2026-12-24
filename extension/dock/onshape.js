// Everything the dock can do in Onshape, from the open tab, with the login that's signed in there.
// Reading is free to use. Changing goes through edit(), which only knows the operations below.
// Every edit gives back a record that takes it back, and taking it back gives one that redoes it.
const Onshape = (() => {
  const API = location.origin + '/api/v15'

  function here() {
    const m = location.pathname.match(/^\/documents\/([0-9a-f]{24})\/([wvm])\/([0-9a-f]{24})(?:\/e\/([0-9a-f]{24}))?/)
    return m && { did: m[1], wvm: m[2], wid: m[3], eid: m[4] ?? null }
  }

  async function call(method, path, body, tries = 0) {
    const headers = { Accept: 'application/json' }
    if (method !== 'GET') {
      const token = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]*)/)
      if (token) headers['X-XSRF-TOKEN'] = decodeURIComponent(token[1])
      if (body !== undefined) headers['Content-Type'] = 'application/json'
    }
    const r = await fetch(API + path, { method, headers, credentials: 'include', body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await r.text()
    if (!r.ok) {
      if (r.status === 429) {
        const wait = +r.headers.get('retry-after') || 60
        if (wait <= 20 && tries < 3) { await new Promise((ok) => setTimeout(ok, wait * 1000)); return call(method, path, body, tries + 1) }
        const left = wait < 90 ? 'a minute' : wait < 5400 ? `${Math.ceil(wait / 60)} minutes` : `${Math.round(wait / 3600)} hours`
        throw new Error(`Onshape's limit for this kind of request is used up. It opens again in about ${left}. Trying again before that won't help`)
      }
      const why = { 401: "Onshape says you're signed out", 403: "Your Onshape account isn't allowed to do that" }[r.status]
      throw new Error(`${why || `Onshape answered ${r.status}`}: ${text.slice(0, 400)}`)
    }
    try { return JSON.parse(text) } catch { return text }
  }
  const get = (path) => call('GET', path)

  // Onshape lets one account read feature lists only about 100 times a day (found on 24 Dec 2026),
  // so a list is read again only after something in the document changed.
  const lists = new Map()
  async function featureList(path) {
    const h = here()
    const now = h.wvm === 'w' ? (await get(`/documents/d/${h.did}/w/${h.wid}/currentmicroversion`)).microversion : h.wid
    const kept = lists.get(path)
    // The point in history is asked for first, so a change in between only means reading again.
    if (now && kept?.at === now) return structuredClone(kept.list)
    const list = await get(path + '/features')
    lists.set(path, { at: now, list })
    return structuredClone(list)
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
    : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v))
  const broken = (l) => Object.entries(l.featureStates || {}).filter(([, s]) => s.featureStatus === 'ERROR').map(([id]) => id)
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
      return { id: f.featureId, name: f.name, type: f.featureType, ...(f.suppressed ? { suppressed: true } : {}), ...(bad.has(f.featureId) ? { error: true } : {}),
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
    feature: async (a) => find(await featureList((await tab(a.tab)).path), a.feature),
    about: async (a) => (await script((await tab(a.tab)).path, ABOUT((a.ids || []).map(String).filter((x) => /^[\w+/=]{2,40}$/.test(x)).slice(0, 40)))).value,
    script: async (a) => script((await tab(a.tab)).path, String(a.script)),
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
      return { parts: d.rootAssembly.instances.map((i) => ({ id: i.id, name: i.name, type: i.type, partId: i.partId, document: i.documentId, version: i.documentVersion, tab: i.elementId, configuration: i.fullConfiguration || i.configuration, ...(i.isStandardContent ? { onshapeLibrary: true } : {}), ...(i.suppressed ? { suppressed: true } : {}) })), mates: short(f) }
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
        for (const x of a.features.filter((y) => y.tab === eid)) { const f = l?.features.find((y) => y.featureId === x.feature); out[x.feature] = f ? print(f) : null }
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

  /** Takes back what was just sent, without reading anything. */
  const back = (t, before, u) => (u.t === 'remove' ? call('DELETE', at(t, u.id))
    : u.t === 'set' ? call('POST', at(t, u.feature.featureId), pack(before, u.feature))
      : call('POST', t.path + '/features', pack(before, bare(u.feature))))
  const bare = ({ featureId: _, nodeId: __, ...rest }) => rest

  /** Sends one feature change and checks the whole tab after it. If something new breaks, takes it back. */
  async function guarded(t, before, send, undoOf) {
    const was = new Set(broken(before))
    const r = await send()
    const undo = undoOf(r)
    let after
    try { after = await featureList(t.path) } catch (e) {
      // Without this check the edit can't be trusted, so it goes back right away, with no more reading.
      await back(t, before, undo)
      throw new Error(`Couldn't check the edit, so it was taken back. ${e.message}`)
    }
    const bad = broken(after).filter((id) => !was.has(id))
    const own = r?.feature?.featureId && r.featureState?.featureStatus === 'ERROR' ? [r.feature.featureId] : []
    const all = [...new Set([...own, ...bad])]
    if (all.length) {
      const names = all.map((id) => after.features.find((f) => f.featureId === id)?.name || id).join(', ')
      await back(t, before, undo)
      throw new Error(`It made these fail, so it was taken back: ${names}`)
    }
    return { undo, after, feature: r?.feature }
  }

  async function setFeature(t, before, next) {
    const old = find(before, next.featureId)
    const r = await guarded(t, before, () => call('POST', at(t, next.featureId), pack(before, next)),
      () => ({ t: 'set', eid: t.eid, feature: old }))
    r.undo.left = print(find(r.after, next.featureId))
    return { undo: r.undo, result: { changed: next.name } }
  }
  async function addFeature(t, feature) {
    const before = await featureList(t.path)
    const { featureId: _, nodeId: __, ...rest } = feature
    const r = await guarded(t, before, () => call('POST', t.path + '/features', pack(before, { ...rest, name: mine(feature.name) })),
      (x) => ({ t: 'remove', eid: t.eid, id: x.feature.featureId }))
    return { undo: r.undo, result: { added: r.feature.name, id: r.feature.featureId } }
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
      const t = await tab(a.tab), l = await featureList(t.path), next = structuredClone(find(l, a.feature))
      const have = values(next)
      for (const [key, value] of Object.entries(a.values || {})) {
        const v = have.find((x) => x.key === key)
        if (!v) throw new Error(`${next.name} has no value called ${key}. There is: ${have.map((x) => x.key).join(', ')}`)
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
      const t = await tab(a.tab), l = await featureList(t.path), f = find(l, a.feature)
      if (!f.name.startsWith(MINE)) { const r = await setFeature(t, l, { ...structuredClone(f), suppressed: true }); return { undo: r.undo, result: { suppressed: f.name } } }
      const r = await guarded(t, l, () => call('DELETE', at(t, a.feature)), () => ({ t: 'add', eid: t.eid, feature: f }))
      return { undo: r.undo, result: { deleted: f.name } }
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
      const from = { documentId: a.document, versionId: a.version, elementId: a.from_tab, partId: a.part, configuration: a.configuration, isAssembly: !!a.is_assembly, isWholePartStudio: false }
      return insert(t, from)
    },
    async suppress(a) {
      const t = await tab(a.tab)
      if (!t.assembly) throw new Error("That tab isn't an assembly")
      return { undo: await suppress(t, a.ids, a.on !== false), result: { [a.on === false ? 'on' : 'off']: a.ids.length } }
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
  async function suppress(t, list, on) {
    await call('POST', t.path + '/modify', { [on ? 'suppressInstances' : 'unsuppressInstances']: list })
    return { t: 'suppress', eid: t.eid, ids: list, on: !on }
  }

  /** Takes one edit back and returns the record that brings it back. */
  async function revert(u, force = false) {
    writable()
    if (u.t === 'property') return property(u.path, u.name, u.value)
    if (u.t === 'version') return setVersion(u.vid, u.name, u.description)
    const t = await tab(u.eid)
    if (u.t === 'suppress') return suppress(t, u.ids, u.on)
    if (u.t === 'take-out') { for (const id of u.ids) await call('DELETE', `${t.path}/instance/nodeid/${q(id)}`); return { t: 'insert', eid: t.eid, from: u.from } }
    if (u.t === 'insert') return (await insert(t, u.from)).undo
    const l = await featureList(t.path)
    if (u.t === 'remove') {
      const f = l.features.find((x) => x.featureId === u.id)
      if (!f) throw new Error('That feature is already gone')
      await call('DELETE', at(t, u.id))
      return { t: 'add', eid: t.eid, feature: f }
    }
    if (u.t === 'add') { const { featureId: _, nodeId: __, ...rest } = u.feature; const r = await call('POST', t.path + '/features', pack(l, rest)); return { t: 'remove', eid: t.eid, id: r.feature.featureId } }
    if (u.t === 'set') {
      const now = find(l, u.feature.featureId)
      if (!force && u.left && print(now) !== u.left) throw new Error(`Someone changed "${now.name}" after Claude did. Undo would take that back too`)
      await call('POST', at(t, u.feature.featureId), pack(l, u.feature))
      // It's back already. Not being able to read it again only means redo can't check for others' changes.
      const after = await featureList(t.path).catch(() => null)
      return { t: 'set', eid: t.eid, feature: now, ...(after ? { left: print(find(after, u.feature.featureId)) } : {}) }
    }
    throw new Error("Don't know how to take that back")
  }

  return {
    here, place, who, picture, revert,
    versions: looks.versions,
    async look(op, args = {}) { if (!Object.hasOwn(looks, op)) throw new Error(`Can't look at "${op}"`); return looks[op](args) },
    async edit(op, args = {}) {
      if (!Object.hasOwn(edits, op)) throw new Error(`Can't do "${op}"`)
      const h = writable()
      if (CONFIG.ONLY_COPIES) { const d = await get(`/documents/${h.did}`); if (!/copy|^\s*exten[ts]ion test\s*$/i.test(d.name)) throw new Error('For now Claude only changes documents with "copy" in their name, and "extention test"') }
      return edits[op](args)
    },
  }
})()
