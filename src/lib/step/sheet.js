// The renderer behind freehand drawings (free.js). DRAWING_RULES.md says how a drawing should look;
// this file can draw it: a break in a long part, a cutaway, a scale for each view, horizontal text,
// notes with the tap above and THRU below, the zero mark, the symmetry mark.
//
// The engine's own drawings keep renderView in engine.js. Nothing here writes a size: free.js
// measures, this only puts it on the paper. Paper mm, y up.
import { Svg, textW, V } from './engine.js';

export const DEPTH = '↧';
const DEPTH_W = 0.75;
const T = 3.5; // dimension text
const N = 3.5; // note text
const FIRST = 7, LVL = 6.5, GAP = 6;
const CHAIN = 'stroke-dasharray="4,1,0.6,1"';

/** Text width, with the depth symbol, which no PDF font has, so it's drawn. */
export function tw(s, size) {
  return String(s).split(DEPTH).reduce((w, part, i) => w + textW(part, size) + (i ? DEPTH_W * size : 0), 0);
}

/** Drawing ops plus what's needed to see overlaps: every text's box and every line, with an owner. */
export class Sheet extends Svg {
  constructor() { super(); this.texts = []; this.lines = []; this.own = 0; this.view = ''; this.n = 0; }
  next(view) { if (view != null) this.view = view; this.own = ++this.n; return this.own; }
  seg(x1, y1, x2, y2, w = 0.18, kind = 'dim', extra = '') { this.line(x1, y1, x2, y2, w, extra); this.lines.push({ a: [x1, y1], b: [x2, y2], own: this.own, view: this.view, kind }); }
  run(pts, w, kind, extra = '') { if (pts.length < 2) return; this.poly(pts, w, extra); for (let i = 1; i < pts.length; i++) this.lines.push({ a: pts[i - 1], b: pts[i], own: this.own, view: this.view, kind }); }
  put(x, y, s, size = T, anchor = 'start', rot = 0) {
    const w = tw(s, size), off = anchor === 'middle' ? -w / 2 : anchor === 'end' ? -w : 0;
    const box = rot ? [x - size * 0.72, y + off, x, y + off + w] : [x + off, y, x + off + w, y + size * 0.72];
    this.texts.push({ b: box, s: String(s), own: this.own, view: this.view });
    const parts = String(s).split(DEPTH);
    if (rot || parts.length === 1) { this.text(x, y, s, size, anchor, rot); return; }
    let cx = x + off;
    parts.forEach((p, i) => {
      if (i) {
        const h = size * 0.72, c = cx + size * 0.32;
        this.line(c - size * 0.24, y + h, c + size * 0.24, y + h, 0.25); this.line(c, y + h, c, y, 0.25);
        this.ops.push({ k: 'fill', pts: [[c, y], [c - size * 0.17, y + size * 0.3], [c + size * 0.17, y + size * 0.3]] });
        cx += DEPTH_W * size;
      }
      if (p) this.text(cx, y, p, size);
      cx += textW(p, size);
    });
  }
  /** The box around everything drawn since op `from`. */
  box(from = 0) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    const add = (x, y) => { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); };
    for (const o of this.ops.slice(from)) {
      if (o.pts) for (const p of o.pts) add(p[0], p[1]);
      else if (o.k === 'tx') { const w = textW(o.s, o.size), off = o.anchor === 'middle' ? -w / 2 : o.anchor === 'end' ? -w : 0; if (o.rot) { add(o.x - o.size * 0.72, o.y + off); add(o.x, o.y + off + w); } else { add(o.x + off, o.y); add(o.x + off + w, o.y + o.size * 0.72); } }
    }
    return b;
  }
}

// ---------- a cut along the axis ----------

/**
 * What a cut along the view's horizontal axis shows: the outer profile and the bores on the axis.
 * `top(x)` and `bottom(x)` are the outline, `bores` the open space. Turned steps and cones come from
 * the geometry; a hex or square keeps the view's own height.
 */
