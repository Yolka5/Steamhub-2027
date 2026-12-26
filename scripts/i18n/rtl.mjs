// The right-to-left copy of the app's styles, for Hebrew: every file main.tsx imports, in its order,
// with left and right swapped by rtlcss. Served as the text of 'virtual:steamhub-rtl', so nobody
// downloads it unless they pick Hebrew. A rule that must stay as it is gets /*rtl:ignore*/ before it.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import postcss from 'postcss'
import rtlcss from 'rtlcss'
import { transformWithEsbuild } from 'vite'
import { ROOT } from './files.mjs'

const ID = 'virtual:steamhub-rtl'

/** rtlcss leaves `inset: top right bottom left` alone: swap its left and right. */
const insets = {
  postcssPlugin: 'rtl-insets',
  Declaration(d) {
    if (d.prop !== 'inset' || d[SWAPPED]) return
    const v = postcss.list.space(d.value)
    if (v.length !== 4) return
    d[SWAPPED] = true
    d.value = [v[0], v[3], v[2], v[1]].join(' ')
  },
}
const SWAPPED = Symbol('swapped')

/**
 * Drawings, charts and timelines run left to right in Hebrew too, so their styles aren't swapped.
 * lang.css sets their direction; keep the two lists the same.
 */
const ISLANDS = /\.(gantt|chart|spark|ex-chart|ex-tl|ex-meter|ex-tip|pt-chart|whist-tl|sl-tl|sl-track|sl-head|sl-map|sl-ava|wmap|mtag|dtrain__(sheet|box|pin|pop)|guide-marks|plate-shape|stock-render|left-pieces__plate|solid|katex)(?![a-z])/
const islands = {
  postcssPlugin: 'rtl-islands',
  Rule(r) {
    if (!r[KEPT] && r.selectors.every((s) => ISLANDS.test(s))) {
      r[KEPT] = true
      r.before(postcss.comment({ text: 'rtl:ignore' }))
    }
  },
}
const KEPT = Symbol('kept')

export function rtlStyles(plugins = []) {
  let build = false
  return {
    name: 'steamhub-rtl',
    configResolved(c) {
      build = c.command === 'build'
    },
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    async load(id) {
      if (id !== `\0${ID}`) return null
      const main = join(ROOT, 'src/main.tsx')
      const files = [...readFileSync(main, 'utf8').matchAll(/^import '(\.\/.+\.css)'/gm)].map((m) => join(dirname(main), m[1]))
      let css = ''
      for (const f of files) {
        this.addWatchFile(f)
        const kept = await postcss([islands]).process(readFileSync(f, 'utf8'), { from: f })
        const out = await postcss([rtlcss(), insets, ...plugins]).process(kept.css, { from: f })
        css += `${out.css}\n`
      }
      if (build) css = (await transformWithEsbuild(css, 'rtl.css', { loader: 'css', minify: true })).code
      return `export default ${JSON.stringify(css)}`
    },
  }
}
