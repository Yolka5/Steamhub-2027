/* STEP reader: finds every placed solid with its real name and its full 4x4 placement, and cuts the file into
   one small STEP file per solid, so the CAD kernel can shape them one by one.
   Works on bytes, never on one giant string. Used by cad-worker.js and by the Node tests. */
(function (root) {
'use strict';
const CH = s => s.charCodeAt(0);
const SOLIDS = new Set(['MANIFOLD_SOLID_BREP', 'BREP_WITH_VOIDS', 'FACETED_BREP', 'FACETED_BREP_AND_BREP_WITH_VOIDS', 'SHELL_BASED_SURFACE_MODEL', 'FACE_BASED_SURFACE_MODEL', 'TESSELLATED_SOLID', 'TESSELLATED_SHELL', 'GEOMETRIC_SET', 'GEOMETRIC_CURVE_SET']);
const KEEP = new Set(['PRODUCT', 'PRODUCT_DEFINITION', 'PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS', 'NEXT_ASSEMBLY_USAGE_OCCURRENCE', 'PRODUCT_DEFINITION_SHAPE', 'SHAPE_DEFINITION_REPRESENTATION',
  'CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', 'SHAPE_REPRESENTATION_RELATIONSHIP', 'STYLED_ITEM', 'OVER_RIDING_STYLED_ITEM']);
/* ---------- 3x4 matrices, row major, applied to column points ---------- */
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const mul = (a, b) => { const o = new Array(12); for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0); return o; };
const inv = m => { const [a, b, c, x, d, e, f, y, g, h, i, z] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C, k = 1 / D;
  const o = [A * k, (c * h - b * i) * k, (b * f - c * e) * k, 0, B * k, (a * i - c * g) * k, (c * d - a * f) * k, 0, C * k, (b * g - a * h) * k, (a * e - b * d) * k, 0];
  for (let r = 0; r < 3; r++) o[r * 4 + 3] = -(o[r * 4] * x + o[r * 4 + 1] * y + o[r * 4 + 2] * z); return o; };
const app = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const basis = (x, y, z, o) => [x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2]];