export function cutProfile(G, vw, bb) {
  const mid = V.dot(G.size.map((v) => v / 2), vw.d);
  const outer = [], bores = [];
  let across = 0;
  for (const f of G.faces) {
    if (f.kind !== 'cyl' && f.kind !== 'cone') continue;
    const along = V.dot(f.axis, vw.u);
    if (Math.abs(along) < 0.9999) { if (f.kind === 'cyl' && !f.outward && f.span > 3) across++; continue; }
    if (Math.abs(V.dot(f.o, vw.d) - mid) > 0.05 || !f.full) continue;
    const half = Math.abs(f.half || 0) > 6.3 ? f.half * Math.PI / 180 : f.half || 0;
    const r = (h) => Math.abs(f.r + (f.kind === 'cone' ? h * Math.tan(half) : 0));
    const a = V.dot(f.o, vw.u) + along * f.hmin, b = V.dot(f.o, vw.u) + along * f.hmax;
    if (Math.abs(b - a) < 1e-4) continue;
    const p = a < b ? { x0: a, x1: b, r0: r(f.hmin), r1: r(f.hmax) } : { x0: b, x1: a, r0: r(f.hmax), r1: r(f.hmin) };
    (f.outward ? outer : bores).push({ ...p, yc: V.dot(f.o, vw.v) });
  }
  const [x0, y0, x1, y1] = bb;
  const at = (p, x) => p.r0 + (p.r1 - p.r0) * (x - p.x0) / (p.x1 - p.x0);
  // the outline just left (-1) or right (+1) of x
  const edge = (x, dir) => {
    const q = Math.min(x1 - 1e-4, Math.max(x0 + 1e-4, x + dir * 1e-4));
    const t = outer.filter((p) => p.x0 <= q && p.x1 >= q).sort((a, b) => at(b, q) - at(a, q))[0];
    return t ? [Math.max(y0, t.yc - at(t, q)), Math.min(y1, t.yc + at(t, q))] : [y0, y1];
  };
  const xs = [...new Set([x0, x1, ...outer.flatMap((p) => [p.x0, p.x1])].map((v) => Math.round(v * 1e4) / 1e4))].filter((v) => v > x0 - 1e-3 && v < x1 + 1e-3).sort((a, b) => a - b);
  const solid = (x, y) => { const [b, t] = edge(x, 0); if (y < b || y > t) return false; return !bores.some((p) => x >= p.x0 && x <= p.x1 && Math.abs(y - p.yc) < at(p, x)); };
  return { outer, bores, xs, edge, at, solid, across };
}

/** The cut's lines, in the view's own mm, as polylines. `sp` is the hatch spacing on the part. */
function cutLines(P, bb, sp) {
  const [x0, y0, x1, y1] = bb; const part = [], hatch = [];
  for (let i = 0; i < P.xs.length - 1; i++) {
    const a = P.xs[i], b = P.xs[i + 1], A = P.edge(a, 1), B = P.edge(b, -1);
    part.push([[a, A[0]], [b, B[0]]], [[a, A[1]], [b, B[1]]]);
    if (i) { const L = P.edge(a, -1); for (const k of [0, 1]) if (Math.abs(L[k] - A[k]) > 0.01) part.push([[a, L[k]], [a, A[k]]]); }
  }
  const S = P.edge(x0, 1), E = P.edge(x1, -1);
  part.push([[x0, S[0]], [x0, S[1]]], [[x1, E[0]], [x1, E[1]]]);
  for (const p of P.bores) {
    part.push([[p.x0, p.yc - p.r0], [p.x1, p.yc - p.r1]], [[p.x0, p.yc + p.r0], [p.x1, p.yc + p.r1]]);
    for (const [x, r] of [[p.x0, p.r0], [p.x1, p.r1]]) if (x > x0 + 0.02 && x < x1 - 0.02) part.push([[x, p.yc - r], [x, p.yc + r]]);
  }
  const H = y1 - y0, st = sp / 16;
  for (let c = x0 - H + sp / 2; c < x1; c += sp) {
    let from = null, last = 0;
    for (let t = 0; t <= H + st; t += st) {
      const on = t <= H && c + t >= x0 && c + t <= x1 && P.solid(c + t, y0 + t);
      if (on && from == null) from = t;
      if (!on && from != null) { if (last - from > st) hatch.push([[c + from, y0 + from], [c + last, y0 + last]]); from = null; }
      if (on) last = t;
    }
  }
  return { part, hatch };
}

