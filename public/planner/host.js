/* The bridge between this frame and Steamhub. The page around it (src/pages/electronics/Frame.tsx) puts an object on the
   iframe element before it loads, and everything that is saved, loaded or translated goes through it. Nothing here talks to the network. */
const Host = (() => {
'use strict';
const box = window.frameElement, h = box && box.host;
if (!h) { location.replace('/electronics'); return {}; }
const root = document.documentElement, learn = h.mode === 'learn';
let json = null, at = 0, timer = 0, sent = null, up = false;
const calm = () => window.__w && window.__w.calm();
/* the plan goes out once things are quiet: the cables are planned in a worker, and half a plan helps nobody */
function send(now) {
  clearTimeout(timer); timer = 0; if (json == null || json === sent) return;
  if (!now && (!calm() || Date.now() - at < 900)) { timer = setTimeout(send, 350); return; }
  let facts = null; if (calm()) { try { facts = window.__w.facts(); } catch (e) { console.error(e); } }
  const S = JSON.parse(json); delete S.done; sent = json; h.save({S, teach: Host.teach}, facts);
}
function theme(dark) { Host.dark = dark; root.dataset.theme = dark ? 'dark' : 'light'; if (typeof View === 'undefined') return; View.theme(); if (Lab.V) Lab.V.theme(); }

/* ---------- the robot's shape, as small as it gets: places on a grid of 65,536 steps per part, then gzip ---------- */
const pipe = async (data, s) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(s)).arrayBuffer());
async function pack(cad) {
  const {geos, ...head} = cad, out = []; let size = 0; head.v = 1;
  const put = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), pad = (4 - u.length % 4) % 4; out.push(u); if (pad) out.push(new Uint8Array(pad)); size += u.length + pad; };
  head.geos = []; let t = performance.now();
  for (const g of geos) {
    const n = g.pos.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < g.pos.length; i++) { const k = i % 3; if (g.pos[i] < lo[k]) lo[k] = g.pos[i]; if (g.pos[i] > hi[k]) hi[k] = g.pos[i]; }
    const st = hi.map((v, k) => (v - lo[k]) / 65535 || 1e-9), P = new Uint16Array(n * 3); for (let i = 0; i < P.length; i++) P[i] = Math.round((g.pos[i] - lo[i % 3]) / st[i % 3]);
    const short = n < 65536; head.geos.push({id: g.id, m: g.m, n, i: g.idx.length, s: short ? 1 : 0, lo, st, c: g.vcol ? g.vcol.length : 0});
    put(P); put(short ? Uint16Array.from(g.idx) : Uint32Array.from(g.idx)); if (g.vcol) put(Uint8Array.from(g.vcol, v => Math.round(Math.max(0, Math.min(1, v)) * 255)));
    if (performance.now() - t > 30) { await new Promise(r => setTimeout(r)); t = performance.now(); }
  }
  const H = new TextEncoder().encode(JSON.stringify(head)), first = new Uint8Array(4 + H.length + (4 - H.length % 4) % 4).fill(32); new DataView(first.buffer).setUint32(0, first.length - 4, true); first.set(H, 4);
  const all = new Uint8Array(first.length + size); all.set(first); let o = first.length; out.forEach(u => { all.set(u, o); o += u.length; });
  return pipe(all, new CompressionStream('gzip'));
}
async function unpack(gz, say) {
  const b = (await pipe(gz, new DecompressionStream('gzip'))).buffer, n = new DataView(b).getUint32(0, true), cad = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))); let o = 4 + n, t = performance.now(); const L = cad.geos, geos = new Map();
  const take = (A, k) => { const a = new A(b, o, k); o += a.byteLength + (4 - a.byteLength % 4) % 4; return a; };
  for (let q = 0; q < L.length; q++) { const g = L[q], P = take(Uint16Array, g.n * 3), idx = Uint32Array.from(take(g.s ? Uint16Array : Uint32Array, g.i)), C = g.c ? take(Uint8Array, g.c) : null, pos = new Float32Array(g.n * 3); for (let i = 0; i < pos.length; i++) pos[i] = g.lo[i % 3] + P[i] * g.st[i % 3];
    const f = Mesh.finish(pos, idx); geos.set(g.id, {id: g.id, pos, idx, nrm: f.nrm, edges: f.edges, m: g.m, vcol: C ? Float32Array.from(C, v => v / 255) : undefined});
    if (performance.now() - t > 40) { say(.5 + .5 * q / L.length, `${q} of ${L.length} different parts`); await new Promise(r => setTimeout(r)); t = performance.now(); } }
  cad.geos = geos; return cad;
}
async function load() {
  const p = await h.pack(); self.PART_SHAPES = p.shapes; Host.pics = p.pics; Host.photo = k => p.photos[k] || null;
  const list = ['hud', 'three.min', 'step', 'shape', 'mesh', 'parts', 'recog', 'classify', 'plan', 'motion', 'joint', 'grom', 'sound', 'role', 'learn', 'logic', 'sample', 'view', 'tray', 'gear', 'flat', 'diag', 'lab', 'paste'].concat(Host.lang === 'he' ? ['he'] : [], ['i18n', 'app']);
  list.forEach(n => { const s = document.createElement('script'); s.src = n + '.js'; s.async = false; s.onerror = () => h.fail('load'); document.body.append(s); });
}
addEventListener('DOMContentLoaded', () => load().catch(e => { console.error(e); h.fail('load'); }));
addEventListener('pagehide', () => send(true));
window.__host = {theme, flush: () => send(true), show: v => Host.go(v), get dirty() { return json != null && json !== sent; }};
root.dataset.theme = h.dark ? 'dark' : 'light';
return {mode: learn ? 'learn' : 'robot', lesson: h.lesson || null, student: learn && !!h.student, lang: h.lang === 'he' ? 'he' : 'en', dark: !!h.dark, name: h.name || '',
  plan: h.plan ? h.plan.S : null, teach: h.plan && h.plan.teach || {}, hasCad: !!h.hasCad, done: Object.assign({'2d': {}, '3d': {}}, h.done), pics: {}, photo: () => null,
  async cad(say) { const gz = await h.cad(v => say(v * .5)); return gz ? unpack(gz, say) : null; },
  keepCad(cad) { h.keepCad(cad ? pack(cad) : null, cad && cad.name); },
  changed(s) { if (s === json) return; json = s; at = Date.now(); h.dirty && h.dirty(); if (!timer) timer = setTimeout(send, 350); },
  progress(k, d) { if (!learn) return; Host.done[k] = d; h.progress(k, Object.assign({}, d)); },
  go(hash) { if (hash === '#lessons') return h.exit(); location.replace(location.href.split('#')[0] + hash); /* whole: the parent calls this too, and its own address would be the base */ }, exit() { h.exit(); },
  page(v) { h.page && h.page(v); }, ready() { if (!up) { up = true; h.ready && h.ready(); } }, fail(k) { h.fail(k); }};
})();
