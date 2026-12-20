// Freehand drawings (DRAWING_TRAINING.md, "Claude draws through the connector").
//
// Claude lays the sheet out itself: which views, where each one sits, the scale, and every
// dimension, hole callout, leader and note. What it never does is write a number. A dimension
// points at places on the part (an x or y in a view), Steamhub snaps each one to the real geometry
// and measures the value. A place that isn't on the geometry is refused, so every size on the sheet
// is true to the STEP.
//
// Coordinates Claude uses:
// - In a view: mm on the part, from the bottom-left corner of that view's outline. x right, y up.
// - On the sheet: mm on the A4 page (297 x 210), from its bottom-left corner. x right, y up.
//
// Runs anywhere (browser, worker, Deno edge function): pure JS on top of engine.js.
import {
  VIEWS, isoView, projectView, holeFeatures, fmt, textW, Svg, SCALES, scaleText, tubeWall, planDrawing,
  drawSheet, renderView, viewMargins, layoutGroup, axialBores, shaftProfile, holeLabel, REGIONS, SHEET,
} from './engine.js';

export const FREE_VERSION = 1;
const KEYS = ['front', 'back', 'top', 'bottom', 'right', 'left'];
const SNAP = 0.3; // mm on the part
/** Places on the sheet that drawings must stay clear of, [x0, y0, x1, y1] in sheet mm. */
export const SHEET_AREAS = {
  border: [10, 10, 287, 200],
  title_block: [198, 7.8, 289, 94.7],
  notes: [10, 10, 70, 41],
};
const r2 = (v) => Math.round(v * 100) / 100;
const uniqPush = (arr, v) => { if (!arr.some((q) => Math.abs(q - v) < 0.01)) arr.push(v); };

/** One view of the part: projection, hole groups and the levels a dimension can snap to. */
function viewOf(G, info, key, cache) {
  if (cache[key]) return cache[key];
  const vw = VIEWS[key];
  const pv = projectView(G, vw);
  const [x0, y0, x1, y1] = pv.bb;
  const extent = G.size[[0, 1, 2].reduce((m, i) => (Math.abs(vw.d[i]) > Math.abs(vw.d[m]) ? i : m), 0)];
  const ctx = { tapOk: info.cls !== 'plate', wall: info.cls === 'tube' ? tubeWall(G) : null };
  const holes = holeFeatures(G, vw).filter((g) => g.segs.some((s) => s.hole)).map((g) => ({
    g, c: g.c, dia: Math.min(...g.segs.filter((s) => s.hole).map((s) => s.dia)), label: holeLabel(g, extent, ctx),
  }));
  // Round features seen from the side (a turned step, a boss) and seen end-on.
  const rounds = holeFeatures(G, vw).flatMap((g) => g.segs.filter((s) => !s.hole).map((s) => ({ c: g.c, dia: s.dia })));
  const xs = [x0, x1], ys = [y0, y1];
  for (const L of pv.vis.concat(pv.hid)) {
    // corners: polyline ends and sharp turns
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      const end = i === 0 || i === L.length - 1;
      let turn = false;
      if (!end) {
        const a = L[i - 1], b = L[i + 1];
        const u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]];
        const lu = Math.hypot(...u), lv = Math.hypot(...v);
        turn = lu > 1e-6 && lv > 1e-6 && (u[0] * v[0] + u[1] * v[1]) / (lu * lv) < 0.9;
      }
      if (end || turn) { uniqPush(xs, p[0]); uniqPush(ys, p[1]); }
    }
  }
  for (const h of holes.concat(rounds)) { uniqPush(xs, h.c[0]); uniqPush(ys, h.c[1]); uniqPush(xs, h.c[0] - h.dia / 2); uniqPush(xs, h.c[0] + h.dia / 2); uniqPush(ys, h.c[1] - h.dia / 2); uniqPush(ys, h.c[1] + h.dia / 2); }
  const inside = (v, a, b) => v > a - 0.01 && v < b + 0.01;
  const out = {
    key, pv, x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, holes, rounds,
    xs: xs.filter((v) => inside(v, x0, x1)).sort((a, b) => a - b),
    ys: ys.filter((v) => inside(v, y0, y1)).sort((a, b) => a - b),
  };
  cache[key] = out;
  return out;
}