/** The pieces of a polyline between x = a and x = b. */
function clipX(L, a, b) {
  const out = []; let cur = null; const e = 1e-6;
  const push = (p, q) => { if (cur && Math.hypot(cur[cur.length - 1][0] - p[0], cur[cur.length - 1][1] - p[1]) < 1e-9) cur.push(q); else { cur = [p, q]; out.push(cur); } };
  for (let i = 1; i < L.length; i++) {
    let p = L[i - 1], q = L[i];
    if (Math.max(p[0], q[0]) < a - e || Math.min(p[0], q[0]) > b + e) { cur = null; continue; }
    const cutAt = (x) => { const t = (x - p[0]) / (q[0] - p[0]); return [x, p[1] + t * (q[1] - p[1])]; };
    let u = p, v = q;
    if (Math.abs(q[0] - p[0]) > e) {
      if (u[0] < a) u = cutAt(a); else if (u[0] > b) u = cutAt(b);
      if (v[0] < a) v = cutAt(a); else if (v[0] > b) v = cutAt(b);
      if (Math.hypot(u[0] - v[0], u[1] - v[1]) < 1e-9) { cur = null; continue; }
    }
    push(u, v);
  }
  return out;
}

// ---------- one view ----------

/** Where a place on the part lands on the paper, with the view's scale and break. */
export function mapper(it, s, ox, oy) {
  const { x0, y0 } = it.v, br = it.brk;
  const X = (x) => {
    if (!br || x <= br[0]) return ox + (x - x0) * s;
    if (x >= br[1]) return ox + (br[0] - x0) * s + GAP + (x - br[1]) * s;
    return ox + (br[0] - x0) * s + GAP * (x - br[0]) / (br[1] - br[0]);
  };
  return { X, Y: (y) => oy + (y - y0) * s, s };
}

