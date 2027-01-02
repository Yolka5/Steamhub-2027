/* One CAD kernel (OpenCascade, compiled to WebAssembly). Shapes one solid per message and measures it. */
importScripts('mesh.js', 'shape.js', 'occt-import-js.js');
const ready = occtimportjs({locateFile: f => f});
ready.then(() => postMessage({op: 'ready'}), e => postMessage({op: 'nokernel', text: String(e && e.message || e)}));
onmessage = async e => { const m = e.data; try { const occt = await ready; let pos, idx, nrm = null;
    if (m.pos) { pos = m.pos; idx = m.idx; } else { const r = occt.ReadStepFile(new Uint8Array(m.b), {linearUnit: 'millimeter', linearDeflectionType: 'absolute_value', linearDeflection: m.fine ? .12 : .3, angularDeflection: m.fine ? .35 : .55}); if (!r.success || !r.meshes.length) throw new Error('empty'); let nv = 0, ni = 0; r.meshes.forEach(q => { nv += q.attributes.position.array.length; ni += q.index.array.length; }); if (!ni) throw new Error('empty'); pos = new Float32Array(nv); idx = new Uint32Array(ni); nrm = new Float32Array(nv); let a = 0, b = 0; r.meshes.forEach(q => { const p = q.attributes.position.array, n = q.attributes.normal && q.attributes.normal.array; pos.set(p, a); if (n) nrm.set(n, a); q.index.array.forEach(i => idx[b++] = i + a / 3); a += p.length; }); }
    const f = Mesh.finish(pos, idx, null, nrm), g = Shape.measure(pos, idx); postMessage({op: 'done', id: m.id, pos, idx, nrm: f.nrm, edges: f.edges, m: g}, [pos.buffer, idx.buffer, f.nrm.buffer, f.edges.buffer]);
  } catch (x) { postMessage({op: 'fail', id: m.id, text: String(x && x.message || x)}); } };