class Bad extends Error {}
function snap(levels, rel, base, what) {
  const v = base + Number(rel);
  if (!Number.isFinite(v)) throw new Bad(`${what}: not a number.`);
  let best = null;
  for (const l of levels) if (best == null || Math.abs(l - v) < Math.abs(best - v)) best = l;
  if (best == null || Math.abs(best - v) > SNAP) {
    const near = levels.map((l) => r2(l - base)).sort((a, b) => Math.abs(a - rel) - Math.abs(b - rel)).slice(0, 4);
    throw new Bad(`${what}: nothing on the part at ${r2(rel)}. Nearest edges: ${near.join(', ')}.`);
  }
  return best;
}

/**
 * The facts Claude needs to lay out a part: every view's size, where its edges are (the x and y
 * levels a dimension can use), its holes with their callouts, and the sheet's areas.
 */
export function drawingFacts(G, info) {
  const cache = {};
  const views = {};
  for (const key of KEYS) {
    const v = viewOf(G, info, key, cache);
    if (v.w < 1e-3 && v.h < 1e-3) continue;
    const cap = (arr) => (arr.length > 80 ? [...arr.slice(0, 40), '...', ...arr.slice(-40)] : arr);
    // group holes with the same callout, as a drawing would ("x4")
    const byLabel = new Map();
    for (const h of v.holes) { const k = h.label || `Ø${fmt(h.dia)}`; if (!byLabel.has(k)) byLabel.set(k, []); byLabel.get(k).push([r2(h.c[0] - v.x0), r2(h.c[1] - v.y0)]); }
    views[key] = {
      size: [r2(v.w), r2(v.h)],
      x_edges: cap(v.xs.map((x) => r2(x - v.x0))),
      y_edges: cap(v.ys.map((y) => r2(y - v.y0))),
      holes: [...byLabel].map(([label, at]) => ({ label, count: at.length, at: at.slice(0, 30) })),
      round: v.rounds.length ? [...new Set(v.rounds.map((r) => `Ø${fmt(r.dia)} at ${r2(r.c[0] - v.x0)},${r2(r.c[1] - v.y0)}`))].slice(0, 20) : undefined,
    };
  }
  return { part_size_mm: G.size.map(r2), shape_class: info.cls, views, sheet: { size: [SHEET.w, SHEET.h], keep_clear: SHEET_AREAS }, scales: SCALES.map((s) => scaleText(s)) };
}

function parseScale(s) {
  if (s == null || s === 'auto') return null;
  if (typeof s === 'number') return s;
  const m = String(s).trim().match(/^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/);
  if (!m) throw new Bad(`Scale "${s}": write it like "2:1", "1:1" or "1:2", or "auto".`);
  return Number(m[1]) / Number(m[2]);
}

/**
 * Builds the sheet from a freehand layout. Returns the drawing (same shape as makeDrawing's) plus
 * `warnings` (overlaps, off the sheet), the layout as it was actually drawn (`spec`, with every
 * position filled in) and the measured values (`values`).
 */
