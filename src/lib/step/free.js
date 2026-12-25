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
  VIEWS, V, isoView, projectView, holeFeatures, fmt, SCALES, scaleText, tubeWall, planDrawing,
  drawSheet, layoutGroup, holeLabel, REGIONS, SHEET, textW,
} from './engine.js';
import { DEPTH, Sheet, clashes, cutProfile, drawView } from './sheet.js';

export const FREE_VERSION = 2;
const KEYS = ['front', 'back', 'top', 'bottom', 'right', 'left'];
const SNAP = 0.3; // mm on the part
/** Places on the sheet that drawings must stay clear of, [x0, y0, x1, y1] in sheet mm. */
export const SHEET_AREAS = {
  border: [10, 10, 287, 200],
  title_block: [198, 7.8, 289, 94.7],
  notes: [10, 10, 70, 41],
};
/** Thread: tap drill and screw size, mm (DRAWING_RULES.md). */
export const THREADS = {
  M3: [2.5, 3], M4: [3.3, 4], M5: [4.2, 5], M6: [5, 6], M8: [6.8, 8], '#10-32': [4, 4.83], '1/4-20': [5.1, 6.35],
};
/** ±0.1 normally, ±1 for parts longer than 300 mm. */
export const defaultTolerance = (size) => (Math.max(...size) > 300 ? '±1 mm' : '±0.1 mm');
const r2 = (v) => Math.round(v * 100) / 100;
const uniqPush = (arr, v) => { if (!arr.some((q) => Math.abs(q - v) < 0.01)) arr.push(v); };

/**
 * One view of the part: projection, holes and the levels a dimension can snap to. Levels come from
 * the real edges, with a circle's true width, not from the short lines it's drawn with (those made a
 * Ø40 measure 39.98).
 */
function viewOf(G, info, key, cache) {
  if (cache[key]) return cache[key];
  const vw = VIEWS[key];
  const pv = projectView(G, vw, { exact: true });
  const P = (p) => [V.dot(p, vw.u), V.dot(p, vw.v)];
  const xs = [], ys = [], arcs = [], slopes = [];
  const both = (p) => { uniqPush(xs, p[0]); uniqPush(ys, p[1]); };
  // exact values first: circles, then straight ends
  for (const e of G.edges) {
    if (e.kind !== 'circle') continue;
    const c = P(e.center), n = [V.dot(e.axis, vw.u), V.dot(e.axis, vw.v), V.dot(e.axis, vw.d)];
    if (e.full) { const ex = e.radius * Math.sqrt(Math.max(0, 1 - n[0] ** 2)), ey = e.radius * Math.sqrt(Math.max(0, 1 - n[1] ** 2)); both([c[0] - ex, c[1] - ey]); both([c[0] + ex, c[1] + ey]); both(c); }
    else if (Math.abs(n[2]) > 0.9999) {
      both(c);
      if (!arcs.some((a) => Math.hypot(a.c[0] - c[0], a.c[1] - c[1]) < 0.01 && Math.abs(a.r - e.radius) < 0.01)) arcs.push({ c, r: e.radius, pts: e.pts.map(P) });
      // the arc's own outermost points, when it reaches them
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = [c[0] + dx * e.radius, c[1] + dy * e.radius]; if (e.pts.some((p) => { const t = P(p); return Math.hypot(t[0] - q[0], t[1] - q[1]) < e.radius * 0.12 + 0.01; })) uniqPush(dx ? xs : ys, dx ? q[0] : q[1]); }
    }
  }
  for (const e of G.edges) {
    if (e.kind === 'circle' && e.full) continue;
    const a = P(e.pts[0]), b = P(e.pts[e.pts.length - 1]); both(a); both(b);
    if (e.kind === 'line') { const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]); if (dx > 0.05 && dy > 0.05) slopes.push({ a, b, dx, dy }); }
  }
  for (const f of G.faces) {
    if ((f.kind !== 'cyl' && f.kind !== 'cone') || !f.full || Math.abs(V.dot(f.axis, vw.d)) > 0.001) continue;
    // a cone seen from the side: both its slanted lines
    if (f.kind === 'cone' && f.outward) {
      const half = Math.abs(f.half) > 6.3 ? f.half * Math.PI / 180 : f.half, n = V.norm(V.cross(f.axis, vw.d));
      for (const q of [1, -1]) { const [a, b] = [f.hmin, f.hmax].map((h) => P(V.add(V.add(f.o, V.mul(f.axis, h)), V.mul(n, q * (f.r + h * Math.tan(half)))))); slopes.push({ a, b, dx: Math.abs(a[0] - b[0]), dy: Math.abs(a[1] - b[1]) }); }
    }
  }
  // a rounded corner whose ends aren't plain arcs (a chamfer runs into it) still has its radius
  for (const f of G.faces) {
    if (f.kind !== 'cyl' || f.full || !f.loops || Math.abs(V.dot(f.axis, vw.d)) < 0.9999) continue;
    const c = P(f.o); if (arcs.some((a) => Math.hypot(a.c[0] - c[0], a.c[1] - c[1]) < 0.01 && Math.abs(a.r - f.r) < 0.01)) continue;
    both(c); arcs.push({ c, r: f.r, pts: f.loops.flat().map(P) });
  }
  const [bx0, by0, bx1, by1] = pv.bb;
  // the true outline: the level nearest the sampled one, a little outside it at most
  const exact = (arr, v, dir) => arr.filter((q) => Math.abs(q - v) < 0.06).sort((a, b) => dir * (b - a))[0] ?? v;
  const x0 = exact(xs, bx0, -1), x1 = exact(xs, bx1, 1), y0 = exact(ys, by0, -1), y1 = exact(ys, by1, 1);
  uniqPush(xs, x0); uniqPush(xs, x1); uniqPush(ys, y0); uniqPush(ys, y1);
  const extent = G.size[[0, 1, 2].reduce((m, i) => (Math.abs(vw.d[i]) > Math.abs(vw.d[m]) ? i : m), 0)];
  const ctx = { tapOk: info.cls !== 'plate', wall: info.cls === 'tube' ? tubeWall(G) : null };
  const groups = holeFeatures(G, vw);
  const holes = groups.filter((g) => g.segs.some((q) => q.hole)).map((g) => ({
    g, c: g.c, dia: Math.min(...g.segs.filter((q) => q.hole).map((q) => q.dia)), label: holeLabel(g, extent, ctx),
  }));
  // Round features seen end-on (a turned step, a boss).
  const rounds = groups.flatMap((g) => g.segs.filter((q) => !q.hole).map((q) => ({ c: g.c, dia: q.dia })));
  // the bigger circles of a stepped hole (a bearing seat over a bore)
  const steps = groups.flatMap((g) => g.segs.filter((q) => q.hole).map((q) => ({ c: g.c, dia: q.dia })));
  const inside = (v, a, b) => v > a - 0.01 && v < b + 0.01;
  const out = {
    key, vw, pv, x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, holes, rounds, steps, arcs, slopes, extent, ctx,
    xs: xs.filter((v) => inside(v, x0, x1)).sort((a, b) => a - b),
    ys: ys.filter((v) => inside(v, y0, y1)).sort((a, b) => a - b),
  };
  cache[key] = out;
  return out;
}

