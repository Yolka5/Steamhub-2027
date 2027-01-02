/* Two languages. The pages are written in English; in Hebrew every text that is put on the page is looked up in he.js (loaded only then) and replaced before it is drawn.
   Names of components stay in English, so a part is called the same here, in the shop and in the team. */
const I18 = (() => { 'use strict';
const root = document.documentElement; let lang = Host.lang;
const ATTR = ['placeholder', 'aria-label', 'title', 'data-about', 'alt'], SKIP = {SCRIPT: 1, STYLE: 1, TEXTAREA: 1, KBD: 1};
let dict = null, pats = null, cache = new Map(), miss = new Set(); const txt = new WeakMap(), att = new WeakMap(), he = /[\u0590-\u05ff]/, lat = /[A-Za-z]/;
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function ready() { dict = new Map(); pats = []; for (const k in HE) { if (!k.includes('⟦')) { dict.set(k, HE[k]); continue; }
  const ids = [], bits = k.split(/⟦(\d+)⟧/), lit = bits.filter((_, i) => i % 2 === 0), key = lit.reduce((a, b) => b.length > a.length ? b : a, ''); let re = '^'; bits.forEach((b, i) => { if (i % 2) { ids.push(b); re += i === bits.length - 2 && !bits[i + 1] || lit.join('').length > 12 ? '([\\s\\S]*?)' : '([\\s\\S]+?)'; } else re += esc(b); });
  pats.push({re: new RegExp(re + '$'), ids, key, n: lit.join('').length, out: HE[k]}); } pats.sort((a, b) => b.n - a.n); }
/* a name and a number that belong together keep their order inside Hebrew text */
const iso = s => { if (!lat.test(s) && !/^-\d/.test(s)) return s; if (!he.test(s)) { const m = /^([.,:; ]*)([\s\S]*?)([.,:; ]*)$/.exec(s); return m[1] + '\u2066' + m[2] + '\u2069' + m[3]; } s = s.replace(/(^|[^\d.])1 כבלים/g, '$1כבל אחד'); return s.replace(/\u200f|\u200e/g, '').replace(/(?:(?<![\u0590-\u05ff\d])-)?[A-Za-z0-9±][\w.,:/+°Ω%×&’']*(?:[- ]+(?:[A-Za-z0-9Ω+×&][\w.,:/+°Ω%×&’']*))*/g, m => { if (!/[A-Za-zΩ°×%]/.test(m) && !/^-|\d[-–]\d/.test(m)) return m; const e = /[.,:]+$/.exec(m), b = e ? m.slice(0, -e[0].length) : m; return '\u2066' + b + '\u2069' + (e ? e[0] : ''); }); };
function look(s, deep) { if (!s) return null; let v = dict.get(s) || (deep && dict.get(s[0].toLowerCase() + s.slice(1))); if (v != null && v !== 0) return v; v = cache.get(s); if (v !== undefined) return v; v = null;
  for (const p of pats) { if (p.key && !s.includes(p.key)) continue; const m = p.re.exec(s); if (!m) continue; v = p.out.replace(/⟦(\d+)⟧/g, (_, i) => { const x = m[p.ids.indexOf(i) + 1]; return x ? part(x, deep + 1) : ''; }); break; }
  if (v == null && deep < 6) { for (const cut of [/(?<=[.?!]) +/, /(?<=,) /, /(?<=:) /]) { const q = s.split(cut); if (q.length > 1) { const r = q.map(x => { const t = /^(.*?)([.,:])$/.exec(x); return look(x, deep + 1) || (t && look(t[1], deep + 1) ? look(t[1], deep + 1) + t[2] : null); }); if (r.some(x => x != null)) { v = r.map((x, i) => x == null ? q[i] : x).join(' '); break; } } } }
  if (cache.size > 6000) cache.clear(); cache.set(s, v); return v; }
function part(x, deep) { const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(x); if (!m[2] || !lat.test(m[2])) return x; const v = deep > 6 ? null : look(m[2].replace(/\s+/g, ' '), deep); return v == null ? x : m[1] + v + m[3]; }
function tr(s) { if (!dict || !s || he.test(s)) return s; const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s); if (!m[2] || !lat.test(m[2]) && !/^-\d/.test(m[2])) return s; const v = look(m[2].replace(/\s+/g, ' '), 0); if (v == null && lat.test(m[2])) miss.add(m[2]); return m[1] + iso(v == null ? m[2] : v) + m[3]; }
function node(n) { const r = txt.get(n); if (r && r.out === n.nodeValue) return; const p = n.parentNode; if (p && (SKIP[p.nodeName] || p.closest && p.closest('[data-raw],[contenteditable]'))) return; const s = n.nodeValue, o = tr(s); if (o !== s) { txt.set(n, {src: s, out: o}); n.nodeValue = o; } }
function attrs(e) { for (const a of ATTR) { const s = e.getAttribute(a); if (!s) continue; let r = att.get(e); if (r && r[a] && r[a].out === s) continue; const o = tr(s); if (o !== s) { if (!r) att.set(e, r = {}); r[a] = {src: s, out: o}; e.setAttribute(a, o); } } }
function walk(n) { if (n.nodeType === 3) return node(n); if (n.nodeType !== 1 || SKIP[n.nodeName] && n.nodeName !== 'TEXTAREA') return; attrs(n); if (n.nodeName === 'TEXTAREA') return; for (let c = n.firstChild; c; c = c.nextSibling) walk(c); }
function undo(n) { if (n.nodeType === 3) { const r = txt.get(n); if (r && r.out === n.nodeValue) n.nodeValue = r.src; return; } if (n.nodeType !== 1) return; const r = att.get(n); if (r) for (const a in r) if (n.getAttribute(a) === r[a].out) n.setAttribute(a, r[a].src); for (let c = n.firstChild; c; c = c.nextSibling) undo(c); }
const ob = new MutationObserver(l => { for (const m of l) { if (m.type === 'childList') m.addedNodes.forEach(walk); else if (m.type === 'characterData') node(m.target); else attrs(m.target); } });
function face() { root.lang = lang; root.dir = lang === 'he' ? 'rtl' : 'ltr'; const b = document.getElementById('lang'); if (b) { b.textContent = lang === 'he' ? 'English' : 'עברית'; b.dataset.s = lang === 'he' ? 'EN' : 'עב'; b.lang = lang === 'he' ? 'en' : 'he'; } dispatchEvent(new Event('resize')); }
function on() { if (!dict) ready(); txtAll(); ob.observe(document.body, {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR}); face(); }
const txtAll = () => walk(document.body);
function set(v) { if (v === lang) return; lang = v; if (v === 'en') { ob.disconnect(); undo(document.body); face(); } else if (typeof HE !== 'undefined') on(); else { const s = document.createElement('script'); s.src = 'he.js'; s.onload = () => lang === 'he' && on(); s.onerror = () => { lang = 'en'; }; document.head.append(s); } }
function init() { const b = document.getElementById('lang'); if (b) b.onclick = () => set(lang === 'he' ? 'en' : 'he'); if (lang === 'he' && typeof HE !== 'undefined') on(); else { lang = 'en'; face(); } }
return {init, set, tr, miss, get lang() { return lang; }};
})();