export function makeFreeDrawing(G, info, tb, spec) {
  if (!spec || !Array.isArray(spec.views) || !spec.views.length) throw new Bad('The layout needs at least one view.');
  const cache = {};
  const warnings = [];
  const values = [];
  const items = spec.views.map((sv, i) => {
    if (!KEYS.includes(sv.view)) throw new Bad(`View ${i + 1}: "${sv.view}" isn't a view. Use ${KEYS.join(', ')}.`);
    const v = viewOf(G, info, sv.view, cache);
    const pv = { ...v.pv };
    pv.holeMarks = v.holes.map((h) => [h.c[0], h.c[1], h.dia / 2]);
    if (sv.section) {
      const bores = axialBores(G);
      if (sv.view !== 'front' || !(info.cls === 'long' || info.cls === 'round') || !bores.length) throw new Bad(`View ${sv.view}: a section is only for the front view of a shaft with a bore along it.`);
      pv.section = { x0: v.x0, x1: v.x1, y0: v.y0, y1: v.y1, bores, rects: shaftProfile(G, pv.bb) };
    }
    return { sv, v, pv, D: { dims: [], leaders: [], ordX: [], ordY: [], ordXE: [] }, hidden: !!sv.hidden };
  });
  const byKey = new Map(items.map((it) => [it.sv.view, it]));
  const need = (view, what) => {
    const it = byKey.get(view);
    if (!it) throw new Bad(`${what}: view "${view}" isn't on the sheet. Add it to views first.`);
    return it;
  };

  (spec.dims || []).forEach((d, i) => {
    const what = `Dimension ${i + 1} (${d.type || '?'}${d.view ? ` on ${d.view}` : ''})`;
    const pre = d.prefix ? String(d.prefix).slice(0, 12) : '', suf = d.suffix ? String(d.suffix).slice(0, 40) : '';
    if (d.type === 'h' || d.type === 'v') {
      const it = need(d.view, what), v = it.v, h = d.type === 'h';
      const lv = h ? v.xs : v.ys, base = h ? v.x0 : v.y0;
      const a = snap(lv, d.from, base, `${what} from`), b = snap(lv, d.to, base, `${what} to`);
      if (Math.abs(b - a) < 0.01) throw new Bad(`${what}: from and to are the same place.`);
      const side = d.side || (h ? 'top' : 'right');
      if (h ? !['top', 'bottom'].includes(side) : !['left', 'right'].includes(side)) throw new Bad(`${what}: a ${h ? 'horizontal' : 'vertical'} dimension goes ${h ? 'top or bottom' : 'left or right'}.`);
      const olv = h ? v.ys : v.xs, obase = h ? v.y0 : v.x0;
      const ref = d.at != null ? snap(olv, d.at, obase, `${what} at`) : (side === 'top' ? v.y1 : side === 'bottom' ? v.y0 : side === 'right' ? v.x1 : v.x0);
      const text = pre + fmt(Math.abs(b - a)) + suf;
      it.D.dims.push({ t: h ? 'h' : 'v', a, b, ref, side, text, off: d.offset != null ? Math.max(2, Math.min(60, Number(d.offset))) : undefined });
      values.push({ n: i + 1, text });
    } else if (d.type === 'hole' || d.type === 'diameter') {
      const it = need(d.view, what), v = it.v;
      const x = v.x0 + Number(d.at?.[0]), y = v.y0 + Number(d.at?.[1]);
      const pool = d.type === 'hole' ? v.holes : v.holes.concat(v.rounds);
      let best = null;
      // a hole: its centre or anywhere inside it. A diameter: a point on its circle (the centre picks the smallest).
      for (const f of pool) {
        const c = Math.hypot(f.c[0] - x, f.c[1] - y);
        const dd = d.type === 'hole' ? (c <= Math.max(SNAP, f.dia / 2) ? c : null) : (c <= SNAP ? f.dia / 1000 : Math.abs(c - f.dia / 2) <= SNAP ? Math.abs(c - f.dia / 2) : null);
        if (dd != null && (!best || dd < best.dd)) best = { f, dd };
      }
      if (!best) throw new Bad(`${what}: no ${d.type === 'hole' ? 'hole' : 'circle'} at ${d.at}. Holes in this view: ${v.holes.slice(0, 6).map((f) => `${r2(f.c[0] - v.x0)},${r2(f.c[1] - v.y0)}`).join('; ') || 'none'}.`);
      const f = best.f;
      let text = d.type === 'hole' && f.label && !d.plain ? f.label : 'Ø' + fmt(f.dia);
      if (d.count) { const same = pool.filter((q) => (q.label || '') === (f.label || '') && Math.abs(q.dia - f.dia) < 0.01).length; if (same > 1) text += '  x' + same; }
      text = pre + text + suf;
      it.D.leaders.push({ c: f.c, r: f.dia / 2, text, at: Array.isArray(d.text_at) ? d.text_at.map(Number) : undefined });
      values.push({ n: i + 1, text });
    } else if (d.type === 'ordinate') {
      const it = need(d.view, what), v = it.v;
      const from = d.from || (d.axis === 'y' ? 'bottom' : 'left');
      const pts = (Array.isArray(d.points) ? d.points : []).slice(0, 40);
      if (!pts.length) throw new Bad(`${what}: give points, each [x, y] in the view.`);
      for (const [k, p] of pts.entries()) {
        const px = snap(v.xs, p[0], v.x0, `${what} point ${k + 1} x`), py = snap(v.ys, p[1], v.y0, `${what} point ${k + 1} y`);
        if (d.axis === 'y') { if (from !== 'bottom') throw new Bad(`${what}: y ordinates run from the bottom edge.`); it.D.ordY.push({ v: py, ref: px, text: fmt(py - v.y0) }); }
        else if (from === 'right') it.D.ordXE.push({ v: px, ref: py, text: fmt(v.x1 - px) });
        else it.D.ordX.push({ v: px, ref: py, text: fmt(px - v.x0) });
      }
      values.push({ n: i + 1, text: `${pts.length} ordinates` });
    } else if (d.type === 'leader') {
      const it = need(d.view, what), v = it.v;
      const t = String(d.text || '').trim().slice(0, 80);
      if (!t) throw new Bad(`${what}: a leader needs text.`);
      const x = v.x0 + Number(d.at?.[0]), y = v.y0 + Number(d.at?.[1]);
      if (!(x >= v.x0 - 0.5 && x <= v.x1 + 0.5 && y >= v.y0 - 0.5 && y <= v.y1 + 0.5)) throw new Bad(`${what}: the arrow has to point at the part (inside ${r2(v.w)} x ${r2(v.h)}).`);
      it.D.leaders.push({ c: [x, y], r: 0, text: t, at: Array.isArray(d.text_at) ? d.text_at.map(Number) : undefined });
    } else if (d.type === 'text') {
      // handled when drawing, on the sheet
    } else throw new Bad(`${what}: type must be h, v, hole, diameter, ordinate, leader or text.`);
  });

  for (const it of items) it.m = viewMargins(it.D);
  // Positions and scale: what Claude gave, else the engine's own placement.
  let s = parseScale(spec.scale);
  const placedAll = items.every((it) => Number.isFinite(Number(it.sv.x)) && Number.isFinite(Number(it.sv.y)));
  let R = REGIONS[spec.template] || null;
  if (!placedAll || s == null) {
    const posOf = (it, i) => it.sv.pos || (i === 0 ? 'main' : ['right', 'above', 'left', 'below'][(i - 1) % 4]);
    const group = items.map((it, i) => ({ pos: posOf(it, i), pv: it.pv, m: it.m, it }));
    if (!group.some((g) => g.pos === 'main')) group[0].pos = 'main';
    let best = null;
    const fits = (Rg, L) => L.bb[2] - L.bb[0] <= Rg.ortho[2] - Rg.ortho[0] && L.bb[3] - L.bb[1] <= Rg.ortho[3] - Rg.ortho[1];
    for (const [tn, Rg] of Object.entries(REGIONS)) {
      if (s != null) {
        const L = layoutGroup(group, s);
        if (!best || (fits(Rg, L) && !best.fits)) best = { s, L, tn, R: Rg, fits: fits(Rg, L) };
        continue;
      }
      for (const sc of SCALES) {
        const L = layoutGroup(group, sc);
        if (fits(Rg, L)) { if (!best || sc > best.s + 1e-9) best = { s: sc, L, tn, R: Rg }; break; }
      }
    }
    if (!best) { const sc = SCALES[SCALES.length - 1]; best = { s: sc, L: layoutGroup(group, sc), tn: 'T1', R: REGIONS.T1 }; }
    s = best.s; R = R || best.R;
    if (!placedAll) {
      const L = best.L; const gw = L.bb[2] - L.bb[0], gh = L.bb[3] - L.bb[1];
      const ox = best.R.ortho[0] + (best.R.ortho[2] - best.R.ortho[0] - gw) / 2 - L.bb[0];
      const oy = best.R.ortho[1] + (best.R.ortho[3] - best.R.ortho[1] - gh) / 2 - L.bb[1];
      for (const p of L.placed) { p.it.it.sv = { ...p.it.it.sv, x: r2(ox + p.gx), y: r2(oy + p.gy) }; }
    }
  }
  R = R || REGIONS.T1;

  const svg = new Svg();
  const special = String(spec.special ?? tb.special ?? '').toUpperCase().slice(0, 70);
  const notes = ['MATERIAL - ' + (tb.material || ''), 'SPECIAL - ' + special, 'USE STEP FOR UNSPECIFIED GEOMETRY'];
  drawSheet(svg, { ...tb, scale: scaleText(s), notes });

  const boxes = [];
  for (const it of items) {
    const ox = Number(it.sv.x), oy = Number(it.sv.y);
    renderView(svg, it.pv, it.D, s, ox, oy, it.hidden);
    const w = it.v.w * s, h = it.v.h * s, m = it.m;
    const name = `${it.sv.view} view`;
    const auto = it.D.leaders.filter((l) => !l.at);
    boxes.push({ name, b: [ox - m.left, oy - m.bottom, ox + w + m.right, oy + h + m.top - (auto.length ? auto.length * 5.5 : 0)] });
    // leader text stacked above the view, running right
    if (auto.length) boxes.push({ name, b: [ox, oy + h + m.top - auto.length * 5.5, ox + w + 5 + Math.max(...auto.map((l) => textW(l.text, 3))), oy + h + m.top] });
    for (const l of it.D.leaders) if (l.at) { const tw = textW(l.text, 3) + 1; const right = l.at[0] >= ox + (l.c[0] - it.v.x0) * s; boxes.push({ name: `${name} callout "${l.text.slice(0, 20)}"`, own: name, b: [right ? l.at[0] : l.at[0] - tw, l.at[1] - 0.5, right ? l.at[0] + tw : l.at[0], l.at[1] + 3] }); }
  }
  // iso
  if (spec.iso !== false) {
    const pv = projectView(G, isoView(info.cls === 'plate' ? false : true));
    const [x0, y0, x1, y1] = pv.bb;
    const box = spec.iso && typeof spec.iso === 'object' ? [Number(spec.iso.x), Number(spec.iso.y), Number(spec.iso.x) + Number(spec.iso.w), Number(spec.iso.y) + Number(spec.iso.h)] : R.iso;
    if (box.every(Number.isFinite)) {
      const pad = 3;
      const si = Math.min((box[2] - box[0] - 2 * pad) / (x1 - x0 || 1), (box[3] - box[1] - 2 * pad) / (y1 - y0 || 1), s * 1.6);
      const ix = box[0] + (box[2] - box[0] - (x1 - x0) * si) / 2, iy = box[1] + (box[3] - box[1] - (y1 - y0) * si) / 2;
      for (const Lp of pv.vis) svg.poly(Lp.map((p) => [ix + (p[0] - x0) * si, iy + (p[1] - y0) * si]), 0.3);
      boxes.push({ name: '3D view', b: [ix, iy, ix + (x1 - x0) * si, iy + (y1 - y0) * si] });
    }
  }
  // quantity
  if (spec.qty !== false) {
    const q = spec.qty && typeof spec.qty === 'object' ? [Number(spec.qty.x), Number(spec.qty.y), Number(spec.qty.x) + Number(spec.qty.w ?? 60), Number(spec.qty.y) + Number(spec.qty.h ?? 30)] : R.qty;
    if (q.every(Number.isFinite)) {
      const qt = 'x' + (tb.qty || 1);
      const qs = Math.min((q[3] - q[1]) * 0.95, (q[2] - q[0]) / (qt.length * 0.6));
      svg.text((q[0] + q[2]) / 2, q[1] + (q[3] - q[1] - qs * 0.72) / 2, qt, qs, 'middle');
      boxes.push({ name: 'quantity', b: [(q[0] + q[2]) / 2 - textW(qt, qs) / 2, q[1] + (q[3] - q[1] - qs * 0.72) / 2, (q[0] + q[2]) / 2 + textW(qt, qs) / 2, q[1] + (q[3] - q[1] - qs * 0.72) / 2 + qs * 0.72] });
    }
  }
  // free text on the sheet
  for (const [i, d] of (spec.dims || []).entries()) {
    if (d.type !== 'text') continue;
    const t = String(d.text || '').trim().toUpperCase().slice(0, 80), x = Number(d.x), y = Number(d.y), size = Math.max(2, Math.min(8, Number(d.size) || 3.2));
    if (!t || !Number.isFinite(x) || !Number.isFinite(y)) throw new Bad(`Dimension ${i + 1} (text): needs text, x and y on the sheet.`);
    svg.text(x, y, t, size);
    boxes.push({ name: `text "${t.slice(0, 20)}"`, b: [x, y - size * 0.2, x + textW(t, size), y + size * 0.8] });
  }

  // checks: off the sheet, on the title block or notes, on each other
  const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const B = SHEET_AREAS.border;
  for (const x of boxes) {
    if (x.b[0] < B[0] || x.b[1] < B[1] || x.b[2] > B[2] || x.b[3] > B[3]) warnings.push(`${x.name} runs off the drawing area (${x.b.map(r2).join(', ')}; the area is ${B.join(', ')}).`);
    if (hit(x.b, SHEET_AREAS.title_block)) warnings.push(`${x.name} is on the title block.`);
    if (x.name !== 'quantity' && hit(x.b, SHEET_AREAS.notes)) warnings.push(`${x.name} is on the notes.`);
  }
  const owner = (x) => x.own || x.name;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (owner(boxes[i]) !== owner(boxes[j]) && boxes[i].name !== boxes[j].name && hit(boxes[i].b, boxes[j].b)) warnings.push(`${boxes[i].name} and ${boxes[j].name} overlap (with their dimensions).`);

  const used = { ...spec, scale: scaleText(s), views: items.map((it) => ({ ...it.sv })), special };
  return {
    doc: svg,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210">\n<rect width="297" height="210" fill="#fff"/>\n${svg.toSVG()}\n</svg>`,
    scale: s, cls: info.cls, template: 'free', warnings: [...new Set(warnings)], spec: used, values,
    boxes: boxes.map((x) => ({ name: x.name, box: x.b.map(r2) })),
  };
}

