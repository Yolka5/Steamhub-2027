/* What the site opens with: an empty board. Parts are dragged onto it from the tray. */
(function (root) {
'use strict';
const P = typeof require !== 'undefined' ? require('./parts.js') : root.Parts, {T} = P, W = 1600, L = 1200, H = 4;
function box(w, l, h) { const x = w / 2, y = l / 2, z = h / 2, F = [[[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], [[-x, y, -z], [x, y, -z], [x, -y, -z], [-x, -y, -z]], [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]], [[x, y, -z], [-x, y, -z], [-x, y, z], [x, y, z]], [[x, -y, -z], [x, y, -z], [x, y, z], [x, -y, z]], [[-x, y, -z], [-x, -y, -z], [-x, -y, z], [-x, y, z]]], pos = [], idx = []; F.forEach(f => { const b = pos.length / 3; f.forEach(p => pos.push(...p)); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }); return {pos: Float32Array.from(pos), idx: Uint32Array.from(idx)}; }
/* a good place for each part when it is tapped instead of dragged: type, x, y, turn in degrees */
const LAY = [['systemcore', 0, 60, 0], ['roborio', 0, 60, 180], ['battery', 355, 200, 0], ['sb50', 361, 5, -90], ['breaker', 255, -105, 180], ['pdh', 40, -110, 0], ['pdp2', 40, -110, 0], ['mpm', -150, -100, 0], ['radio', 98, 226, -90], ['rsl', 330, -200, 180], ['canhub', -190, 60, 0], ['pigeon', -150, -200, 0], ['rubikpi', -150, 200, 0], ['thriftiest', -330, 200, 0], ['lumaswitch', -330, 60, 0]];
/* a motor lying down: its shaft is level and points away from you at turn 0, and its bracket stands on the surface */
const flat = (t, x, y, a) => { const d = T[t], c = Math.round(Math.cos(a * Math.PI / 180)), s = Math.round(Math.sin(a * Math.PI / 180)), h = d.dims[0] / 2, ax = [s, -c]; return [c, 0, ax[0], x - ax[0] * h, s, 0, ax[1], y - ax[1] * h, 0, 1, 0, H + 36]; };
const pose = (t, x, y, a) => { const d = T[t], c = Math.round(Math.cos(a * Math.PI / 180)), s = Math.round(Math.sin(a * Math.PI / 180)), z = d.motor ? H + .5 : H + d.dims[2] / 2 + (d.sit || 0) + .5; return d.front === -1 ? [c, s, 0, x, s, -c, 0, y, 0, 0, -1, z] : [c, -s, 0, x, s, c, 0, y, 0, 0, 1, z]; };
const part = (t, x, y, a) => ({id: 'x' + t, t, name: T[t].name, src: 'site', mine: 1, side: 1, M: pose(t, x, y, a)});
const start = () => [];
const example = season => LAY.filter(q => !['pdp2', 'lumaswitch', season === 2026 ? 'systemcore' : 'roborio'].includes(q[0])).map(q => part(...q));
function make() { return {tree: [{uid: 0, name: 'Board', alts: [], M: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], geo: null, kids: [{uid: 1, name: 'Belly pan', alts: [], M: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, H / 2], geo: 1, kids: []}]}], geos: [Object.assign({id: 1}, box(W, L, H))], comps: []}; }
const API = {make, start, example, pose, flat, spot: t => LAY.find(q => q[0] === t), W, L, H}; if (typeof module !== 'undefined') module.exports = API; else root.Sample = API;
})(typeof self !== 'undefined' ? self : this);