const unhex = s => s.replace(/''/g, "'").replace(/\\X2\\([0-9A-F]+)\\X0\\/gi, (_, h) => h.match(/.{4}/g).map(x => String.fromCharCode(parseInt(x, 16))).join('')).replace(/\\X\\([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\S\\(.)/g, (_, c) => String.fromCharCode(c.charCodeAt(0) + 128)).replace(/\\\\/g, '\\');
/* Onshape writes the product name "0" for parts without a part number, and adds " <2>" to instance names */
const junk = s => !s || /^\s*[\d$]{0,2}\s*$/.test(s) || /^(nauo|=>|product|shape|none|open cascade|assembly item)/i.test(s);
const tidy = s => (s || '').replace(/_\d+$/, m => /<\d+>_\d+$/.test(s) ? '' : m).replace(/\s*<\d+>\s*$/, '').trim();

class StepFile {
  constructor(buf) { this.b = new Uint8Array(buf); this.n = 0; this.cap = 1 << 20; this.s = new Uint32Array(this.cap); this.e = new Uint32Array(this.cap); this.max = 0; this.type = new Map(); this.of = {}; this.memo = new Map(); this.dec = new TextDecoder('latin1'); }
  static async scan(buf, onProgress) { const f = new StepFile(buf); await f.index(onProgress); return f; }
  room(id) { if (id < this.cap) return; let c = this.cap; while (c <= id) c *= 2; if (c > 2 ** 27) throw new Error('This STEP file uses entity numbers that are too large to read here.'); for (const k of ['s', 'e']) { const a = new Uint32Array(c); a.set(this[k]); this[k] = a; } this.cap = c; }
  async index(onProgress) {
    const b = this.b, N = b.length; let i = 0, last = 0; const head = this.dec.decode(b.subarray(0, 4096));
    if (!/ISO-10303-21/.test(head)) throw new Error('This file does not start like a STEP file. Export the robot as STEP again.');
    this.schema = (/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/.exec(head) || [, 'AP214'])[1]; this.origin = (/FILE_DESCRIPTION\s*\(\s*\(\s*'([^']*)'/.exec(head) || [, ''])[1];
    const d = head.search(/\bDATA\s*(\([^;]*\))?\s*;/); i = d < 0 ? 0 : d;
    while (i < N) {
      let c = b[i]; if (c === 47 && b[i + 1] === 42) { i += 2; while (i < N && !(b[i] === 42 && b[i + 1] === 47)) i++; i += 2; continue; }
      if (c !== 35) { if (c === 39) { i++; while (i < N && b[i] !== 39) i++; } i++; continue; }
      const st = i; let id = 0; i++; while ((c = b[i]) >= 48 && c <= 57) { id = id * 10 + c - 48; i++; }
      while (b[i] <= 32) i++; if (b[i] !== 61) continue; i++; while (b[i] <= 32) i++;
      const a = i; let k = i; while ((c = b[k]) === 95 || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || (c >= 97 && c <= 122)) k++;
      const L = k - a; let name = null; if (L === 0) name = '('; else if (L >= 7) { c = b[a]; if (c === 80 || c === 78 || c === 83 || c === 67 || c === 77 || c === 66 || c === 70 || c === 79 || c === 84 || c === 71) name = String.fromCharCode.apply(null, b.subarray(a, k)); }
      i = k; for (; i < N; i++) { c = b[i]; if (c === 59) break; if (c === 39) { i++; while (i < N && b[i] !== 39) i++; } else if (c === 47 && b[i + 1] === 42) { while (i < N && !(b[i] === 42 && b[i + 1] === 47)) i++; } }
      if (i >= N) throw new Error('The STEP file stops in the middle. The download or export was cut short, so export it again.');
      this.room(id); this.s[id] = st; this.e[id] = i; if (id > this.max) this.max = id; this.n++;
      if (name === '(') { const t = this.dec.decode(b.subarray(a, Math.min(i, a + 400))); name = /REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION/.test(t) ? 'RRT' : null; }
      if (name && (KEEP.has(name) || SOLIDS.has(name) || name === 'RRT')) { this.type.set(id, name); (this.of[name] = this.of[name] || []).push(id); }
      if (i - last > 4e6) { last = i; if (onProgress) { onProgress(i, N); await null; } }
    }
    if (!this.n) throw new Error('No STEP data was found in this file.');
  }
  text(id) { return this.e[id] ? this.dec.decode(this.b.subarray(this.s[id], this.e[id])) : ''; }
  kind(id) { const t = this.type.get(id); if (t) return t; const s = this.b, e = this.e[id]; if (!e) return ''; let i = this.s[id]; while (s[i] !== 61) i++; i++; while (s[i] <= 32) i++; const a = i; while (s[i] !== 40 && i < e) i++; return this.dec.decode(s.subarray(a, i)).trim(); }
  /* arguments as nested arrays: numbers, strings, '#12' as {r:12}, enums as '.T.' */
  args(id) { if (this.memo.has(id)) return this.memo.get(id); const t = this.text(id); let i = t.indexOf('=') + 1; while (t[i] <= ' ') i++; const list = () => { const o = []; i++; for (;;) { while (t[i] <= ' ' || t[i] === ',') i++; const c = t[i]; if (c === ')' || i >= t.length) { i++; return o; } if (c === '(') o.push(list()); else if (c === "'") { let j = i + 1; for (;;) { if (t[j] === "'") { if (t[j + 1] === "'") j += 2; else break; } else if (j >= t.length) break; else j++; } o.push(unhex(t.slice(i + 1, j))); i = j + 1; } else { let j = i; while (j < t.length && !',()'.includes(t[j])) j++; const w = t.slice(i, j).trim(); i = j; if (w[0] === '#') o.push({r: +w.slice(1)}); else if (t[i] === '(') { o.push({f: w, a: list()}); } else o.push(w === '$' || w === '*' ? null : w[0] === '.' ? w : +w); } } };
    let r; if (t[i] === '(') r = {parts: list()}; else { while (t[i] !== '(') i++; r = list(); } if (this.memo.size < 60000) this.memo.set(id, r); return r; }
  part(id, name) { const p = this.args(id).parts; const q = p && p.find(x => x && x.f === name); return q ? q.a : null; }
  refs(id, out) { const b = this.b, e = this.e[id]; let i = this.s[id]; while (b[i] !== 61) i++; for (; i < e; i++) { const c = b[i]; if (c === 39) { i++; while (b[i] !== 39) i++; } else if (c === 35) { let v = 0, d; i++; while ((d = b[i]) >= 48 && d <= 57) { v = v * 10 + d - 48; i++; } i--; out.push(v); } } return out; }
  point(id) { return this.args(id)[1]; }
  frame(id, k) { const a = this.args(id), o = this.point(a[1].r), z = norm(a[2] ? this.args(a[2].r)[1] : [0, 0, 1]); let x = a[3] ? this.args(a[3].r)[1] : Math.abs(z[0]) > .9 ? [0, 1, 0] : [1, 0, 0]; const d = dot(x, z); x = norm([x[0] - d * z[0], x[1] - d * z[1], x[2] - d * z[2]]); return basis(x, cross(z, x), z, [o[0] * k, (o[1] || 0) * k, (o[2] || 0) * k]); }
  /* mapped items may mirror and scale */
  operator(id, k) { const kind = this.kind(id); if (kind.startsWith('AXIS2')) return this.frame(id, k); const t = this.text(id); let a = this.args(id); if (a.parts) { const g = this.part(id, 'CARTESIAN_TRANSFORMATION_OPERATOR') || [], h = this.part(id, 'CARTESIAN_TRANSFORMATION_OPERATOR_3D') || []; a = ['', '', null, ...g, ...h]; } const v = a.filter((x, i) => i > 0); const refs = this.refs(id, []), dirs = refs.filter(r => this.kind(r) === 'DIRECTION').map(r => this.args(r)[1]), pt = refs.find(r => this.kind(r) === 'CARTESIAN_POINT'); const num = v.find(x => typeof x === 'number'); const s = num || 1; let x = norm(dirs[0] || [1, 0, 0]), y = norm(dirs[1] || [0, 1, 0]), z = dirs[2] ? norm(dirs[2]) : cross(x, y); const o = pt ? this.point(pt) : [0, 0, 0]; return basis(x.map(q => q * s), y.map(q => q * s), z.map(q => q * s), o.map(q => q * k)); }
  /* length unit of a representation, in mm */
  unit(rep) { const a = this.args(rep), ctx = a[2] && a[2].r; if (!ctx) return 1; this.units = this.units || new Map(); if (this.units.has(ctx)) return this.units.get(ctx); let k = 1, nm = 'mm'; const g = this.part(ctx, 'GLOBAL_UNIT_ASSIGNED_CONTEXT'); for (const u of g ? g[0] : []) { const t = this.text(u.r); if (!/LENGTH_UNIT/.test(t)) continue;
      if (/CONVERSION_BASED_UNIT/.test(t)) { const c = this.part(u.r, 'CONVERSION_BASED_UNIT'), m = c && c[1] && this.text(c[1].r), v = m && /LENGTH_MEASURE\s*\(\s*([\d.Ee+-]+)/.exec(m), base = m && this.refs(c[1].r, []).map(r => this.text(r)).find(x => /SI_UNIT/.test(x)); k = v ? +v[1] * this.si(base) : /FOOT|FEET/i.test(t) ? 304.8 : /INCH/i.test(t) ? 25.4 : 1; nm = (c && String(c[0]).toLowerCase()) || 'custom'; } else { k = this.si(t); nm = {1: 'mm', 10: 'cm', 1000: 'm', .001: 'µm'}[k] || 'mm'; } }
    this.units.set(ctx, k); this.unitName = this.unitName || nm; return k; }
  si(t) { const p = /SI_UNIT\s*\(\s*(\$|\.\w+\.)/.exec(t || ''); return {'.MILLI.': 1, '.CENTI.': 10, '$': 1000, '.MICRO.': .001, '.DECI.': 100, '.KILO.': 1e6}[p ? p[1] : '.MILLI.'] || 1; }

  /* ---------- the assembly tree ---------- */
  tree() {
    const L = t => this.of[t] || [], R = x => x && x.r, push = (m, k, v) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
    const pds = new Map(), shapes = new Map(), link = new Map(), place = new Map(), kids = new Map(), child = new Set();
    L('PRODUCT_DEFINITION_SHAPE').forEach(q => push(pds, R(this.args(q)[2]), q));
    L('SHAPE_DEFINITION_REPRESENTATION').forEach(q => { const a = this.args(q); push(shapes, R(a[0]), R(a[1])); });
    L('SHAPE_REPRESENTATION_RELATIONSHIP').forEach(q => { const a = this.args(q); push(link, R(a[2]), R(a[3])); push(link, R(a[3]), R(a[2])); });
    L('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION').forEach(q => { const a = this.args(q), sh = this.args(R(a[1])); place.set(R(sh[2]), R(a[0])); });
    L('NEXT_ASSEMBLY_USAGE_OCCURRENCE').forEach(q => { const a = this.args(q); push(kids, R(a[3]), [R(a[4]), q]); child.add(R(a[4])); });
    const defs = L('PRODUCT_DEFINITION').concat(L('PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS'));
    const repsOf = new Map(), info = new Map();
    const reps = d => { if (repsOf.has(d)) return repsOf.get(d); const s = new Set((pds.get(d) || []).flatMap(q => shapes.get(q) || [])); for (const r of s) (link.get(r) || []).forEach(x => s.add(x)); const o = [...s].filter(Boolean); repsOf.set(d, o); return o; };
    const items = r => { const a = this.args(r); return ((a.parts ? a.parts.map(p => p.a).find(x => x.length === 3 && Array.isArray(x[1])) : a) || [])[1] || []; };
    this.solidUnit = new Map(); this.solidRep = new Map();
    const solidsIn = (r, M, depth, out) => { const k = this.unit(r); for (const it of items(r)) { const id = R(it); if (!id) continue; const t = this.kind(id); if (SOLIDS.has(t)) { out.push({solid: id, M, name: String((this.args(id) || [])[0] || '')}); this.solidUnit.set(id, k); this.solidRep.set(id, r); } else if (t === 'MAPPED_ITEM' && depth < 20) { const a = this.args(id), map = this.args(R(a[1])), T = mul(this.operator(R(a[2]), k), inv(this.operator(R(map[0]), this.unit(R(map[1]))))); solidsIn(R(map[1]), mul(M, T), depth + 1, out); } } return out; };
    const nameOf = d => { if (info.has(d)) return info.get(d); const a = this.args(d), f = this.args(R(a[2])), p = this.args(R(f[2])) || []; const rn = reps(d).map(r => tidy(String((this.args(r) || [])[0] || ''))).find(x => !junk(x)); const o = {id: String(p[0] || ''), name: String(p[1] || ''), desc: String(p[2] || ''), rep: rn || ''}; info.set(d, o); return o; };
    let uid = 0, count = 0; const nodes = [];
    const visit = (d, occ, M, parent, depth, trail) => {
      const pn = nameOf(d), on = occ ? this.args(occ).slice(0, 3).map(x => tidy(String(x || ''))) : [], pick = [tidy(pn.name), on[1], on[2], pn.rep, on[0], tidy(pn.id)].find(x => !junk(x));
      const alts = [...new Set([pn.name, pn.id, pn.desc, pn.rep, ...on].map(tidy).filter(x => !junk(x)))];
      const n = {uid: uid++, name: pick || pn.name || 'Unnamed', alts, M, parent, kids: [], geo: null, def: d}; nodes.push(n); if (parent) parent.kids.push(n);
      const sol = []; reps(d).forEach(r => solidsIn(r, I, 0, sol)); const seen = new Set(), own = sol.filter(s => !seen.has(s.solid + s.M.join()) && seen.add(s.solid + s.M.join())), k2 = kids.get(d) || [];
      if (own.length === 1 && !k2.length) { n.geo = own[0].solid; n.M = mul(M, own[0].M); const bn = tidy(own[0].name); if (!junk(bn) && !alts.includes(bn)) alts.push(bn); if (junk(n.name) && !junk(bn)) n.name = bn; count++; }
      else own.forEach(s => { const bn = tidy(s.name); const c = {uid: uid++, name: junk(bn) ? 'Unnamed solid' : bn, alts: junk(bn) ? [] : [bn], M: mul(M, s.M), parent: n, kids: [], geo: s.solid, def: d, inline: true}; nodes.push(c); n.kids.push(c); count++; });
      if (depth > 60 || trail.has(d)) return n; const t2 = new Set(trail); t2.add(d);
      for (const [c, q] of k2) visit(c, q, mul(M, this.placement(place.get(q), d, c, reps, items)), n, depth + 1, t2);
      return n; };
    const roots = defs.filter(d => !child.has(d)).map(d => visit(d, 0, I, null, 0, new Set())).filter(n => n.geo || n.kids.length);
    this.nodes = nodes; this.solidCount = count; return roots;
  }
  /* child to parent. Exporters disagree on the order of the two frames, so ask each shape which one it owns. */
  placement(rel, parentDef, childDef, reps, items) {
    if (!rel) return I; const rr = this.part(rel, 'REPRESENTATION_RELATIONSHIP'), tr = this.part(rel, 'REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION'); if (!rr || !tr) return I;
    const r1 = rr[2].r, r2 = rr[3].r, t = this.kind(tr[0].r); if (!/ITEM_DEFINED/.test(t)) return this.operator(tr[0].r, this.unit(r2));
    const a = this.args(tr[0].r), i1 = a[2].r, i2 = a[3].r, C = reps(childDef), P = reps(parentDef);
    const childRep = C.includes(r1) && !P.includes(r1) ? r1 : C.includes(r2) && !P.includes(r2) ? r2 : r1, parentRep = childRep === r1 ? r2 : r1; const has = (r, x) => items(r).some(y => y && y.r === x);
    let cf = childRep === r1 ? i1 : i2, pf = childRep === r1 ? i2 : i1;       // what the standard says
    const okC = has(childRep, cf), okP = has(parentRep, pf), swC = has(childRep, pf), swP = has(parentRep, cf);
    if (!(okC && okP) && swC && swP) [cf, pf] = [pf, cf]; else if (!okP && swP && !okC) [cf, pf] = [pf, cf];
    return mul(this.frame(pf, this.unit(parentRep)), inv(this.frame(cf, this.unit(childRep)))); }

  /* ---------- colours ---------- */
  colours() { const c = new Map(); const rgb = id => { const st = [id], seen = new Set(); while (st.length) { const q = st.pop(); if (!q || seen.has(q)) continue; seen.add(q); const t = this.kind(q); if (t === 'COLOUR_RGB') { const a = this.args(q); return [a[1], a[2], a[3]]; } if (t === 'DRAUGHTING_PRE_DEFINED_COLOUR') return {red: [1, 0, 0], green: [0, 1, 0], blue: [0, 0, 1], yellow: [1, 1, 0], magenta: [1, 0, 1], cyan: [0, 1, 1], black: [0, 0, 0], white: [1, 1, 1]}[this.args(q)[0]] || null; if (seen.size > 60) return null; this.refs(q, st); } return null; };
    const cache = new Map(); for (const t of ['STYLED_ITEM', 'OVER_RIDING_STYLED_ITEM']) (this.of[t] || []).forEach(q => { const a = this.args(q), s = a[1][0] && a[1][0].r, it = a[2] && a[2].r; if (!s || !it) return; if (!cache.has(s)) cache.set(s, rgb(s)); const v = cache.get(s); if (v) c.set(it, v); }); this.col = c; return c; }
  faces(solid) { const o = [], st = [solid], seen = new Set(); const walk = q => { if (seen.has(q)) return; seen.add(q); const t = this.kind(q); if (/^(ADVANCED_FACE|FACE_SURFACE)$/.test(t)) { o.push(q); return; } if (/SHELL|BREP|SURFACE_MODEL/.test(t)) this.refs(q, []).forEach(walk); }; walk(solid); return o; }
  /* round clearances of a solid: axis, point and radius of every larger cylinder */
  cylinders(solid, min) { const k = this.solidUnit.get(solid) || 1, o = []; for (const q of this.faces(solid)) { const s = this.args(q)[2]; if (!s || this.kind(s.r) !== 'CYLINDRICAL_SURFACE') continue; const a = this.args(s.r), r = a[2] * k; if (r < min) continue; const F = this.frame(a[1].r, k); o.push({r, a: [F[2], F[6], F[10]], o: [F[3], F[7], F[11]]}); } return o; }
  /* ---------- one solid as its own little STEP file ---------- */
  extract(solid) {
    const seen = new Set(), st = [solid, this.args(this.solidRep.get(solid))[2].r]; while (st.length) { const q = st.pop(); if (!q || seen.has(q) || !this.e[q]) continue; seen.add(q); this.refs(q, st); }
    const ids = [...seen].sort((a, b) => a - b), kind = this.kind(solid); let size = 0; ids.forEach(q => size += this.e[q] - this.s[q] + 2);
    const m = this.max + 1, ctx = this.args(this.solidRep.get(solid))[2].r, rep = /SURFACE_MODEL/.test(kind) ? 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION' : /^FACETED/.test(kind) ? 'FACETED_BREP_SHAPE_REPRESENTATION' : /GEOMETRIC/.test(kind) ? 'GEOMETRICALLY_BOUNDED_SURFACE_SHAPE_REPRESENTATION' : /^TESS/.test(kind) ? 'TESSELLATED_SHAPE_REPRESENTATION' : 'ADVANCED_BREP_SHAPE_REPRESENTATION';
    const head = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('s','',(''),(''),'','','');\nFILE_SCHEMA(('${/^TESS/.test(kind) ? this.schema : 'AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'}'));\nENDSEC;\nDATA;\n`;
    const tail = `#${m}=APPLICATION_CONTEXT('x');\n#${m + 1}=PRODUCT_CONTEXT('',#${m},'mechanical');\n#${m + 2}=PRODUCT('s','s','',(#${m + 1}));\n#${m + 3}=PRODUCT_DEFINITION_FORMATION('','',#${m + 2});\n#${m + 4}=PRODUCT_DEFINITION_CONTEXT('part definition',#${m},'design');\n#${m + 5}=PRODUCT_DEFINITION('design','',#${m + 3},#${m + 4});\n#${m + 6}=PRODUCT_DEFINITION_SHAPE('','',#${m + 5});\n#${m + 7}=${rep}('',(#${solid}),#${ctx});\n#${m + 8}=SHAPE_DEFINITION_REPRESENTATION(#${m + 6},#${m + 7});\nENDSEC;\nEND-ISO-10303-21;\n`;
    const te = new TextEncoder(), h = te.encode(head), t = te.encode(tail), o = new Uint8Array(h.length + size + t.length); o.set(h, 0); let p = h.length; for (const q of ids) { o.set(this.b.subarray(this.s[q], this.e[q]), p); p += this.e[q] - this.s[q]; o[p++] = 59; o[p++] = 10; } o.set(t, p); return o; }
  /* a file tessellated by the exporter needs no kernel */
  tessellated(solid) { const k = this.solidUnit.get(solid) || 1, pos = [], idx = []; const st = [solid], seen = new Set(); while (st.length) { const q = st.pop(); if (!q || seen.has(q)) continue; seen.add(q); const t = this.kind(q);
      if (/TRIANGULATED_(FACE|SURFACE_SET)$/.test(t)) { const a = this.args(q), co = this.args(a[1].r), base = pos.length / 3, P = co[co.length - 1]; P.forEach(p => pos.push(p[0] * k, p[1] * k, p[2] * k)); const cx = /COMPLEX/.test(t), lists = a.slice(3).filter(Array.isArray), pn = lists[lists.length - (cx ? 3 : 2)] || []; const at = i => base + (pn.length && typeof pn[0] === 'number' ? pn[i - 1] : i) - 1;
        if (cx) { lists[lists.length - 2].forEach(s => { for (let i = 2; i < s.length; i++) i & 1 ? idx.push(at(s[i - 1]), at(s[i - 2]), at(s[i])) : idx.push(at(s[i - 2]), at(s[i - 1]), at(s[i])); }); lists[lists.length - 1].forEach(s => { for (let i = 2; i < s.length; i++) idx.push(at(s[0]), at(s[i - 1]), at(s[i])); }); } else lists[lists.length - 1].forEach(t3 => idx.push(at(t3[0]), at(t3[1]), at(t3[2]))); }
      else this.refs(q, st); } return idx.length ? {pos: Float32Array.from(pos), idx: Uint32Array.from(idx)} : null; }
}
const API = {StepFile, mul, inv, app, I, norm, dot, cross, basis, SOLIDS};
if (typeof module !== 'undefined') module.exports = API; else root.Step = API;
})(typeof self !== 'undefined' ? self : this);