/**
 * The engine's own drawing written as a freehand layout, so Claude starts from what the engine
 * made instead of a blank sheet.
 */
export function engineLayout(G, info, pre) {
  const items = pre.items;
  const cache = {};
  let best = null;
  for (const [tn, R] of Object.entries(REGIONS)) {
    const rw = R.ortho[2] - R.ortho[0], rh = R.ortho[3] - R.ortho[1];
    for (const s of SCALES) {
      const L = layoutGroup(items, s); const w = L.bb[2] - L.bb[0], h = L.bb[3] - L.bb[1];
      if (w <= rw && h <= rh) { if (!best || s > best.s + 1e-9) best = { s, L, tn, R }; break; }
    }
  }
  if (!best) { const s = SCALES[SCALES.length - 1]; best = { s, L: layoutGroup(items, s), tn: 'T1', R: REGIONS.T1 }; }
  const { s, L, R } = best;
  const gw = L.bb[2] - L.bb[0], gh = L.bb[3] - L.bb[1];
  const ox = R.ortho[0] + (R.ortho[2] - R.ortho[0] - gw) / 2 - L.bb[0];
  const oy = R.ortho[1] + (R.ortho[3] - R.ortho[1] - gh) / 2 - L.bb[1];
  const views = [], dims = [];
  for (const p of L.placed) {
    const it = p.it; const [x0, y0] = it.pv.bb;
    views.push({ view: it.key, x: r2(ox + p.gx), y: r2(oy + p.gy), ...(it.hidden ? { hidden: true } : {}), ...(it.pv.section ? { section: true } : {}) });
    for (const d of it.D.dims) {
      const h = d.t === 'h';
      dims.push({ type: d.t, view: it.key, from: r2((h ? d.a - x0 : d.a - y0)), to: r2((h ? d.b - x0 : d.b - y0)), side: d.side });
    }
    const v = viewOf(G, info, it.key, cache);
    for (const l of it.D.leaders) {
      const at = [r2(l.c[0] - x0), r2(l.c[1] - y0)];
      const count = /\s+x\d+$/.test(l.text), bare = l.text.replace(/\s+x\d+$/, '');
      const hole = l.r > 0 && v.holes.find((h) => Math.hypot(h.c[0] - l.c[0], h.c[1] - l.c[1]) < 0.01 && Math.abs(h.dia / 2 - l.r) < 0.01);
      if (hole && hole.label === bare) { dims.push({ type: 'hole', view: it.key, at, ...(count ? { count: true } : {}) }); continue; }
      const dt = 'Ø' + fmt(2 * l.r);
      if (l.r > 0 && bare.startsWith(dt)) { dims.push({ type: 'diameter', view: it.key, at: [r2(l.c[0] + l.r - x0), at[1]], ...(bare.length > dt.length ? { suffix: bare.slice(dt.length) } : {}), ...(count ? { count: true } : {}) }); continue; }
      dims.push({ type: 'leader', view: it.key, at, text: l.text });
    }
    const pts = (arr) => arr.map((o) => [r2(o.v - x0), r2(o.ref - y0)]);
    if (it.D.ordX.length) dims.push({ type: 'ordinate', view: it.key, axis: 'x', from: 'left', points: pts(it.D.ordX) });
    if ((it.D.ordXE || []).length) dims.push({ type: 'ordinate', view: it.key, axis: 'x', from: 'right', points: pts(it.D.ordXE) });
    if (it.D.ordY.length) dims.push({ type: 'ordinate', view: it.key, axis: 'y', from: 'bottom', points: it.D.ordY.map((o) => [r2(o.ref - x0), r2(o.v - y0)]) });
  }
  return { version: FREE_VERSION, scale: scaleText(s), template: best.tn, views, dims, special: '' };
}

export { Bad as FreeLayoutError, planDrawing };