/** Draws a view with its dimensions. The bottom-left corner of its outline goes at ox, oy. */
export function drawView(sh, it, s, ox, oy) {
  const { v, D } = it; const { X, Y } = mapper(it, s, ox, oy);
  const X0 = X(v.x0), X1 = X(v.x1), Y0 = Y(v.y0), Y1 = Y(v.y1);
  const name = it.sv.view; const bb = [v.x0, v.y0, v.x1, v.y1];
  const put = (L, w, kind, extra) => sh.run(L.map((p) => [X(p[0]), Y(p[1])]), w, kind, extra);
  const kept = it.brk ? [[v.x0, it.brk[0]], [it.brk[1], v.x1]] : [[v.x0, v.x1]];
  const cuts = it.cuts || [];
  // the ranges drawn from outside: what's kept, without the cutaways
  let plain = kept;
  for (const c of cuts) plain = plain.flatMap(([a, b]) => { const o = []; if (c[0] > a + 1e-6) o.push([a, Math.min(b, c[0])]); if (c[1] < b - 1e-6) o.push([Math.max(a, c[1]), b]); return o.filter((q) => q[1] - q[0] > 1e-6); });
  sh.next(name);
  for (const [a, b] of plain) {
    if (it.hidden) for (const L of v.pv.hid) for (const q of clipX(L, a, b)) put(q, 0.18, 'part', 'stroke-dasharray="1.6,0.9"');
    for (const L of v.pv.vis) for (const q of clipX(L, a, b)) put(q, 0.35, 'part');
  }
  if (cuts.length) {
    const P = it.profile, L = cutLines(P, bb, 2.5 / s);
    for (const c of cuts) for (const k of kept) {
      const a = Math.max(c[0], k[0]), b = Math.min(c[1], k[1]); if (b - a < 1e-6) continue;
      for (const h of L.hatch) for (const q of clipX(h, a, b)) put(q, 0.13, 'hatch');
      for (const h of L.part) for (const q of clipX(h, a, b)) put(q, 0.35, 'part');
    }
    // a cutaway ends in a wavy line, except at the end of the part
    for (const c of cuts) for (const x of c) {
      if (x < v.x0 + 0.02 || x > v.x1 - 0.02) continue;
      const [lo, hi] = P.edge(x, x === c[0] ? -1 : 1), w = [];
      for (let i = 0; i <= 24; i++) w.push([X(x) + 0.8 * Math.sin(i / 24 * Math.PI * 3), Y(lo) + (Y(hi) - Y(lo)) * i / 24]);
      sh.run(w, 0.18, 'part');
    }
  }
  if (it.axis != null && Y1 - Y0 > 4) sh.seg(X0 - 2, Y(it.axis), X1 + 2, Y(it.axis), 0.13, 'center', CHAIN);
  if (it.brk) for (const x of [X(it.brk[0]), X(it.brk[1])]) {
    const h = Y1 - Y0, m = (Y0 + Y1) / 2, z = Math.min(1.6, h * 0.12);
    sh.run([[x, Y0 - 2], [x, m - z], [x - 1.2, m - z / 3], [x + 1.2, m + z / 3], [x, m + z], [x, Y1 + 2]], 0.25, 'part');
  }
  for (const h of v.holes) {
    const cx = X(h.c[0]), cy = Y(h.c[1]), r = h.dia / 2 * s; if (r < 0.8 || (it.brk && h.c[0] > it.brk[0] && h.c[0] < it.brk[1])) continue;
    sh.seg(cx - r - 1, cy, cx + r + 1, cy, 0.12, 'center', 'stroke-dasharray="2,0.8,0.4,0.8"'); sh.seg(cx, cy - r - 1, cx, cy + r + 1, 0.12, 'center', 'stroke-dasharray="2,0.8,0.4,0.8"');
  }

  // horizontal lengths: short ones nearest the part, and side by side on one level when they fit
  const reach = { left: 0, right: 0, top: 0, bottom: 0 };
  for (const side of ['bottom', 'top']) {
    const levels = []; const up = side === 'top' ? 1 : -1;
    const list = D.dims.filter((d) => d.t === 'h' && d.side === side).map((d) => {
      const a = Math.min(X(d.a), X(d.b)), b = Math.max(X(d.a), X(d.b)); const w = Math.max(...d.lines.map((l) => tw(l, T)));
      const inside = b - a > w + 4, small = b - a <= 7, left = d.text_side === 'left';
      const span = inside ? (small ? [a - 4, b + 4] : [a, b]) : left ? [a - 3 - w - (small ? 4 : 0), b + (small ? 4 : 0)] : [a - (small ? 4 : 0), b + 3 + w + (small ? 4 : 0)];
      return { d, a, b, w, inside, small, left, span };
    }).sort((p, q) => (p.b - p.a) - (q.b - q.a));
    for (const q of list) {
      // outside every shorter dimension it passes over
      let k = 0; levels.forEach((L, i) => { if (L.some((o) => o[0] < q.span[1] + 1 && o[1] > q.span[0] - 1)) k = i + 1; });
      (levels[k] ||= []).push(q.span);
      const off = q.d.off ?? FIRST + k * (LVL + (list.some((o) => o.d.lines.length > 1) ? 2.5 : 0));
      const y = (up > 0 ? Y1 : Y0) + up * off;
      reach[side] = Math.max(reach[side], off + 4);
      sh.next();
      [q.d.a, q.d.b].forEach((x, i) => { const r = q.d.refs?.[i] ?? { at: q.d.ref, gap: 1 }; sh.seg(X(x), Y(r.at) + up * r.gap, X(x), y + up * 1.5, 0.18, 'ext'); });
      if (q.small) { sh.seg(q.a - 4, y, q.b + 4, y); sh.arrow(q.a, y, 1, 0); sh.arrow(q.b, y, -1, 0); } else { sh.seg(q.a, y, q.b, y); sh.arrow(q.a, y, -1, 0); sh.arrow(q.b, y, 1, 0); }
      const pad = q.small ? 5 : 2, tx = q.inside ? (q.a + q.b) / 2 : q.left ? q.a - pad - q.w / 2 : q.b + pad + q.w / 2;
      q.d.lines.forEach((l, i) => sh.put(tx, i ? y - T * 0.72 - 1.2 - (i - 1) * T * 1.2 : y + 1.2, l, T, 'middle'));
    }
  }
  // vertical lengths: the text stays horizontal, in a gap in the line or beside it
  for (const side of ['left', 'right']) {
    const out = side === 'right' ? 1 : -1; let used = 4;
    const list = D.dims.filter((d) => d.t === 'v' && d.side === side).sort((p, q) => Math.abs(p.b - p.a) - Math.abs(q.b - q.a));
    for (const d of list) {
      const a = Math.min(Y(d.a), Y(d.b)), b = Math.max(Y(d.a), Y(d.b)); const w = Math.max(...d.lines.map((l) => tw(l, T))), th = d.lines.length * T * 1.15;
      const inside = b - a > th + 7, small = b - a <= 7;
      const off = d.off ?? Math.max(FIRST, used + (inside ? w / 2 + 1 : 1.5));
      used = off + (inside ? w / 2 : w + 2) + 1; reach[side] = Math.max(reach[side], used);
      const x = (out > 0 ? X1 : X0) + out * off;
      sh.next();
      [d.a, d.b].forEach((y, i) => { const r = d.refs?.[i] ?? { at: d.ref, gap: 1 }; sh.seg(X(r.at) + out * r.gap, Y(y), x + out * 1.5, Y(y), 0.18, 'ext'); });
      const m = (a + b) / 2;
      if (inside) { sh.seg(x, a, x, m - th / 2 - 0.5); sh.seg(x, m + th / 2 + 0.5, x, b); } else sh.seg(x, a - (small ? 4 : 0), x, b + (small ? 4 : 0));
      if (small) { sh.arrow(x, a, 0, 1); sh.arrow(x, b, 0, -1); } else { sh.arrow(x, a, 0, -1); sh.arrow(x, b, 0, 1); }
      d.lines.forEach((l, i) => { const y = m + th / 2 - T * 1.15 * (i + 1) + T * 0.2; if (inside) sh.put(x, y, l, T, 'middle'); else sh.put(x + out * 1.5, y, l, T, out > 0 ? 'start' : 'end'); });
    }
  }
  // positions from one edge, for many holes
  for (const o of D.ords) {
    sh.next(); const horiz = o.axis === 'x', far = o.side === 'top' || o.side === 'right', q = far ? 1 : -1;
    const P = horiz ? X : Y, pts = o.pts.map((p) => ({ ...p, at: P(p.v) })).concat({ v: o.zero, at: P(o.zero), text: '0', ref: o.zref ?? null }).sort((a, b) => a.at - b.at);
    const base = horiz ? (far ? Y1 : Y0) : (far ? X1 : X0), clear = base + q * Math.max(5, reach[o.side] ? reach[o.side] + 2 : 0);
    const flat = horiz && pts.every((p, i) => !i || p.at - pts[i - 1].at > (tw(p.text, 2.8) + tw(pts[i - 1].text, 2.8)) / 2 + 1.5);
    let last = -Infinity; const step = horiz && !flat ? 3.2 : flat ? 0 : 3.4;
    for (const p of pts) {
      const t = Math.max(p.at, last + step); last = t;
      const from = p.ref == null ? base : horiz ? Y(p.ref) : X(p.ref);
      if (horiz) {
        sh.seg(p.at, from + q, p.at, clear, 0.15, 'ext'); sh.seg(p.at, clear, t, clear + q * 1.5, 0.15, 'ext');
        if (flat) sh.put(t, clear + (far ? 2 : -4.4), p.text, 2.8, 'middle'); else sh.put(t + 1, clear + q * 2, p.text, 2.8, far ? 'start' : 'end', 90);
      } else {
        sh.seg(from + q, p.at, clear, p.at, 0.15, 'ext'); sh.seg(clear, p.at, clear + q * 1.5, t, 0.15, 'ext');
        sh.put(clear + q * 2, t - 1, p.text, 2.8, far ? 'start' : 'end');
      }
    }
    reach[o.side] = Math.max(reach[o.side], Math.abs(clear - base) + (horiz && flat ? 5 : 3 + Math.max(...pts.map((p) => tw(p.text, 2.8)))));
  }

  // notes on an arrow: what's above the line, what's below it
  const small = X1 - X0 < 60, NL = N * 1.3; let row = Y1;
  const auto = D.notes.filter((n) => !n.at).sort((a, b) => (small ? Y(b.c[1]) + b.r * s - Y(a.c[1]) - a.r * s : a.c[0] - b.c[0]));
  let lastX = -Infinity, lift = 0;
  for (const n of D.notes.filter((q) => q.at).concat(auto)) {
    const cx = X(n.c[0]), cy = Y(n.c[1]), r = n.r * s; const w = Math.max(...n.above.concat(n.below).map((l) => tw(l, N))) + 1;
    let at = n.at;
    if (!at) {
      const hi = n.above.length * NL, lo = n.below.length * NL;
      if (small) { const y = Math.min(row - hi + 1, Y1); at = [X1 + Math.max(8, reach.right + 3), y]; row = y - lo - 3; } else {
        const x = cx + 6; lift = x < lastX + 2 ? lift + hi + lo + 1 : 0; at = [x, Y1 + Math.max(6, reach.top + 3) + lo + lift]; lastX = x + w;
      }
    }
    sh.next();
    const right = at[0] >= cx, ang = Math.atan2(at[1] - cy, at[0] - cx);
    const px = n.tip ? X(n.tip[0]) : cx + Math.cos(ang) * r, py = n.tip ? Y(n.tip[1]) : cy + Math.sin(ang) * r;
    const ex = at[0] + (right ? w : -w), left = Math.min(at[0], ex) + 0.5;
    sh.seg(px, py, at[0], at[1], 0.18, 'leader'); sh.seg(at[0], at[1], ex, at[1], 0.18, 'leader');
    sh.arrow(px, py, px - at[0], py - at[1]);
    n.above.forEach((l, i) => sh.put(left, at[1] + 0.9 + NL * (n.above.length - 1 - i), l, N));
    n.below.forEach((l, i) => sh.put(left, at[1] - N * 0.72 - 0.9 - NL * i, l, N));
  }

  // STOCK stands alone at a corner, clear of the dimensions (inside one it made the number hard to read)
  for (const c of D.stock) {
    sh.next(); const top = c.startsWith('top'), right = c.endsWith('right');
    sh.put(right ? X1 + 2.5 : X0 - 2.5, top ? Y1 + 2.5 : Y0 - 2.5 - T * 0.72, 'STOCK', T, right ? 'start' : 'end');
  }
  if (D.sym) {
    sh.next();
    const ends = D.sym === 'x' ? [Y0 - 3, Y1 + 3] : [X0 - 3, X1 + 3], m = D.sym === 'x' ? X((v.x0 + v.x1) / 2) : Y((v.y0 + v.y1) / 2);
    const L = (a, b, c, d, w, e) => (D.sym === 'x' ? sh.seg(a, b, c, d, w, 'center', e) : sh.seg(b, a, d, c, w, 'center', e));
    L(m, ends[0], m, ends[1], 0.18, CHAIN);
    for (const [e, k] of [[ends[0], 1], [ends[1], -1]]) for (const g of [0.4, 1.4]) L(m - 1.8, e + k * g, m + 1.8, e + k * g, 0.3);
    if (D.sym === 'x') sh.put(m + (it.brk ? GAP / 2 + 2.5 : 3), Y1 + 2, 'SYMMETRIC', N); else sh.put(X1 + 5, m - 1, 'SYMMETRIC', N);
  }
  for (const z of D.zeros) {
    sh.next(); const x = X(z[0]), y = Y(z[1]), r = 1.5;
    const pie = (a) => { const p = [[x, y]]; for (let i = 0; i <= 8; i++) p.push([x + r * Math.cos(a + i / 8 * Math.PI / 2), y + r * Math.sin(a + i / 8 * Math.PI / 2)]); return p; };
    const ring = []; for (let i = 0; i <= 24; i++) ring.push([x + r * Math.cos(i / 12 * Math.PI), y + r * Math.sin(i / 12 * Math.PI)]);
    sh.ops.push({ k: 'path', loops: [ring], fill: '#ffffff', stroke: '#000000', w: 0.25 });
    for (const a of [0, Math.PI]) sh.ops.push({ k: 'fill', pts: pie(a) });
    const left = x < (X0 + X1) / 2, low = y < Y0 + 0.5, high = y > Y1 - 0.5;
    sh.put(x + (left ? -2.4 : 2.4), low ? y - 4 : high ? y + 2 : y + 2.2, 'ZERO', 2.8, left ? 'end' : 'start');
  }
  return { reach };
}

