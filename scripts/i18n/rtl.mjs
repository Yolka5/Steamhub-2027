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
        const out = await postcss([rtlcss(), ...plugins]).process(readFileSync(f, 'utf8'), { from: f })
        css += `${out.css}\n`
      }
      if (build) css = (await transformWithEsbuild(css, 'rtl.css', { loader: 'css', minify: true })).code
      return `export default ${JSON.stringify(css)}`
    },
  }
}
