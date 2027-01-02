/* The panel beside the 2D diagram of the open 3D robot: what is selected, its cables with their lengths, and the way back to 3D */
const Flat = (() => {
'use strict';
const T = Parts.T, esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
let sel = null; const S = () => window.__w && __w.S, by = id => S().comps.find(c => c.id === id), nm = c => Plan.name(c), ends = w => [w.a[0], w.b[0]];
const ORD = {main: 0, phase: 1, power: 2, can4: 3, can: 4, usb: 5, sig: 6, eth: 7};
/* the cables that belong to the selection, or null when nothing is selected */
const mine = () => !sel || !S() ? null : new Set(sel.k === 'w' ? [sel.id] : S().wires.filter(w => ends(w).includes(sel.id)).map(w => w.id));
const mm = n => n >= 1000 ? (n / 1000).toFixed(2) + ' m' : Math.round(n / 10) + ' cm';
function panel() { const s = S(); if (!s) return ''; const head = '<h3>Your own version</h3><p class="s">This page follows the robot you have open in 3D. To change it freely, make a copy.</p><button class="b wide" data-a="copy">Copy to my own diagram</button>';
  if (sel && sel.k === 'w') { const w = s.wires.find(w => w.id === sel.id); if (w) { const a = by(w.a[0]), b = by(w.b[0]); return `<h2>${esc(Plan.KIND[w.kind])}</h2><dl><dt>From</dt><dd>${esc(nm(a))}, ${esc(Parts.portName(a.t, Plan.port(a, w.a[1])))}</dd><dt>To</dt><dd>${esc(nm(b))}, ${esc(Parts.portName(b.t, Plan.port(b, w.b[1])))}</dd>${w.awg ? `<dt>Wire</dt><dd>${w.awg} AWG</dd>` : ''}${w.fuse ? `<dt>Fuse</dt><dd>${w.fuse} A</dd>` : ''}${w.len ? `<dt>Cut to</dt><dd>${mm(w.len)}</dd>` : ''}</dl><div class="row"><button class="b main" data-a="in3d">Show in 3D</button><button class="b" data-a="none">All cables</button></div>${head}`; } }
  if (sel && sel.k === 'c') { const c = by(sel.id); if (c) { const L = s.wires.filter(w => ends(w).includes(c.id)); return `<h2>${esc(nm(c))}</h2><p class="s">${esc(T[c.t].note || '')}</p><div class="row"><button class="b main" data-a="in3d">Show in 3D</button><button class="b" data-a="none">All cables</button></div><h3>Cables <em>${L.length}</em></h3>${L.map(w => { const o = by(w.a[0] === c.id ? w.b[0] : w.a[0]); return `<button class="li" data-fw2="${esc(w.id)}"><span>${esc(nm(o))}<small>${esc(Plan.KIND[w.kind])}${w.len ? ', ' + mm(w.len) : ''}</small></span></button>`; }).join('')}${head}`; } }
  sel = null; const K = {}; s.wires.forEach(w => { K[w.kind] = (K[w.kind] || 0) + 1; }); return `<h2>My robot</h2><p class="s">Every part and cable of the robot you have open in 3D. Press one to see only what belongs to it. Drag a part to move it here.</p><h3>Cables <em>${s.wires.length}</em></h3><dl>${Object.keys(K).sort((a, b) => ORD[a] - ORD[b]).map(k => `<dt><i class="fk fk-${k}"></i>${esc(Plan.KIND[k])}</dt><dd>${K[k]}</dd>`).join('')}</dl>${head}`; }
return {panel, mine, get sel() { return sel; }, set sel(v) { sel = v; }};
})();
