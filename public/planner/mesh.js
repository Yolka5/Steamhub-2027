/* Finishes a triangle mesh for drawing: compact normals and the real edges of the part. */
(function (root) {
'use strict';
function finish(pos, idx, faces, nrm) {
  const nv = pos.length / 3, T = idx.length / 3; let N;
  if (nrm) { N = new Int8Array(nv * 3); for (let i = 0; i < nrm.length; i++) N[i] = Math.max(-127, Math.min(127, Math.round(nrm[i] * 127))); }
  const fn = new Float32Array(T * 3); for (let t = 0; t < T; t++) { const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]; const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1; fn[t * 3] = x / l; fn[t * 3 + 1] = y / l; fn[t * 3 + 2] = z / l; }
  // weld by position to find which triangles share an edge
  const key = new Map(), id = new Uint32Array(nv); for (let i = 0; i < nv; i++) { const k = Math.round(pos[i * 3] * 50) + ',' + Math.round(pos[i * 3 + 1] * 50) + ',' + Math.round(pos[i * 3 + 2] * 50); let q = key.get(k); if (q === undefined) { q = i; key.set(k, q); } id[i] = q; }
  const ed = new Map(); for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) { const a = id[idx[t * 3 + e]], b = id[idx[t * 3 + (e + 1) % 3]]; if (a === b) continue; const k = a < b ? a * 4294967 + b : b * 4294967 + a, q = ed.get(k); if (q === undefined) ed.set(k, t); else if (q >= 0) { const d = fn[q * 3] * fn[t * 3] + fn[q * 3 + 1] * fn[t * 3 + 1] + fn[q * 3 + 2] * fn[t * 3 + 2]; ed.set(k, d < .82 ? -2 - Math.min(a, b) * 0 - 0 : -1); if (d < .82) sharp.push(a, b); } }
  for (const [k, t] of ed) if (t >= 0) { const e = [0, 1, 2].find(e => { const a = id[idx[t * 3 + e]], b = id[idx[t * 3 + (e + 1) % 3]]; return (a < b ? a * 4294967 + b : b * 4294967 + a) === k; }); if (e !== undefined) sharp.push(id[idx[t * 3 + e]], id[idx[t * 3 + (e + 1) % 3]]); }
  const edges = Uint32Array.from(sharp); sharp = []; if (!N) { const acc = new Float32Array(nv * 3); for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) { const i = idx[t * 3 + e] * 3; acc[i] += fn[t * 3]; acc[i + 1] += fn[t * 3 + 1]; acc[i + 2] += fn[t * 3 + 2]; } N = new Int8Array(nv * 3); for (let i = 0; i < nv; i++) { const l = Math.hypot(acc[i * 3], acc[i * 3 + 1], acc[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) N[i * 3 + k] = Math.round(acc[i * 3 + k] / l * 127); } }
  return {nrm: N, edges}; }
let sharp = [];
if (typeof module !== 'undefined') module.exports = {finish}; else root.Mesh = {finish};
})(typeof self !== 'undefined' ? self : this);
