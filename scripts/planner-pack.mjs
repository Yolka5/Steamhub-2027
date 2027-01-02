// The planner's part shapes, pictures and photos (public/planner/parts.bin), locked because this repo is public. ELECTRONICS.md.
//   PLANNER_KEY=... node scripts/planner-pack.mjs open <empty folder>
//   PLANNER_KEY=... node scripts/planner-pack.mjs seal <that folder, changed>
// The key is the one row of wiring_pack in Supabase. Keep the opened folder out of git.
import { webcrypto as c } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const PACK = new URL('../public/planner/parts.bin', import.meta.url)
const [what, dir] = process.argv.slice(2)
if (!process.env.PLANNER_KEY || !['open', 'seal'].includes(what) || !dir) throw new Error('PLANNER_KEY=... node scripts/planner-pack.mjs open|seal <folder>')
const key = await c.subtle.importKey('raw', Buffer.from(process.env.PLANNER_KEY, 'base64'), 'AES-GCM', false, ['encrypt', 'decrypt'])

if (what === 'open') {
  const all = fs.readFileSync(PACK)
  const d = Buffer.from(await c.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, key, all.subarray(12)))
  let at = 4 + d.readUInt32LE(0)
  for (const [name, size] of JSON.parse(d.subarray(4, at).toString())) {
    const to = path.join(dir, name)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.writeFileSync(to, d.subarray(at, (at += size)))
  }
} else {
  const names = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/')).sort()
  const files = names.map((n) => fs.readFileSync(path.join(dir, n)))
  const head = Buffer.from(JSON.stringify(names.map((n, i) => [n, files[i].length])))
  const len = Buffer.alloc(4)
  len.writeUInt32LE(head.length)
  const iv = c.getRandomValues(new Uint8Array(12))
  fs.writeFileSync(PACK, Buffer.concat([iv, Buffer.from(await c.subtle.encrypt({ name: 'AES-GCM', iv }, key, Buffer.concat([len, head, ...files])))]))
  console.log(names.length, 'files')
}
