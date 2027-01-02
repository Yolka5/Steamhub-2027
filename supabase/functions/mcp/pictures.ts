// What a picture is and how big, from its first bytes: a card needs its shape before anyone opens it, and a
// site's word for what it sends can't be trusted. No packages in here, so the tests can run it.

export interface Shape { type: string; ext: string; w: number; h: number }

export function shapeOf(b: Uint8Array): Shape | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const word = (at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n))
  const ok = (type: string, ext: string, w: number, h: number) => (w > 0 && h > 0 ? { type, ext, w, h } : null)
  try {
    if (v.getUint32(0) === 0x89504e47) return ok('image/png', 'png', v.getUint32(16), v.getUint32(20))
    if (word(0, 4) === 'GIF8') return ok('image/gif', 'gif', v.getUint16(6, true), v.getUint16(8, true))
    if (word(0, 4) === 'RIFF' && word(8, 4) === 'WEBP') {
      const kind = word(12, 4)
      if (kind === 'VP8X') return ok('image/webp', 'webp', 1 + (v.getUint32(24, true) & 0xffffff), 1 + (v.getUint32(27, true) & 0xffffff))
      if (kind === 'VP8L') {
        const n = v.getUint32(21, true)
        return ok('image/webp', 'webp', 1 + (n & 0x3fff), 1 + ((n >>> 14) & 0x3fff))
      }
      return ok('image/webp', 'webp', v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff)
    }
    if (word(4, 4) === 'ftyp' && /avi[fs]/.test(word(8, 24))) {
      // The box that says how big: ispe, then a version, a width and a height
      for (let i = 12; i + 16 < Math.min(b.length, 4096); i++) if (word(i, 4) === 'ispe') return ok('image/avif', 'avif', v.getUint32(i + 8), v.getUint32(i + 12))
      return null
    }
    if (v.getUint16(0) === 0xffd8) {
      let turned = false
      for (let at = 2; at + 9 < b.length; ) {
        if (b[at] !== 0xff) return null
        const mark = b[at + 1]
        if (mark === 0xff) {
          at++
          continue
        }
        if (mark === 0xe1 && word(at + 4, 4) === 'Exif') turned = sideways(v, at + 10)
        // Start of frame, every kind of it
        if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) {
          const [h, w] = [v.getUint16(at + 5), v.getUint16(at + 7)]
          return turned ? ok('image/jpeg', 'jpg', h, w) : ok('image/jpeg', 'jpg', w, h)
        }
        at += 2 + v.getUint16(at + 2)
      }
    }
  } catch { /* cut short */ }
  return null
}
/** A phone photo taken upright is kept lying down, with a note to turn it. */
function sideways(v: DataView, at: number) {
  try {
    const little = v.getUint16(at) === 0x4949
    const first = at + v.getUint32(at + 4, little)
    for (let i = 0; i < v.getUint16(first, little); i++) if (v.getUint16(first + 2 + i * 12, little) === 0x0112) return v.getUint16(first + 10 + i * 12, little) >= 5
  } catch { /* no note */ }
  return false
}

/** A drawing Claude made, as a file. Says what's wrong with one that can't be used. */
export function drawingOf(svg: string): { bytes: Uint8Array; shape: Shape } | string {
  const s = svg.trim().replace(/^<\?xml[^>]*\?>\s*/, '').replace(/^<!DOCTYPE[^>[]*>\s*/i, '')
  const head = /^<svg\b[^>]*>/i.exec(s)?.[0]
  if (!head || !/<\/svg>\s*$/i.test(s)) return 'svg has to be one whole <svg>…</svg>.'
  if (s.length > 300_000) return 'That svg is over 300 KB. Make it simpler.'
  // It's only ever shown as a picture, where none of this works anyway
  if (/<(script|foreignObject|iframe|animate|set)\b|<!ENTITY|<\?|\son\w+\s*=|(?:href|src)\s*=\s*["']?\s*(?!["'#]|data:image\/)|url\(\s*["']?\s*(?!["'#])|@import/i.test(s)) return 'svg can only draw: no scripts, animation, page parts or anything loaded from outside.'
  const broken = badlyMade(s)
  if (broken) return broken
  const of = (n: string) => new RegExp(`\\s${n}\\s*=\\s*["']\\s*([^"']+)`, 'i').exec(head)?.[1]
  const box = of('viewBox')?.trim().split(/[\s,]+/).map(Number)
  const [w, h] = box?.length === 4 ? [box[2], box[3]] : [parseFloat(of('width') ?? ''), parseFloat(of('height') ?? '')]
  if (!(w > 0 && h > 0)) return 'svg needs a viewBox, like viewBox="0 0 800 500".'
  // Some browsers show one without a size as nothing
  let open = head.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/^<svg/i, `<svg width="${w}" height="${h}"`)
  if (!box) open = open.replace(/^<svg/, `<svg viewBox="0 0 ${w} ${h}"`)
  if (!/\sxmlns\s*=/.test(open)) open = open.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"')
  return { bytes: new TextEncoder().encode(open + s.slice(head.length)), shape: { type: 'image/svg+xml', ext: 'svg', w: Math.round(w), h: Math.round(h) } }
}

/** What would stop a browser from showing it at all. Null when it's fine. */
function badlyMade(s: string): string | null {
  const open: string[] = []
  const text = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
  if (/&(?!#\d+;|#x[\da-f]+;|(?:amp|lt|gt|quot|apos);)/i.test(text)) return 'svg: write & as &amp; in its text.'
  let end = 0
  for (const m of text.matchAll(/<(\/?)([\w:-]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/g)) {
    if (/[<]/.test(text.slice(end, m.index))) break
    end = m.index + m[0].length
    const names = [...m[3].matchAll(/([\w:-]+)\s*=\s*(?:"[^"]*"|'[^']*')/g)].map((x) => x[1])
    if (new Set(names).size < names.length) return `svg: <${m[2]}> has the same attribute twice.`
    if (names.some((n) => n.startsWith('xlink:')) && !/xmlns:xlink=/.test(text)) return 'svg: use href, not xlink:href.'
    if (!m[1] && !m[4]) open.push(m[2])
    else if (m[1] && open.pop() !== m[2]) return `svg: </${m[2]}> closes something that isn't open.`
  }
  if (text.slice(end).trim()) return `svg: this part can't be read: ${text.slice(end, end + 60)}`
  return open.length ? `svg: <${open.pop()}> is never closed.` : null
}