/** Whether the view is the same on both sides of its middle: every line has its mirror line. */
function mirrored(v, axis) {
  if (v['sym_' + axis] != null) return v['sym_' + axis];
  const k = axis === 'x' ? 0 : 1, m = axis === 'x' ? v.x0 + v.x1 : v.y0 + v.y1;
  const near = (p, L) => { for (let i = 1; i < L.length; i++) { const [a, b] = [L[i - 1], L[i]]; const dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / q)); if (Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]) < 0.06) return true; } return false; };
  const all = v.pv.vis.concat(v.pv.hid);
  const ok = all.length < 1500 && all.every((L) => [L[0], L[L.length >> 1], L[L.length - 1]].every((p) => { const q = p.slice(); q[k] = m - p[k]; return all.some((M) => near(q, M)); }));
  return (v['sym_' + axis] = ok);
}
const isHex = (G) => { const [, y, z] = G.size; return Math.abs(y / z - 2 / Math.sqrt(3)) < 0.01 || G.faces.filter((f) => f.kind === 'plane' && Math.abs(f.n[0]) < 0.001 && Math.abs(Math.abs(f.n[1]) - Math.sqrt(3) / 2) < 0.01).length >= 4; };

class Bad extends Error {}
/** Where the part really has an edge at this place, on the side the dimension is: its line ends there, not at the outline's corner. */
function edgeAt(it, h, side, q, ref, asked) {
  const me = h ? 0 : 1, sign = side === 'top' || side === 'right' ? -1 : 1, { pv } = it.v;
  for (const set of it.sv.section || it.sv.cut || it.hidden ? [pv.vis, pv.hid] : [pv.vis]) {
    const on = set.flat().filter((p) => Math.abs(p[me] - q) < 0.03).map((p) => p[1 - me]);
    if (on.length) return asked && on.some((o) => Math.abs(o - ref) < 0.03) ? ref : on.reduce((m, o) => (sign * (o - m) < 0 ? o : m));
  }
  return ref;
}
function snap(levels, rel, base, what) {
  const v = base + Number(rel);
  if (rel == null || !Number.isFinite(v)) throw new Bad(`${what}: not a number.`);
  let best = null;
  for (const l of levels) if (best == null || Math.abs(l - v) < Math.abs(best - v)) best = l;
  if (best == null || Math.abs(best - v) > SNAP) {
    const near = levels.map((l) => r2(l - base)).sort((a, b) => Math.abs(a - rel) - Math.abs(b - rel)).slice(0, 4);
    throw new Bad(`${what}: nothing on the part at ${r2(rel)}. Nearest edges: ${near.join(', ')}.`);
  }
  return best;
}

/** Turned steps and bores along the part's long axis, measured from the left of the front view. */
function turned(G) {
  const out = [];
  for (const f of G.faces) {
    if ((f.kind !== 'cyl' && f.kind !== 'cone') || !f.full || Math.abs(f.axis[0]) < 0.9999) continue;
    const a = f.o[0] + f.axis[0] * f.hmin, b = f.o[0] + f.axis[0] * f.hmax;
    out.push({ what: f.kind === 'cone' ? 'cone' : f.outward ? 'outside' : 'bore', ...(f.kind === 'cyl' ? { dia: r2(2 * f.r) } : {}), from: r2(Math.min(a, b)), to: r2(Math.max(a, b)) });
  }
  return out.sort((a, b) => a.from - b.from).slice(0, 40);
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
    const at = (p) => [r2(p[0] - v.x0), r2(p[1] - v.y0)];
    // group holes with the same callout, as a drawing would ("4X")
    const byLabel = new Map();
    for (const h of v.holes) { const k = h.label || `Ø${fmt(h.dia)}`; if (!byLabel.has(k)) byLabel.set(k, []); byLabel.get(k).push(at(h.c)); }
    const some = (a) => (a.length ? a.slice(0, 20) : undefined);
    views[key] = {
      size: [r2(v.w), r2(v.h)],
      x_edges: cap(v.xs.map((x) => r2(x - v.x0))),
      y_edges: cap(v.ys.map((y) => r2(y - v.y0))),
      holes: [...byLabel].map(([label, pts]) => ({ label, count: pts.length, at: pts.slice(0, 30) })),
      round: some([...new Set(v.rounds.map((r) => `Ø${fmt(r.dia)} at ${at(r.c)}`))]),
      radii: some(v.arcs.map((a) => `R${fmt(a.r)}, centre ${at(a.c)}`)),
      slanted: some([...new Set(v.slopes.map((q) => `${r2(q.dx)} x ${r2(q.dy)} at ${at([(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2])}`))]),
      same_on_both_sides: { left_right: mirrored(v, 'x'), top_bottom: mirrored(v, 'y') },
    };
  }
  const t = turned(G);
  return {
    part_size_mm: G.size.map(r2), shape_class: info.cls, ...(isHex(G) ? { hex: 'The part is hex stock. Dimension it across the flats (the smaller size), not corner to corner.' } : {}),
    ...(t.length ? { along_the_axis: t } : {}), views,
    sheet: { size: [SHEET.w, SHEET.h], keep_clear: SHEET_AREAS }, scales: SCALES.map((s) => scaleText(s)), threads: Object.fromEntries(Object.entries(THREADS).map(([k, q]) => [k, `drill ${q[0]}`])),
  };
}

