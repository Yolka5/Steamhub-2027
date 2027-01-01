// npm run i18n: what still needs a translation, and translations that no longer fit their text.
//   npm run i18n                 texts with no translation, texts nobody uses, broken placeholders
//   npm run i18n -- --strings    also plain strings in the code that aren't listed as wording
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isEnglish, readJson, ROOT, sources } from './files.mjs'
import plugin from './plugin.mjs'

const babel = createRequire(import.meta.url)('@babel/core')
const LANGS = { fr: 2, nb: 2, ru: 3, he: 2 }
const strings = readJson('src/i18n/strings.json', {})
const found = []
for (const file of sources()) {
  babel.transformSync(readFileSync(file, 'utf8'), {
    filename: file,
    babelrc: false,
    configFile: false,
    code: false,
    parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [[plugin, { found, strings, skip: isEnglish }]],
  })
}

const listed = (x) => strings[x.file]?.includes(x.key)
const ALWAYS = new Set(['text', 'attr', 'count'])
const used = new Map()
for (const x of found) if (ALWAYS.has(x.kind) || listed(x)) used.set(x.key, x)

let bad = 0
const say = (title, lines) => {
  if (!lines.length) return
  bad += lines.length
  console.log(`\n${title} (${lines.length})`)
  for (const l of lines) console.log(`  ${l}`)
}
const holes = (s) => [...new Set(s.match(/\{\d+\}/g) ?? [])].sort().join()

for (const [code, forms] of Object.entries(LANGS)) {
  const dict = readJson(`src/i18n/${code}.json`, {})
  const wrong = []
  for (const [key, text] of Object.entries(dict)) {
    const parts = text.split('^')
    if (parts.length !== 1 && parts.length !== forms) wrong.push(`${key}: ${parts.length} plural forms, needs ${forms}`)
    // One form may leave a number out ("one part"), never add one.
    else if (parts.length === 1 ? holes(text) !== holes(key) : parts.some((p) => (p.match(/\{\d+\}/g) ?? []).some((h) => !key.includes(h)))) wrong.push(`${key}: the {numbers} differ`)
    if (text.includes('\u2014')) wrong.push(`${key}: long dash`)
  }
  say(`${code}: doesn't fit its text`, wrong)
}

const dicts = Object.keys(LANGS).map((c) => readJson(`src/i18n/${c}.json`, {}))
say(
  'No translation',
  [...used.values()].filter((x) => !/[\u0590-\u05ff]/.test(x.key) && dicts.some((d) => d[x.key.trim()] === undefined)).map((x) => `${x.file}:${x.line}  ${x.key}`),
)
say(
  'At the top of a file, so it stays in the language the page opened with (put it in a function)',
  found.filter((x) => x.kind === 'FROZEN').map((x) => `${x.file}:${x.line}  ${x.key}`),
)
say(
  'Listed in strings.json but gone from the file',
  Object.entries(strings).flatMap(([file, keys]) => keys.filter((k) => !found.some((x) => x.file === file.replace(/^!/, '') && x.key === k)).map((k) => `${file}  ${k}`)),
)
if (process.argv.includes('--strings')) {
  const rest = found.filter((x) => !ALWAYS.has(x.kind) && !listed(x) && x.kind !== 'FROZEN')
  console.log(`\nPlain strings that aren't listed (${rest.length})`)
  for (const x of rest) console.log(`  ${x.file}:${x.line}  ${x.key}`)
}
console.log(bad ? `\n${bad} to look at` : `\nAll ${used.size} texts are there in ${Object.keys(LANGS).length} languages`)
process.exitCode = bad ? 1 : 0
