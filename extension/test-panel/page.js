// Runs inside Onshape's own page, because the selection only exists there.
// The way to reach it (Angular's SelectionService) was learned from onshape-cadscript 0.1.5 (MIT).
// It's Onshape's internal code, not a public API, so an Onshape update can break it.
addEventListener('steamhub-read-selection', () => {
  let out
  try {
    const root = document.querySelector('[ng-app]') || document.querySelector('.ng-scope') || document.body
    const service = window.angular?.element(root).injector()?.get('SelectionService')
    if (!service) throw new Error("Onshape's SelectionService wasn't found")
    const list = service.constructor.getCurrentSelections() || []
    out = { selections: list.map((s) => {
      const m = s.entityMetaData || {}
      return {
        type: s.type, entityType: s.getType?.() ?? null, name: s.name, featureType: s.featureType,
        selectionId: s.selectionId, idString: s.getIdString?.() ?? null,
        deterministicId: m.deterministicId ?? null, featureIds: m.featureIds ?? [],
        // Names only: shows what else is there, like the path to a part in an assembly.
        fields: Object.keys(s).slice(0, 60), metaFields: Object.keys(m).slice(0, 60),
      }
    }) }
  } catch (e) { out = { error: String(e?.message || e) } }
  // A string, because Firefox doesn't let objects cross between the two worlds.
  dispatchEvent(new CustomEvent('steamhub-selection', { detail: JSON.stringify(out) }))
})