function parseScale(s) {
  if (s == null || s === 'auto') return null;
  if (typeof s === 'number') return s;
  const m = String(s).trim().match(/^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/);
  if (!m || !Number(m[1]) || !Number(m[2])) throw new Bad(`Scale "${s}": write it like "2:1", "1:1" or "1:2", or "auto".`);
  return Number(m[1]) / Number(m[2]);
}

/** A hole's note: tap above, size on the line, THRU or depth below (DRAWING_RULES.md, "Holes and threads"). */
function holeNote(f, v, d, same, sym, what) {
  // a hole crossed by another one comes in pieces: the same size in a row is one hole
  const runs = (f.g.runs || []).map((q) => ({ ...q, segs: q.segs.reduce((o, g) => { const l = o[o.length - 1]; if (l && Math.abs(l.dia - g.dia) < 0.01) { l.z0 = Math.min(l.z0, g.z0); l.z1 = Math.max(l.z1, g.z1); l.len = l.z1 - l.z0; } else o.push({ ...g }); return o; }, []) })), r = runs[0]; if (!r) return { above: ['Ø' + fmt(f.dia)], below: [] };
  const main = r.segs.reduce((m, q) => (q.dia < m.dia ? q : m), r.segs[0]);
  const thru = (q) => !q.capHi && !q.capLo, all = runs.every(thru), blind = !thru(r);
  const near = (a, b) => Math.abs(a - b) < 0.06;
  let thread = null;
  if (d.thread && d.thread !== 'none') {
    thread = Object.keys(THREADS).find((k) => k.toLowerCase() === String(d.thread).toLowerCase().replace(/^10-32$/, '#10-32'));
    if (!thread) throw new Bad(`${what}: thread "${d.thread}" isn't in the table. Use ${Object.keys(THREADS).join(', ')} or "none".`);
    const [drill, screw] = THREADS[thread];
    if (main.dia < drill - 0.3 || main.dia > screw + 0.3) throw new Bad(`${what}: ${thread} doesn't fit a Ø${fmt(main.dia)} hole (drill ${drill}, screw ${screw}).`);
  } else if (!d.thread) {
    // the tap drill itself, or a screw-sized hole that stops inside a shaft's end
    thread = Object.keys(THREADS).find((k) => k !== 'M6' && near(main.dia, THREADS[k][0]) && (blind || v.ctx.tapOk)) || null;
    if (!thread && blind && Math.abs(v.vw.d[0]) > 0.99) thread = Object.keys(THREADS).find((k) => near(main.dia, THREADS[k][1])) || null;
  }
  const above = [], below = [];
  let td = '';
  if (d.thread_depth != null) { if (!thread || !(d.thread_depth > 0) || (blind && d.thread_depth > main.len + 0.01)) throw new Bad(`${what}: thread_depth needs a thread and can't be deeper than the hole (${fmt(main.len)}).`); td = ` ${DEPTH}${fmt(Number(d.thread_depth))}`; }
  if (thread) above.push(`${thread} TAP${td}`);
  above.push(`${same > 1 ? same + 'X ' : ''}Ø${fmt(thread ? THREADS[thread][0] : main.dia)}`);
  if (all) below.push('THRU'); else if (!blind) below.push(v.ctx.wall ? 'THRU 1 WALL' : 'THRU');
  else {
    const two = runs.length === 2 && near(runs[1].segs.reduce((m, q) => (q.dia < m.dia ? q : m)).dia, main.dia);
    const other = two ? runs[1].segs.reduce((m, q) => (q.dia < m.dia ? q : m)).len : null;
    if (two && Math.abs(other - main.len) > 0.05) below.push(`${DEPTH}${fmt(main.len)} / ${DEPTH}${fmt(other)}`);
    else below.push(`${DEPTH}${fmt(main.len)}${two && !sym ? ' BOTH ENDS' : ''}`);
    if (r.capHi && !two) below.push('FAR SIDE');
  }
  for (const q of r.segs) if (q !== main) below.push(`Ø${fmt(q.dia)} ${DEPTH}${fmt(q.len)}${Math.abs(q.z0 - r.zLo) < 0.02 && Math.abs(q.z1 - r.zHi) > 0.02 ? ' FAR SIDE' : ''}`);
  return { above, below, thread };
}

/** The part of a long view to leave out: inside the longest stretch with no feature in it. */
function autoBreak(it, s, target) {
  const v = it.v, cut = v.w - target / s; if (cut < 5 / s) return null;
  const used = v.xs.concat(it.D.dims.filter((d) => d.t === 'h').flatMap((d) => [d.a, d.b])).sort((a, b) => a - b);
  // the middle of a symmetric part is a level, but nothing happens there
  let best = null;
  for (let i = 1; i < used.length; i++) if (!best || used[i] - used[i - 1] > best[1] - best[0]) best = [used[i - 1], used[i]];
  const pad = 5 / s, a = best[0] + pad, b = best[1] - pad; if (b - a < 5 / s) return null;
  const len = Math.min(cut, b - a), mid = Math.max(a + len / 2, Math.min(b - len / 2, (v.x0 + v.x1) / 2));
  return [mid - len / 2, mid + len / 2];
}

