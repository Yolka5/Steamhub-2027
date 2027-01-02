// SVG to PNG, so Claude sees what it made: a drawing's sheet (drawings.ts) or a board (boardpic.ts).
import { initWasm, Resvg } from 'npm:@resvg/resvg-wasm@2.6.2'

/** One file out of an npm package, read from the registry's tarball (a gzipped tar). */
async function fromNpm(pkg: string, version: string, file: string) {
  const name = pkg.split('/').pop()
  const r = await fetch(`https://registry.npmjs.org/${pkg}/-/${name}-${version}.tgz`)
  if (!r.ok || !r.body) throw new Error(`npm ${pkg}: ${r.status}`)
  const tar = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  const dec = new TextDecoder()
  for (let at = 0; at + 512 <= tar.length; ) {
    const path = dec.decode(tar.subarray(at, at + 100)).replace(/\0.*$/s, '')
    if (!path) break
    const size = parseInt(dec.decode(tar.subarray(at + 124, at + 136)).replace(/\0.*$/s, '').trim() || '0', 8)
    if (path === `package/${file}`) return tar.slice(at + 512, at + 512 + size)
    at += 512 + Math.ceil(size / 512) * 512
  }
  throw new Error(`npm ${pkg}: no ${file}`)
}
let ready: Promise<Uint8Array> | null = null
function renderer() {
  if (!ready) {
    ready = (async () => {
      const [wasm, font] = await Promise.all([fromNpm('@resvg/resvg-wasm', '2.6.2', 'index_bg.wasm'), fromNpm('dejavu-fonts-ttf', '2.37.3', 'ttf/DejaVuSans.ttf')])
      await initWasm(wasm)
      return font
    })()
    ready.catch(() => (ready = null))
  }
  return ready
}
function text(bytes: Uint8Array) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
export async function png(svg: string, width = 1600): Promise<string | null> {
  try {
    const font = await renderer()
    // The engine writes Helvetica; DejaVu has the same shapes for what matters here, and the Ø.
    const r = new Resvg(svg.replace(/font-family="[^"]*"/g, 'font-family="DejaVu Sans"'), {
      fitTo: { mode: 'width', value: width },
      background: 'white',
      font: { fontBuffers: [font], defaultFontFamily: 'DejaVu Sans', sansSerifFamily: 'DejaVu Sans', loadSystemFonts: false },
    })
    return text(r.render().asPng())
  } catch (e) {
    console.error('png', e)
    return null
  }
}

// The site's own letters, so a board breaks its lines here where it does on screen
let own: Promise<Uint8Array[]> | null = null
const letters = () =>
  (own ??= Promise.all(
    ['instrument-sans-latin', 'newsreader-latin', 'heebo-hebrew'].map(async (f) => {
      const r = await fetch(`https://steamhub1577.com/fonts/${f}.woff2`, { signal: AbortSignal.timeout(5000) })
      if (!r.ok) throw new Error(`${f}: ${r.status}`)
      return new Uint8Array(await r.arrayBuffer())
    }),
  ).catch(() => {
    own = null
    return []
  }))
/** A board as a picture (boardpic.ts). Without the site's letters it still works, in DejaVu. */
export async function boardPng(svg: string): Promise<string | null> {
  try {
    const [font, mine] = await Promise.all([renderer(), letters()])
    const sans = mine.length ? 'Instrument Sans' : 'DejaVu Sans'
    return text(new Resvg(svg, { font: { fontBuffers: [...mine, font], defaultFontFamily: sans, sansSerifFamily: sans, loadSystemFonts: false } }).render().asPng())
  } catch (e) {
    console.error('board png', e)
    return null
  }
}
