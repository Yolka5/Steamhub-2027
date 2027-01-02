// Claude's board tools on the throwaway database of cloud.mjs, so a browser shows what Claude makes.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { beaverTools, outside } from '../../supabase/functions/mcp/beaver.ts'

/** `web` answers addresses: { 'https://…': { type, bytes } }. Returns call(tool, args). */
export function claudeOn(c, uid, web = {}) {
  outside.read = async (url) => (web[url] ? { bytes: new Uint8Array(web[url].bytes), over: false, type: web[url].type, url } : null)
  const run = async (sql, args) => {
    const r = await c.as(uid, sql, args)
    return { data: r.rows ?? null, error: r.error ?? null }
  }
  const db = {
    rpc: (fn, a) => run(`select * from ${fn}(${Object.keys(a).map((k, i) => `${k} => $${i + 1}`)})`, Object.values(a).map((v) => (typeof v === 'object' ? JSON.stringify(v) : v))),
    from: (t) => ({ select: (f) => ({ order: () => ({ range: (x, y) => run(`select ${f} from ${t} order by id offset ${x} limit ${y - x + 1}`) }), in: (k, v) => run(`select ${f} from ${t} where ${k}::text = any($1)`, [v]) }) }),
    storage: { from: () => ({
      upload: async (path, bytes, o) => {
        const r = await run("insert into storage.objects values ('boards', $1)", [path])
        if (!r.error) c.files.set(path, { type: o.contentType, body: Buffer.from(bytes) })
        return r
      },
      download: async (path) => {
        const r = await run("select name from storage.objects where bucket_id = 'boards' and name = $1", [path])
        return r.data?.length && c.files.has(path) ? { data: new Blob([c.files.get(path).body], { type: c.files.get(path).type }), error: null } : { data: null, error: { message: 'Object not found' } }
      },
      createSignedUploadUrl: async (path) => ({ data: { path, token: 't', signedUrl: `https://files.example/${path}?token=t` }, error: null }),
    }) },
  }
  return (name, args) => beaverTools[name].run({ id: uid, name: 'x', db }, args)
}

/** The real picture maker, when @resvg/resvg-wasm is on NODE_PATH. */
export async function realPng() {
  const q = createRequire(import.meta.url)
  const { initWasm, Resvg } = q('@resvg/resvg-wasm')
  await initWasm(readFileSync(q.resolve('@resvg/resvg-wasm/index_bg.wasm')))
  const fontBuffers = ['instrument-sans-latin', 'newsreader-latin', 'heebo-hebrew'].map((f) => readFileSync(new URL(`../../public/fonts/${f}.woff2`, import.meta.url)))
  outside.png = async (svg) => Buffer.from(new Resvg(svg, { font: { fontBuffers, defaultFontFamily: 'Instrument Sans', sansSerifFamily: 'Instrument Sans', loadSystemFonts: false } }).render().asPng()).toString('base64')
}