// ---------- what's wrong with the picture ----------

const cross = (b, l) => {
  // does the line pass through the box? (Liang-Barsky)
  let t0 = 0, t1 = 1; const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1];
  for (const [p, q] of [[-dx, l.a[0] - b[0]], [dx, b[2] - l.a[0]], [-dy, l.a[1] - b[1]], [dy, b[3] - l.a[1]]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return false; } else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); if (t0 > t1) return false; }
  }
  return true;
};
const KIND = { part: 'the outline', hatch: 'the hatching', dim: 'a dimension line', ext: 'an extension line', leader: "another note's arrow", center: 'a centre line' };

/** Text on text and text on lines, in words Claude can act on. */
export function clashes(sh) {
  const out = [];
  const small = (b) => [b[0] + 0.15, b[1] + 0.15, b[2] - 0.15, b[3] - 0.15];
  sh.texts.forEach((t, i) => {
    const b = small(t.b);
    for (const u of sh.texts.slice(i + 1)) if (u.own !== t.own && b[0] < u.b[2] && b[2] > u.b[0] && b[1] < u.b[3] && b[3] > u.b[1]) out.push(`Text "${t.s}" (${t.view}) is on top of text "${u.s}" (${u.view}).`);
    const kinds = new Set(sh.lines.filter((l) => l.own !== t.own && cross(b, l)).map((l) => KIND[l.kind] || 'a line'));
    if (kinds.size) out.push(`Text "${t.s}" (${t.view}) is crossed by ${[...kinds].join(' and ')}.`);
  });
  // an arrow drawn through somebody else's dimension line is hard to follow
  return [...new Set(out)];
}
