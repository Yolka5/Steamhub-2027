// The parts of link previews that need no network, so scripts/beaver/link.test.mjs can check them.

export interface Preview {
  title: string
  about: string
  site: string
  image: string | null
}

/** Addresses inside a network, never on the internet. */
export function inside(ip: string): boolean {
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/i.exec(ip)
  if (v4) {
    const [a, b, c] = v4.slice(1).map(Number)
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113)
  }
  // Only real internet addresses (2000::/3), without the ones that carry an IPv4 address inside
  const s = ip.toLowerCase()
  return !/^[23][0-9a-f]{0,3}:/.test(s) || /^(2002|2001:0{0,4}):/.test(s) || /^2001::/.test(s)
}

/** An address that may be read: http or https, a real name, the usual port, no sign-in in it. */
export function allowed(address: string, base?: string): URL | null {
  try {
    const u = new URL(address, base)
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return null
    const host = u.hostname.toLowerCase().replace(/\.$/, '')
    if (!host.includes('.') || /^[\d.]+$/.test(host) || host.startsWith('[') || /\.(local|localhost|internal|intranet|lan|home|corp|arpa)$/.test(host)) return null
    return u
  } catch {
    return null
  }
}

const NAMES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', hellip: '...', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' }
const words = (s: string, most: number) =>
  s
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, d, x, n) => {
      const c = d ? Number(d) : x ? parseInt(x, 16) : 0
      return c ? (c <= 0x10ffff ? String.fromCodePoint(c) : '') : (NAMES[String(n).toLowerCase()] ?? all)
    })
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, most)

/** The page without its comments and scripts, in one pass: an unclosed one ends it. */
function without(html: string) {
  const low = html.toLowerCase()
  const next = /<!--|<(script|style|noscript)\b/g
  let out = ''
  let at = 0
  for (let m = next.exec(low); m; m = next.exec(low)) {
    out += html.slice(at, m.index)
    const end = m[1] ? `</${m[1]}>` : '-->'
    const to = low.indexOf(end, m.index)
    if (to < 0) return out
    at = next.lastIndex = to + end.length
  }
  return out + html.slice(at)
}

/** What a page says about itself. */
export function readPage(html: string, address: string): Preview {
  const head = without(html.slice(0, 600_000))
  const metas = new Map<string, string>()
  for (const [tag] of head.matchAll(/<meta\b[^>]{1,4000}>/gi)) {
    const of = (n: string) => new RegExp(`\\b${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(1).find((x) => x !== undefined)
    const name = (of('property') ?? of('name') ?? of('itemprop'))?.toLowerCase()
    const content = of('content')
    if (name && content && !metas.has(name)) metas.set(name, content)
  }
  const first = (...names: string[]) => names.map((n) => metas.get(n)).find((v) => v?.trim()) ?? ''
  const image = words(first('og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src', 'image'), 2000)
  return {
    title: words(first('og:title', 'twitter:title') || (/<title\b[^>]{0,300}>([^<]{0,2000})/i.exec(head)?.[1] ?? ''), 200),
    about: words(first('og:description', 'twitter:description', 'description'), 300),
    site: words(first('og:site_name'), 80),
    image: image ? (allowed(image, address)?.href ?? null) : null,
  }
}
export const charset = (type: string | null, start: string) => /charset=["']?([\w-]+)/i.exec(type ?? '')?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(start)?.[1] ?? 'utf-8'
