/* Paste a CAD: a copied file, or the text of a CAD file. A page here may not read the clipboard on its own, so everything goes through the
   browser's own paste: Ctrl+V anywhere on the planner, or a long press in the paste box on a phone. */
const Paste = (() => {
'use strict';
const CAD = /\.(step|stp|stpz|p21|gz|zip|glb|gltf|stl|obj|3mf|ply|igs|iges|brep|brp|json|sldasm|sldprt|f3d|f3z|iam|ipt|x_t|x_b|catproduct|fcstd|dae)$/i;
const no = (t, m) => ({say: [t, m]}), HOW = 'In Onshape, right-click the assembly tab, choose Export, then STEP.';
const named = (t, ext) => { const m = /FILE_NAME\s*\(\s*'([^']{1,200})'/.exec(t.slice(0, 4000)); let n = m ? m[1].split(/[\\/]/).pop().replace(/\.(step|stp|p21)$/i, '').replace(/[^\p{L}\p{N}._ -]/gu, '').trim().slice(0, 60) : ''; return (n || 'Pasted robot') + ext; };
/* the first bytes of a binary CAD, written as base64 */
const MAGIC = [[/^UEsD/, '.zip'], [/^H4sI/, '.stpz'], [/^Z2xURg/, '.glb'], [/^SVNPLTEwMzAz/, '.step']];
const bytes = b => { try { const s = atob(b.replace(/\s+/g, '')), o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; } catch (e) { return null; } };
/* text -> {file} to open, {say: [title, reason]}, or null when it has nothing to do with CAD */
function text(raw) {
  const t = String(raw || '').replace(/^\uFEFF/, ''), h = t.slice(0, 6000), s = t.trim(), F = (x, n) => ({file: new File([x], n)}); if (!s) return null;
  if (/ISO-10303-21/.test(h)) return /END-ISO-10303-21\s*;?\s*$/.test(t.slice(-400)) ? F(t, named(t, '.step')) : no('The pasted STEP is cut off.', 'Its last part is missing, because the clipboard could not hold all of it. Copy the file itself, or use Choose a file.');
  if (/^\s*solid\b/.test(h) && /facet\s+normal/.test(h)) return /endsolid[^\n]*\s*$/.test(t.slice(-300)) ? F(t, 'Pasted robot.stl') : no('The pasted STL is cut off.', 'The clipboard could not hold all of it. Copy the file itself, or use Choose a file.');
  if (/^\s*ply\s/.test(h) && /end_header/.test(h)) return F(t, 'Pasted robot.ply'); if (/^\s*DBRep_DrawableShape|CASCADE Topology/.test(h)) return F(t, 'Pasted robot.brep'); if (/^.{72}S\s{0,6}\d/m.test(h)) return F(t, 'Pasted robot.igs');
  if (/^\s*\{/.test(h)) { let j = null; try { j = JSON.parse(t); } catch (e) {} if (j && j.asset && j.nodes) return F(t, 'Pasted robot.gltf'); if (j && j.S && j.S.v) return F(t, 'Pasted project.json'); return null; }
  if (/^v\s+-?[\d.]/m.test(h) && /^f\s+\d/m.test(t)) return F(t, 'Pasted robot.obj');
  const d = /^data:[^,]{0,120};base64,/.exec(s), b = d ? s.slice(d[0].length) : s; if (b.length > 80 && /^[A-Za-z0-9+/\s]+=*$/.test(b.slice(0, 400).trim())) { const k = MAGIC.find(m => m[0].test(b)); if (k) { const x = bytes(b); return x ? F(x, 'Pasted robot' + k[1]) : no('The pasted data is damaged.', 'Copy the file itself, or use Choose a file.'); } }
  if (s.length < 3000 && !/\n.*\n/.test(s)) { const u = s.split('\n')[0].trim(); if (/^file:|^"?[a-z]:\\|^"?(\/|~\/|\\\\)\S/i.test(u) && CAD.test(u.replace(/"$/, ''))) return no('That is only the place of the file.', 'The browser may not open a path. Click the file in its folder, press Ctrl+C, and paste again.'); if (/^https?:\/\/\S+$/i.test(u)) return /onshape\.com/i.test(u) ? no('An Onshape link cannot be opened here.', HOW + ' Then paste or choose that file.') : no('A link cannot be opened here.', 'Download the CAD file first. Then paste or choose it.'); }
  return null; }
/* what a paste event holds */
function read(cd) { if (!cd) return null; let L = [...(cd.files || [])]; if (!L.length) L = [...(cd.items || [])].filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean);
  if (L.length) { const c = L.filter(f => CAD.test(f.name)).sort((a, b) => b.size - a.size); if (c.length) return {file: c[0]}; const o = L.filter(f => !/^(image|video|audio)\//.test(f.type)); if (o.length) return {file: o[0]}; const r = text(cd.getData('text/plain')); return r || no('The clipboard holds a picture, not a CAD.', 'Copy the CAD file itself. ' + HOW); }
  return text(cd.getData('text/plain') || cd.getData('text/uri-list')); }
return {read, text};
})();
if (typeof module !== 'undefined') module.exports = Paste;
