// Makes ../shapes.js from Onshape's public description of its API:
//   curl -o openapi.json https://cad.onshape.com/api/openapi && node extension/dock/check/shapes.mjs openapi.json
// It says which fields every feature type has, and the names of the values the page keeps as numbers.
import fs from 'node:fs'
import path from 'node:path'
const S = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).components.schemas
const ref = (r) => r.split('/').pop()
const fields = (n, seen = new Set()) => {
  if (seen.has(n) || !S[n]) return {}
  seen.add(n); const o = {}
  for (const p of [S[n], ...(S[n].allOf || [])]) { if (p.$ref) Object.assign(o, fields(ref(p.$ref), seen)); Object.assign(o, p.properties || {}) }
  return o
}
const lists = [], types = {}
for (const n of Object.keys(S).filter((k) => /^BT(M|Curve|NodeRef|\w*Filter)\w*-\d+$/.test(k)).sort()) types[n] = Object.entries(fields(n)).filter(([k]) => k !== 'btType').map(([k, d]) => {
  const e = d.enum || (d.$ref && S[ref(d.$ref)]?.enum) || d.items?.enum
  if (!e) return k
  const s = e.join(); let i = lists.indexOf(s); if (i < 0) i = lists.push(s) - 1
  return k + ':' + i
}).join(' ')
fs.writeFileSync(path.join(import.meta.dirname, '..', 'shapes.js'), `// Made by check/shapes.mjs from Onshape's public API description. Don't edit by hand.\nself.steamhubShapes=${JSON.stringify({ lists, types })}\n`)
console.log(Object.keys(types).length, 'types')
