/* The two big power parts of the 2D page, drawn plainly: the Anderson battery plug and the 120 A main breaker, seen from above. */
const Gear = (() => {
'use strict';
const PLUG = {w: 260, h: 150, a: 50, b: 100}, BRK = {w: 260, h: 170, y: 80};
/* an animation that keeps running when the drawing is made again: it starts "ago" milliseconds in the past */
const an = (name, len, ago) => ago == null || ago > len ? '' : ` style="animation:${name} ${len}ms ease-out ${-Math.round(ago)}ms both"`;
const DEFS = '', hexa = r => Array.from({length: 6}, (_, i) => `${(Math.cos(i * Math.PI / 3) * r).toFixed(1)},${(Math.sin(i * Math.PI / 3) * r).toFixed(1)}`).join(' ');
/* the two halves are the same part, turned around: a tongue on one side, a gap on the other */
const half = d => `<path d="M${-46 * d} -44H${16 * d}V-2H${34 * d}V44H${-46 * d}Z" style="fill:#c8321f" stroke="#7c1a0f" stroke-width="2" stroke-linejoin="round"/><path d="M${-46 * d} 0H${16 * d}" stroke="#8e2114" stroke-width="2"/>`;
const pin = d => `<rect x="${d > 0 ? 14 : -40}" y="-30" width="26" height="10" fill="#b9c0c6"/><rect x="${d > 0 ? 14 : -40}" y="18" width="26" height="10" fill="#b9c0c6"/>`;
function plug(apart, ago, used) { const g = apart ? 22 : 0, n = apart ? 'pgOut' : 'pgIn', tail = (x0, x1, y, c, u) => u ? `<path d="M${x0} ${y}H${x1}" stroke="#0a0b0c" stroke-width="13"/><path d="M${x0} ${y}H${x1}" stroke="${c}" stroke-width="10"/>` : '', side = (d, x) => `<g transform="translate(${x},75)"><g${an(n + (d > 0 ? 'L' : 'R'), 200, ago)}>${apart ? pin(d) : ''}${d > 0 ? half(1) : `<g transform="rotate(180)">${half(1)}</g>`}</g></g>`;
  return `<rect width="${PLUG.w}" height="${PLUG.h}" rx="12" class="hit"/>${tail(6, 60, 50, '#e5483b', used('b+'))}${tail(6, 60, 100, '#3b4147', used('b-'))}${tail(200, 254, 50, '#e5483b', used('r+'))}${tail(200, 254, 100, '#3b4147', used('r-'))}${side(1, 105 - g)}${side(-1, 155 + g)}<text class="nmx" x="130" y="19" text-anchor="middle">Anderson SB50</text><text class="sub" x="70" y="143" text-anchor="middle">battery side</text><text class="sub" x="190" y="143" text-anchor="middle">robot side</text>`; }
/* a stud with its nut, and the ring of the cable under it */
const stud = (x, side, used) => `<g transform="translate(${x},80)">${used ? `<path d="M0 -8H${side * 40}V8H0Z" style="fill:#c98a4c"/><circle r="15" style="fill:#c98a4c"/>` : ''}<polygon points="${hexa(11)}" style="fill:#b9c0c6" stroke="#6b737a" stroke-width="1.5"/><circle r="5" style="fill:#7f878e"/></g>`;
function breaker(on, ago, used) { return `<rect width="${BRK.w}" height="${BRK.h}" rx="12" class="hit"/><rect x="22" y="38" width="216" height="84" rx="8" style="fill:#26292d" stroke="#0b0c0d" stroke-width="2"/><rect x="72" y="32" width="116" height="96" rx="6" style="fill:#1a1c1f" stroke="#0b0c0d" stroke-width="2"/>${stud(46, -1, used('in'))}${stud(214, 1, used('out'))}
<circle cx="164" cy="56" r="11" style="fill:#c4242c" stroke="#5e0f14" stroke-width="2"/><g transform="translate(98,100)"><g transform="rotate(${on ? 0 : -42})"><g${an(on ? 'levShut' : 'levOpen', 180, ago)}><path d="M-9 0A9 9 0 0 1 0 -9L58 -11A5 5 0 0 1 63 -6V6A5 5 0 0 1 58 11L0 9A9 9 0 0 1 -9 0Z" style="fill:#e8c31b" stroke="#8a7208" stroke-width="2"/></g></g></g>
<text class="tn" x="46" y="114" text-anchor="middle">BATT</text><text class="tn" x="214" y="114" text-anchor="middle">AUX</text><text class="nmx" x="130" y="19" text-anchor="middle">Main breaker 120 A</text><text class="sub" x="130" y="150" text-anchor="middle" style="fill:${on ? '#6fcf97' : '#c3c9cf'};font-weight:600">${on ? 'ON' : 'OFF'}</text>`; }
return {PLUG, BRK, DEFS, plug, breaker};
})();
