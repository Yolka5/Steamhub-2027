/* Measures one triangulated solid: its own axes, true size (whatever the tilt), volume, and a fingerprint.
   Everything is in the solid's own coordinates, so identical parts give identical answers. */
(function (root) {
'use strict';
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function measure(pos, idx) {
  const bins = new Map(); let area = 0, vol = 0; const c = [0, 0, 0], N = idx.length;
  for (let i = 0; i < N; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, d = idx[i + 2] * 3; const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az, vx = pos[d] - ax, vy = pos[d + 1] - ay, vz = pos[d + 2] - az; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) continue; const A = l / 2; area += A; vol += (ax * nx + ay * ny + az * nz) / 6; c[0] += A * (ax + (ux + vx) / 3); c[1] += A * (ay + (uy + vy) / 3); c[2] += A * (az + (uz + vz) / 3);
    nx /= l; ny /= l; nz /= l; if (nx < -1e-6 || (Math.abs(nx) <= 1e-6 && (ny < -1e-6 || (Math.abs(ny) <= 1e-6 && nz < 0)))) { nx = -nx; ny = -ny; nz = -nz; }
    const k = Math.round(nx * 40) + ',' + Math.round(ny * 40) + ',' + Math.round(nz * 40), q = bins.get(k); if (q) { q[0] += A; q[1] += nx * A; q[2] += ny * A; q[3] += nz * A; } else bins.set(k, [A, nx * A, ny * A, nz * A]); }
  if (!area) return null; for (let i = 0; i < 3; i++) c[i] /= area;
  const L = [...bins.values()].sort((a, b) => b[0] - a[0]); const z = unit(L[0].slice(1)); let x = null; for (const q of L) { const n = unit(q.slice(1)); if (Math.abs(dot(n, z)) < .02) { x = unit(cross(cross(z, n), z)); break; } }
  if (!x) { const t = Math.abs(z[0]) > .9 ? [0, 1, 0] : [1, 0, 0]; x = unit(cross(cross(z, t), z)); } const y = cross(z, x), ax = [x, y, z], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i] * ax[k][0] + pos[i + 1] * ax[k][1] + pos[i + 2] * ax[k][2]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const o = [0, 1, 2].map(k => ({a: ax[k], d: hi[k] - lo[k], m: (hi[k] + lo[k]) / 2, s: dot(c, ax[k]) - (hi[k] + lo[k]) / 2})).sort((p, q) => q.d - p.d);   // longest first
  const dims = o.map(q => q.d); const cen = [0, 1, 2].map(i => o[0].a[i] * o[0].m + o[1].a[i] * o[1].m + o[2].a[i] * o[2].m), far = (a, d) => { let m = 0; for (let i = 0; i < pos.length; i += 3) { const p = [pos[i] - cen[0], pos[i + 1] - cen[1], pos[i + 2] - cen[2]], t = dot(p, a); m = Math.max(m, dot(p, p) - t * t); } return Math.sqrt(m) / (d / 2); };
  // round = 1 for a cylinder, 1.41 for a square bar
  const rod = Math.abs(dims[1] - dims[2]) < dims[1] * .02 ? far(o[0].a, dims[1]) : 9, disc = Math.abs(dims[0] - dims[1]) < dims[0] * .02 ? far(o[2].a, dims[0]) : 9;
  return {rod, disc, dims, axes: o.map(q => q.a), mid: o.map(q => q.m), skew: o.map(q => q.s), area, vol: Math.abs(vol), key: dims.map(d => d.toFixed(1)).join('x') + '/' + (Math.abs(vol) / 1000).toFixed(1) + '/' + (area / 100).toFixed(0)};
}
/* motor: axis along the shaft, back end where the terminals are, and the flat "chin" the terminals point to */
function motorPose(pos, idx, m) {
  const a = m.axes[0], c0 = [0, 1, 2].map(i => m.axes[0][i] * m.mid[0] + m.axes[1][i] * m.mid[1] + m.axes[2][i] * m.mid[2]); const H = m.dims[0] / 2; let r1 = 0, r2 = 0, n1 = 0, n2 = 0;
  for (let i = 0; i < pos.length; i += 3) { const p = [pos[i] - c0[0], pos[i + 1] - c0[1], pos[i + 2] - c0[2]], t = dot(p, a), r = Math.sqrt(Math.max(0, dot(p, p) - t * t)); if (t > H - 8) { r1 = Math.max(r1, r); n1++; } if (t < -H + 8) { r2 = Math.max(r2, r); n2++; } }
  const f = r1 < r2 ? a.slice() : a.map(v => -v), sure = Math.abs(r1 - r2) > 8;            // f points out of the shaft
  const flats = new Map(); const R = Math.min(m.dims[1], m.dims[2]) / 2;
  for (let i = 0; i < idx.length; i += 3) { const q = [0, 1, 2].map(j => { const k = idx[i + j] * 3; return [pos[k] - c0[0], pos[k + 1] - c0[1], pos[k + 2] - c0[2]]; }), n = cross([0, 1, 2].map(k => q[1][k] - q[0][k]), [0, 1, 2].map(k => q[2][k] - q[0][k])), A = len(n) / 2; if (A < 1e-6) continue; const u = n.map(v => v / (2 * A)); if (Math.abs(dot(u, f)) > .05) continue; const off = dot(u, q[0]); if (off > R && A > 4) { const k = u.map(v => Math.round(v * 50)).join(), w = flats.get(k); if (w) { w[0] += A; w[4] = Math.max(w[4], off); for (let j = 0; j < 3; j++) w[j + 1] += u[j] * A; } else flats.set(k, [A, u[0] * A, u[1] * A, u[2] * A, off]); } }
  const best = [...flats.values()].filter(q => q[0] > 120 && q[4] > R + 1).sort((p, q) => q[4] - p[4])[0], s = best ? best.slice(1, 4) : [0, 0, 0];          // the flat that sticks out furthest
  let chin = len(s) > 1 ? unit(s) : null; if (!chin) chin = unit(cross(f, Math.abs(f[0]) > .9 ? [0, 1, 0] : [1, 0, 0])); else chin = unit([0, 1, 2].map(k => chin[k] - dot(chin, f) * f[k]));
  // the back plate is H behind the middle
  return {z: f, x: chin, back: [0, 1, 2].map(k => c0[k] - f[k] * H), sure: sure && len(s) > 1}; }
const API = {measure, motorPose, dot, cross, len, unit}; if (typeof module !== 'undefined') module.exports = API; else root.Shape = API;
})(typeof self !== 'undefined' ? self : this);