const lines = (s) => String(s).split('\n').map((q) => q.trim()).filter(Boolean);
const xy = (p) => (Array.isArray(p) ? p.slice(0, 2).map(Number) : undefined);

/**
 * Builds the sheet from a freehand layout. Returns the drawing (same shape as makeDrawing's) plus
 * `warnings` (overlaps, off the sheet), `missing` (sizes nobody gave yet), the layout as it was
 * actually drawn (`spec`, with every position filled in) and the measured values (`values`).
 */
export function makeFreeDrawing(G, info, tb, spec) {
  if (!spec || !Array.isArray(spec.views) || !spec.views.length) throw new Bad('The layout needs at least one view.');
  const cache = {};
  const warnings = [];
  const values = [];
  const given = []; // every size on the sheet, for the missing check
  const items = spec.views.map((sv, i) => {
    if (!KEYS.includes(sv.view)) throw new Bad(`View ${i + 1}: "${sv.view}" isn't a view. Use ${KEYS.join(', ')}.`);
    if (spec.views.findIndex((q) => q.view === sv.view) !== i) throw new Bad(`View ${i + 1}: "${sv.view}" is on the sheet twice.`);
    const v = viewOf(G, info, sv.view, cache);
    const it = { sv, v, pv: { ...v.pv, bb: [v.x0, v.y0, v.x1, v.y1] }, D: { dims: [], notes: [], ords: [], zeros: [], stock: [], sym: null }, hidden: !!sv.hidden, own: parseScale(sv.scale), cuts: [], brk: null };
    if (sv.section || sv.cut) {
      const P = cutProfile(G, v.vw, it.pv.bb);
      if (info.cls === 'tube' || info.cls === 'plate' || !P.bores.length) throw new Bad(`View ${sv.view}: a cut needs a shaft or spacer with a bore along the view. Use the view that shows the part from the side.`);
      it.profile = P;
      const ranges = sv.section ? [[0, v.w]] : Array.isArray(sv.cut[0]) ? sv.cut : [sv.cut];
      it.cuts = ranges.map((c) => { const a = Math.max(0, Number(c[0])), b = Math.min(v.w, Number(c[1])); if (!(b - a > 0.1)) throw new Bad(`View ${sv.view}: cut is [from, to] in mm along the view, like [0, 30].`); return [v.x0 + a, v.x0 + b]; });
      if (P.across) warnings.push(`View ${sv.view}: the part has ${P.across === 1 ? 'a hole' : 'holes'} across it that the cut doesn't show.`);
      it.axis = P.bores[0].yc;
    } else {
      const f = info.cls === 'round' && G.faces.find((q) => q.kind === 'cyl' && q.full && Math.abs(V.dot(q.axis, v.vw.u)) > 0.9999);
      if (f) it.axis = V.dot(f.o, v.vw.v);
    }
    return it;
  });
  const byKey = new Map(items.map((it) => [it.sv.view, it]));
  const need = (view, what) => {
    const it = byKey.get(view);
    if (!it) throw new Bad(`${what}: view "${view}" isn't on the sheet. Add it to views first.`);
    return it;
  };
  for (const [i, d] of (spec.dims || []).entries()) if (d.type === 'symmetric') {
    const what = `Dimension ${i + 1} (symmetric)`, it = need(d.view, what), axis = d.axis || 'x';
    if (axis !== 'x' && axis !== 'y') throw new Bad(`${what}: axis is "x" (left and right the same) or "y" (top and bottom the same).`);
    if (!mirrored(it.v, axis)) throw new Bad(`${what}: the ${d.view} view isn't the same on both sides, so it can't be marked symmetric.`);
    it.D.sym = axis;
  }
  const anySym = items.some((it) => it.D.sym);

  (spec.dims || []).forEach((d, i) => {
    const what = `Dimension ${i + 1} (${d.type || '?'}${d.view ? ` on ${d.view}` : ''})`;
    const pre = d.prefix ? String(d.prefix).slice(0, 12) : '', suf = d.suffix ? String(d.suffix).slice(0, 40).toUpperCase() : '';
    const note = (it, n, first) => {
      const above = n.above.slice(), below = (n.below || []).slice();
      if (pre) above[above.length - 1] = pre + above[above.length - 1];
      const [s0, ...rest] = suf.split('\n'); if (s0.trim()) above[above.length - 1] += (/^\s/.test(s0) ? '' : ' ') + s0.trimEnd(); below.push(...rest.map((q) => q.trim()).filter(Boolean));
      it.D.notes.push({ c: n.c, r: n.r, tip: n.tip, above, below, at: xy(d.text_at) });
      if (first !== false) values.push({ n: i + 1, text: above.concat(below).join(' | ') });
    };
    if (d.type === 'h' || d.type === 'v' || d.type === 'baseline') {
      const it = need(d.view, what), v = it.v, h = d.type === 'baseline' ? (d.axis || 'x') === 'x' : d.type === 'h';
      const lv = h ? v.xs : v.ys, base = h ? v.x0 : v.y0;
      const place = (q, n) => (q === 'left' || q === 'bottom' ? (h ? v.x0 : v.y0) : q === 'right' || q === 'top' ? (h ? v.x1 : v.y1) : snap(lv, q, base, `${what} ${n}`));
      const a = place(d.from, 'from');
      const side = d.side || (h ? 'bottom' : 'right');
      if (h ? !['top', 'bottom'].includes(side) : !['left', 'right'].includes(side)) throw new Bad(`${what}: a ${h ? 'horizontal' : 'vertical'} dimension goes ${h ? 'top or bottom' : 'left or right'}.`);
      const olv = h ? v.ys : v.xs, obase = h ? v.y0 : v.x0;
      const ref = d.at != null ? snap(olv, d.at, obase, `${what} at`) : (side === 'top' ? v.y1 : side === 'bottom' ? v.y0 : side === 'right' ? v.x1 : v.x0);
      // a distance to a hole: its line runs to the hole's centre, the hole nearest the dimension
      // any other distance: it runs to the part's own edge there, which can be further in than the outline
      const edges = h ? [v.x0, v.x1] : [v.y0, v.y1], me = h ? 0 : 1, sign = side === 'top' || side === 'right' ? -1 : 1;
      const edge = (q) => edgeAt(it, h, side, q, ref, d.at != null);
      const reach = (q) => {
        if (edges.some((e) => Math.abs(e - q) < 0.02)) return { at: edge(q), gap: 1 };
        const on = v.holes.filter((o) => Math.abs(o.c[me] - q) < 0.02).map((o) => o.c[1 - me]).sort((m, n) => sign * (m - n));
        return !on.length || (d.at != null && on.some((o) => Math.abs(o - ref) < 0.02)) ? { at: edge(q), gap: 1 } : { at: on[0], gap: 0 };
      };
      const to = Array.isArray(d.to) ? d.to.slice(0, 12) : [d.to];
      if (d.type !== 'baseline' && to.length > 1) throw new Bad(`${what}: use type "baseline" for several lengths from one zero.`);
      for (const q of to) {
        const b = place(q, 'to');
        if (Math.abs(b - a) < 0.01) throw new Bad(`${what}: from and to are the same place.`);
        const size = Math.abs(b - a), dia = d.dia && [...v.rounds, ...G.faces.filter((f) => f.kind === 'cyl' && f.full).map((f) => ({ dia: 2 * f.r }))].some((f) => Math.abs(f.dia - size) < 0.03);
        if (d.dia && !dia) throw new Bad(`${what}: ${fmt(size)} isn't a diameter on this part.`);
        const text = lines(pre + (dia ? 'Ø' : '') + fmt(size) + (suf && !/^[\s\n]/.test(suf) ? ' ' : '') + suf);
        it.D.dims.push({ t: h ? 'h' : 'v', a, b, ref, refs: [reach(a), reach(b)], side, lines: text, text_side: d.text_side, off: d.offset != null && to.length === 1 ? Math.max(2, Math.min(60, Number(d.offset))) : undefined });
        given.push(size); values.push({ n: i + 1, text: text.join(' | ') });
      }
    } else if (d.type === 'hole' || d.type === 'diameter') {
      const it = need(d.view, what), v = it.v;
      const x = v.x0 + Number(d.at?.[0]), y = v.y0 + Number(d.at?.[1]);
      const pool = d.type === 'hole' ? v.holes : v.holes.concat(v.rounds, v.steps);
      let best = null;
      // a hole: its centre or anywhere inside it. A diameter: a point on its circle (the centre picks the smallest).
      for (const f of pool) {
        const c = Math.hypot(f.c[0] - x, f.c[1] - y);
        const dd = d.type === 'hole' ? (c <= Math.max(SNAP, f.dia / 2) ? c : null) : (c <= SNAP ? f.dia / 1000 : Math.abs(c - f.dia / 2) <= SNAP ? Math.abs(c - f.dia / 2) : null);
        if (dd != null && (!best || dd < best.dd)) best = { f, dd };
      }
      if (!best) throw new Bad(`${what}: no ${d.type === 'hole' ? 'hole' : 'circle'} at ${d.at}. ${d.type === 'hole' ? 'Holes' : 'Circles'} in this view: ${pool.slice(0, 6).map((f) => `Ø${fmt(f.dia)} at ${r2(f.c[0] - v.x0)},${r2(f.c[1] - v.y0)}`).join('; ') || 'none'}.`);
      const f = best.f;
      const same = d.count ? pool.filter((q) => (q.label || '') === (f.label || '') && Math.abs(q.dia - f.dia) < 0.01).length : 1;
      const n = d.type === 'hole' && !d.plain ? holeNote(f, v, d, same, anySym, what) : { above: [`${same > 1 ? same + 'X ' : ''}Ø${fmt(f.dia)}`], below: [] };
      f.said = (f.said || 0) + 1; if (d.count) for (const q of pool) if ((q.label || '') === (f.label || '') && Math.abs(q.dia - f.dia) < 0.01) q.said = 1;
      given.push(f.dia); note(it, { ...n, c: f.c, r: f.dia / 2 });
    } else if (d.type === 'radius') {
      const it = need(d.view, what), v = it.v, p = [v.x0 + Number(d.at?.[0]), v.y0 + Number(d.at?.[1])];
      let best = null;
      for (const a of v.arcs) for (const q of a.pts) { const g = Math.hypot(q[0] - p[0], q[1] - p[1]); if (!best || g < best.g) best = { a, g, q }; }
      if (!best || best.g > Math.max(1, best.a.r * 0.4)) throw new Bad(`${what}: no rounded corner at ${d.at}. In this view: ${v.arcs.slice(0, 6).map((a) => `R${fmt(a.r)} at ${r2(a.pts[a.pts.length >> 1][0] - v.x0)},${r2(a.pts[a.pts.length >> 1][1] - v.y0)}`).join('; ') || 'none'}.`);
      const a = best.a, same = d.count ? v.arcs.filter((q) => Math.abs(q.r - a.r) < 0.01).length : 1;
      note(it, { above: [`${same > 1 ? same + 'X ' : ''}R${fmt(a.r)}`], c: best.q, r: 0, tip: best.q });
    } else if (d.type === 'chamfer') {
      const it = need(d.view, what), v = it.v, p = [v.x0 + Number(d.at?.[0]), v.y0 + Number(d.at?.[1])];
      let best = null;
      for (const q of v.slopes) { const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2], g = Math.hypot(m[0] - p[0], m[1] - p[1]); if (!best || g < best.g) best = { q, g, m }; }
      if (!best || best.g > Math.max(1, Math.max(best.q.dx, best.q.dy))) throw new Bad(`${what}: no slanted edge at ${d.at}. In this view: ${v.slopes.slice(0, 6).map((q) => `${r2((q.a[0] + q.b[0]) / 2 - v.x0)},${r2((q.a[1] + q.b[1]) / 2 - v.y0)}`).join('; ') || 'none'}.`);
      const { dx, dy } = best.q, ang = Math.atan2(dy, dx) * 180 / Math.PI;
      note(it, { above: [`${fmt(dx)} × ${fmt(Math.round(ang * 10) / 10)}°`], c: best.m, r: 0, tip: best.m });
    } else if (d.type === 'ordinate') {
      const it = need(d.view, what), v = it.v, axis = d.axis === 'y' ? 'y' : 'x', h = axis === 'x';
      const from = d.from ?? (h ? 'left' : 'bottom');
      const zero = h && from === 'left' ? v.x0 : h && from === 'right' ? v.x1 : !h && from === 'bottom' ? v.y0 : !h && from === 'top' ? v.y1 : snap(h ? v.xs : v.ys, from, h ? v.x0 : v.y0, `${what} from`);
      const side = d.side || (h ? 'bottom' : 'left');
      if (h ? !['top', 'bottom'].includes(side) : !['left', 'right'].includes(side)) throw new Bad(`${what}: side is ${h ? 'top or bottom' : 'left or right'}.`);
      const pts = (Array.isArray(d.points) ? d.points : []).slice(0, 40);
      if (!pts.length) throw new Bad(`${what}: give points, each [x, y] in the view.`);
      it.D.ords.push({ axis, zero, side, zref: edgeAt(it, h, side, zero, side === 'top' ? v.y1 : side === 'bottom' ? v.y0 : side === 'right' ? v.x1 : v.x0), pts: pts.map((p, k) => {
        const px = snap(v.xs, p[0], v.x0, `${what} point ${k + 1} x`), py = snap(v.ys, p[1], v.y0, `${what} point ${k + 1} y`);
        const size = Math.abs((h ? px : py) - zero); given.push(size);
        return { v: h ? px : py, ref: h ? py : px, text: fmt(size) };
      }) });
      values.push({ n: i + 1, text: it.D.ords[it.D.ords.length - 1].pts.map((p) => p.text).join(', ') });
    } else if (d.type === 'leader') {
      const it = need(d.view, what), v = it.v;
      const t = lines(String(d.text || '').toUpperCase().slice(0, 80));
      if (!t.length) throw new Bad(`${what}: a leader needs text.`);
      const x = v.x0 + Number(d.at?.[0]), y = v.y0 + Number(d.at?.[1]);
      if (!(x >= v.x0 - 0.5 && x <= v.x1 + 0.5 && y >= v.y0 - 0.5 && y <= v.y1 + 0.5)) throw new Bad(`${what}: the arrow has to point at the part (inside ${r2(v.w)} x ${r2(v.h)}).`);
      it.D.notes.push({ c: [x, y], r: 0, above: [t[0]], below: t.slice(1), at: xy(d.text_at) });
    } else if (d.type === 'zero') {
      const it = need(d.view, what), v = it.v;
      const x = snap(v.xs, d.at?.[0], v.x0, `${what} x`), y = d.at?.[1] == null ? (v.y0 + v.y1) / 2 : snap(v.ys, d.at[1], v.y0, `${what} y`);
      it.D.zeros.push([x, y]);
    } else if (d.type === 'stock') {
      const c = d.corner || 'top-right';
      if (!['top-right', 'top-left', 'bottom-right', 'bottom-left'].includes(c)) throw new Bad(`${what}: corner is top-right, top-left, bottom-right or bottom-left.`);
      need(d.view, what).D.stock.push(c);
    } else if (d.type === 'symmetric' || d.type === 'text') {
      // symmetric is read above, text goes straight on the sheet
    } else throw new Bad(`${what}: type must be h, v, baseline, ordinate, hole, diameter, radius, chamfer, zero, symmetric, stock, leader or text.`);
  });

  // ---- scale, breaks and places
  const breakFor = (it, s) => {
    const b = it.sv.break; if (!b) return null;
    if (Array.isArray(b)) {
      const q = [it.v.x0 + Number(b[0]), it.v.x0 + Number(b[1])];
      if (!(q[1] - q[0] > 0.1 && q[0] > it.v.x0 && q[1] < it.v.x1)) throw new Bad(`View ${it.sv.view}: break is [from, to] in mm along the view, both inside it.`);
      return q;
    }
    return autoBreak(it, s, Math.max(30, Math.min(260, Number(it.sv.length) || 130)));
  };
  const scaleOf = (it, s) => it.own ?? s;
  // Everything a view takes up, measured by drawing it once on a scrap sheet.
  const measure = (it, s) => {
    const q = scaleOf(it, s); it.brk = breakFor(it, q);
    const sh = new Sheet(); drawView(sh, it, q, 0, 0); const b = sh.box();
    const w = it.v.w * q - (it.brk ? (it.brk[1] - it.brk[0]) * q - 6 : 0), h = it.v.h * q;
    const tag = Math.abs(q - s) > 1e-6 ? 5.5 : 0;
    return { w, h, m: { left: -b[0], bottom: -b[1] + tag, right: b[2] - w, top: b[3] - h, leaderW: 0 } };
  };
  let s = parseScale(spec.scale);
  const placedAll = items.every((it) => it.sv.x != null && it.sv.y != null && Number.isFinite(Number(it.sv.x)) && Number.isFinite(Number(it.sv.y)));
  let R = REGIONS[spec.template] || null;
  if (!placedAll || s == null) {
    const posOf = (it, i) => it.sv.pos || (i === 0 ? 'main' : ['right', 'above', 'left', 'below'][(i - 1) % 4]);
    const layout = (sc) => {
      const g = items.map((it, i) => { const M = measure(it, sc); return { pos: posOf(it, i), pv: { bb: [0, 0, M.w, M.h] }, m: M.m, it }; });
      if (!g.some((q) => q.pos === 'main')) g[0].pos = 'main';
      return layoutGroup(g, 1);
    };
    const fits = (Rg, L) => L.bb[2] - L.bb[0] <= Rg.ortho[2] - Rg.ortho[0] && L.bb[3] - L.bb[1] <= Rg.ortho[3] - Rg.ortho[1];
    let best = null;
    for (const sc of s != null ? [s] : SCALES) {
      const L = layout(sc);
      for (const [tn, Rg] of Object.entries(REGIONS)) if ((!spec.template || spec.template === tn) && fits(Rg, L)) { best = { s: sc, L, R: Rg }; break; }
      if (best) break;
    }
    if (!best) { const sc = s ?? SCALES[SCALES.length - 1]; best = { s: sc, L: layout(sc), R: R || REGIONS.T1 }; }
    s = best.s; R = R || best.R;
    if (!placedAll) {
      const L = best.L, O = best.R.ortho; const gw = L.bb[2] - L.bb[0], gh = L.bb[3] - L.bb[1];
      const ox = O[0] + (O[2] - O[0] - gw) / 2 - L.bb[0], oy = O[1] + (O[3] - O[1] - gh) / 2 - L.bb[1];
      for (const p of L.placed) p.it.it.sv = { ...p.it.it.sv, x: r2(ox + p.gx), y: r2(oy + p.gy) };
    }
  }
  R = R || REGIONS.T1;

  const sh = new Sheet();
  // The sheet prints BREAK SHARP EDGES by itself, so it isn't said twice.
  const special = String(spec.special ?? tb.special ?? '').toUpperCase().replace(/[\s,;.]*\bBREAK (ALL )?SHARP EDGES\b[\s,;.]*/g, ' ').trim().slice(0, 70);
  const notes = ['MATERIAL - ' + (tb.material || ''), 'SPECIAL - ' + special, 'BREAK SHARP EDGES', 'USE STEP FOR UNSPECIFIED GEOMETRY'];
  const tolerance = String(spec.tolerance || tb.tolerance || defaultTolerance(G.size)).slice(0, 16);
  drawSheet(sh, { ...tb, tolerance, scale: scaleText(s), notes, projection: true });

  const boxes = [];
  for (const it of items) {
    const q = scaleOf(it, s), ox = Number(it.sv.x), oy = Number(it.sv.y), name = `${it.sv.view} view`;
    it.brk = breakFor(it, q);
    if (it.brk) for (const d of it.D.dims) if (d.t === 'h') for (const x of [d.a, d.b]) if (x > it.brk[0] && x < it.brk[1]) throw new Bad(`${name}: a dimension ends at ${r2(x - it.v.x0)}, inside the part that the break leaves out (${r2(it.brk[0] - it.v.x0)} to ${r2(it.brk[1] - it.v.x0)}).`);
    const from = sh.ops.length; drawView(sh, it, q, ox, oy);
    let b = sh.box(from);
    if (Math.abs(q - s) > 1e-6) { const w = it.v.w * q - (it.brk ? (it.brk[1] - it.brk[0]) * q - 6 : 0); sh.next(it.sv.view); sh.put(ox + w / 2, b[1] - 5, scaleText(q), 3.6, 'middle'); b = sh.box(from); }
    boxes.push({ name, b });
  }
  // iso, at a round scale, which it says when it isn't the sheet's
  if (spec.iso !== false) {
    const pv = projectView(G, isoView(info.cls === 'plate' ? false : true), { exact: true });
    const [x0, y0, x1, y1] = pv.bb;
    const box = spec.iso && typeof spec.iso === 'object' ? [Number(spec.iso.x), Number(spec.iso.y), Number(spec.iso.x) + Number(spec.iso.w), Number(spec.iso.y) + Number(spec.iso.h)] : (tb.qty || 1) > 1 || R !== REGIONS.T1 ? R.iso : [74, 13, 195, 94];
    if (box.every(Number.isFinite)) {
      const pad = 2, fit = Math.min((box[2] - box[0] - 2 * pad) / (x1 - x0 || 1), (box[3] - box[1] - 2 * pad - 6) / (y1 - y0 || 1));
      const si = (spec.iso && parseScale(spec.iso.scale)) || (fit >= s ? SCALES.find((q) => q <= fit + 1e-9 && q <= s * 1.01) : SCALES.find((q) => q <= fit + 1e-9)) || fit;
      const ix = box[0] + (box[2] - box[0] - (x1 - x0) * si) / 2, iy = box[1] + 6 + (box[3] - box[1] - 6 - (y1 - y0) * si) / 2;
      const from = sh.ops.length; sh.next('3D');
      for (const Lp of pv.vis) sh.run(Lp.map((p) => [ix + (p[0] - x0) * si, iy + (p[1] - y0) * si]), 0.3, 'part');
      if (Math.abs(si - s) > 1e-6) { sh.next(); sh.put(ix + (x1 - x0) * si / 2, iy - 5, scaleText(si), 3.6, 'middle'); }
      boxes.push({ name: '3D view', b: sh.box(from) });
    }
  } else warnings.push('There is no 3D view. Every drawing has one.');
  // quantity: only when there's more than one
  if (spec.qty !== false && (tb.qty || 1) > 1) {
    const q = spec.qty && typeof spec.qty === 'object' ? [Number(spec.qty.x), Number(spec.qty.y), Number(spec.qty.x) + Number(spec.qty.w ?? 60), Number(spec.qty.y) + Number(spec.qty.h ?? 30)] : R.qty;
    if (q.every(Number.isFinite)) {
      const qt = tb.qty + 'X';
      const qs = Math.min((q[3] - q[1]) * 0.95, (q[2] - q[0]) / (qt.length * 0.6), 34);
      const from = sh.ops.length; sh.next('quantity');
      sh.put((q[0] + q[2]) / 2, q[1] + (q[3] - q[1] - qs * 0.72) / 2, qt, qs, 'middle');
      boxes.push({ name: 'quantity', b: sh.box(from) });
    }
  }
  // free text on the sheet
  for (const [i, d] of (spec.dims || []).entries()) {
    if (d.type !== 'text') continue;
    const t = String(d.text || '').trim().toUpperCase().slice(0, 80), x = Number(d.x), y = Number(d.y), size = Math.max(2, Math.min(8, Number(d.size) || 3.2));
    if (!t || d.x == null || d.y == null || !Number.isFinite(x) || !Number.isFinite(y)) throw new Bad(`Dimension ${i + 1} (text): needs text, x and y on the sheet.`);
    sh.next('sheet'); sh.put(x, y, t, size);
    boxes.push({ name: `text "${t.slice(0, 20)}"`, b: [x, y, x + textW(t, size), y + size * 0.72], text: true });
  }

  // the revision, big and on the drawing itself: the free place nearest the middle of the sheet
  if (tb.revision) {
    const h = 17, w = 19, taken = boxes.map((x) => x.b).concat([SHEET_AREAS.title_block, SHEET_AREAS.notes]);
    const free = (b) => !taken.some((q) => b[0] < q[2] + 3 && b[2] > q[0] - 3 && b[1] < q[3] + 3 && b[3] > q[1] - 3);
    const spots = [];
    for (let x = 13; x + w <= 284; x += 3) for (let y = 13; y + h <= 197; y += 3) spots.push([x, y, x + w, y + h]);
    const far = (q) => Math.hypot((q[0] + q[2]) / 2 - SHEET.w / 2, (q[1] + q[3]) / 2 - SHEET.h / 2);
    spots.sort((p, q) => far(p) - far(q));
    const b = spots.find(free) || [265, 180, 265 + w, 180 + h];
    sh.next('revision');
    sh.run([[b[0], b[1]], [b[2], b[1]], [(b[0] + b[2]) / 2, b[3]], [b[0], b[1]]], 0.5, 'part');
    sh.put((b[0] + b[2]) / 2, b[1] + 2.4, String(tb.revision), 8, 'middle');
    boxes.push({ name: 'the revision triangle', b });
  }

  // checks: off the sheet, on the title block or notes, on each other, text on lines
  const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const B = SHEET_AREAS.border;
  for (const x of boxes) {
    if (x.b[0] < B[0] || x.b[1] < B[1] || x.b[2] > B[2] || x.b[3] > B[3]) warnings.push(`${x.name} runs off the drawing area (${x.b.map(r2).join(', ')}; the area is ${B.join(', ')}).`);
    if (hit(x.b, SHEET_AREAS.title_block)) warnings.push(`${x.name} is on the title block.`);
    if (hit(x.b, SHEET_AREAS.notes)) warnings.push(`${x.name} is on the notes.`);
  }
  // text next to a view is checked against its lines below, so STOCK can sit between two dimensions
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (!boxes[i].text && !boxes[j].text && hit(boxes[i].b, boxes[j].b)) warnings.push(`${boxes[i].name} and ${boxes[j].name} overlap (with their dimensions).`);
  warnings.push(...clashes(sh));

  // sizes the student would miss
  const missing = [], has = (n) => given.some((g) => Math.abs(g - n) < 0.03);
  const sizes = isHex(G) ? [G.size[0], G.size[2]] : G.size;
  for (const n of sizes) if (!has(n) && !missing.some((m) => m.n === n) && !given.some((g) => Math.abs(g - n) < 0.06)) missing.push({ n, text: `the overall size ${fmt(n)}` });
  for (const t of turned(G)) if (t.what === 'outside' && !has(t.dia)) missing.push({ n: t.dia, text: `the outside diameter Ø${fmt(t.dia)} (from ${t.from} to ${t.to} on the front view)` });
  if (info.cls !== 'plate') {
    const seen = new Set();
    for (const key of KEYS) {
      const v = viewOf(G, info, key, cache);
      for (const h of v.holes) {
        const id = `${fmt(h.dia)}`; if (seen.has(id)) continue;
        if (!KEYS.some((k) => cache[k]?.holes.some((q) => q.said && Math.abs(q.dia - h.dia) < 0.01)) && !has(h.dia)) { seen.add(id); missing.push({ n: h.dia, text: `a callout for the Ø${fmt(h.dia)} hole (${key} view)` }); }
      }
    }
  }

  const used = { ...spec, version: FREE_VERSION, scale: scaleText(s), views: items.map((it) => ({ ...it.sv })), special, tolerance };
  return {
    doc: sh,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210">\n<rect width="297" height="210" fill="#fff"/>\n${sh.toSVG()}\n</svg>`,
    scale: s, cls: info.cls, template: 'free', warnings: [...new Set(warnings)], missing: [...new Set(missing.map((m) => m.text))], spec: used, values,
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
