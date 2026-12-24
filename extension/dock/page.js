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
