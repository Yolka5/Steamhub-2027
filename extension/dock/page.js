// Runs inside Onshape's own page, because the selection only exists there.
// The way to reach it (Angular's SelectionService) was learned from onshape-cadscript 0.1.5 (MIT).
// It's Onshape's internal code, not a public API, so an Onshape update can break it.
addEventListener('steamhub-dock-read', () => {
  let out
  try {
    const root = document.querySelector('[ng-app]') || document.querySelector('.ng-scope') || document.body
    const service = window.angular?.element(root).injector()?.get('SelectionService')
    if (!service) throw new Error("Onshape's SelectionService wasn't found")
    const list = service.constructor.getCurrentSelections() || []
    out = { selections: list.map((s) => {
      const m = s.entityMetaData || {}, kind = s.getType?.() ?? s.type
      const id = s.getIdString?.() ?? (typeof s.selectionId === 'string' ? s.selectionId : null)
      // Seen on the real page on 24 Dec 2026: 0 is a face, edge or body, and its id is the
      // deterministic one. 1 is a feature. 3 is a part in an assembly, its selectionId is an object.
      return {
        type: s.type, entityType: { 1: 'FEATURE', 3: 'INSTANCE' }[kind] ?? (kind === 0 ? null : kind ?? null), name: s.name, featureType: s.featureType,
        selectionId: id, idString: id,
        deterministicId: m.deterministicId ?? (kind === 0 ? id : null), featureIds: m.featureIds ?? [],
      }
    }) }
  } catch (e) { out = { error: String(e?.message || e) } }
  // A string, because Firefox doesn't let objects cross between the two worlds.
  dispatchEvent(new CustomEvent('steamhub-dock-selection', { detail: JSON.stringify(out) }))
})

// The feature list, from what the page has already loaded. Asking Onshape's API for it is limited to
// about 100 times a day for each person, and this isn't. The page keeps features as its own objects,
// so they're written the way the API writes them, by Onshape's public description (shapes.js).
{
  const { lists, types } = self.steamhubShapes
  const enums = lists.map((l) => l.split(','))
  const known = new Map(Object.entries(types).map(([k, v]) => [k, new Map(v.split(' ').map((f) => { const [name, e] = f.split(':'); return [name, e === undefined ? null : enums[e]] }))]))
  // Only how the page keeps it, not part of the design.
  const inside = /^_|^(sourceParseTreeNodes|hasUserCode|suppressedParseNode|nameParseNode|latestComputedValue|temporarySelectionName|excludeSuppressed)$/
  function write(o) {
    if (Array.isArray(o)) return o.map(write)
    if (!o || typeof o !== 'object') return o
    const bt = `${o.getMessageName().split('.').pop().replace(/^G/, '')}-${o.getClassId()}`, fields = known.get(bt)
    if (!fields) throw new Error(`Unknown type ${bt}`)
    const out = { btType: bt }
    for (const k of Object.keys(o)) {
      if (o[k] === undefined || inside.test(k)) continue
      if (!fields.has(k)) throw new Error(`Unknown field ${bt}.${k}`)
      const e = fields.get(k), v = o[k]
      if (e && typeof v === 'number' && !e[v]) throw new Error(`Unknown value ${bt}.${k} ${v}`)
      out[k] = e && typeof v === 'number' ? e[v] : write(v)
    }
    return out
  }
  addEventListener('steamhub-dock-features', () => {
    let out
    try {
      const injector = window.angular.element(document).injector(), model = injector.get('ElementService').getActiveElementModel()
      const has = model.featureIdToFeature, studio = injector.get('PartStudioService')
      // While someone has a feature open, the page's list has their unsaved work in it.
      if (document.querySelector('#feature-dialog')?.getClientRects().length) throw new Error('A feature is open')
      if (!(has instanceof Map)) throw new Error("Onshape's feature list wasn't found")
      const features = studio.getFeatureMessages().filter((f) => f && has.has(f.featureId)) // folders leave empty places
      if (features.length !== has.size) throw new Error('The page is still loading')
      out = { at: studio.getDocumentMicroversion(), path: location.pathname, features: features.map(write), errors: model.getAllRegenErrors().map((e) => ({ id: e.id, type: e.statusType, text: e.statusMsg })) }
    } catch (e) { out = { error: String(e?.message || e) } }
    dispatchEvent(new CustomEvent('steamhub-dock-feature-list', { detail: JSON.stringify(out) }))
  })
}
