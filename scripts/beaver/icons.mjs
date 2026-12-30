// Makes src/beaver/allIcons.json, every icon a board can have: Phosphor Icons' filled set (MIT).
//   npm pack @phosphor-icons/core, unpack it somewhere, then: node scripts/beaver/icons.mjs <that folder>/package
// Brand logos are left out. Shape: { name: [path, "words to find it by"] }
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const from = process.argv[2]
const { icons } = await import(pathToFileURL(`${process.argv[3] ?? from}/dist/index.mjs`).href)
const out = {}
for (const i of icons) {
  if (i.name.endsWith('-logo')) continue
  const svg = readFileSync(`${from}/assets/fill/${i.name}-fill.svg`, 'utf8')
  const d = [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]).join('')
  if (!d || /<(circle|rect|polygon|line)/.test(svg)) throw new Error(i.name)
  const words = new Set([...i.tags, ...i.categories].filter((t) => !t.startsWith('*')).map((t) => t.toLowerCase()))
  out[i.name] = [d, [...words].join(' ')]
}
writeFileSync(new URL('../../src/beaver/allIcons.json', import.meta.url), JSON.stringify(out) + '\n')
console.log(Object.keys(out).length, 'icons')
