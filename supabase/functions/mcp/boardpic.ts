// A BeaverBoard board drawn as an SVG, close to how it looks on screen, so Claude can look at what it made.
// Sizes and line breaks come from layout.ts, colors from src/beaver/beaver.css. No packages in here.
import { bare, boxes, columnsOf, order, richOf, wideOf, wrap, type Box, type Face, type Fields, type Thing } from './layout.ts'

const TINT: Record<string, string> = { steel: '#b4c2d0', blue: '#8fc0ff', teal: '#7fd3d0', green: '#8bd694', lime: '#c6dc6b', yellow: '#ffce61', orange: '#ffa05c', red: '#ff9486', pink: '#ff9dc4', purple: '#bfa8ff' }
const LOOK = {
  light: { page: '#fbfbf9', card: '#ffffff', kid: '#ffffff', col: '#f3f3ef', soft: '#e9e9e4', ink: '#141413', dim: '#5f5f5a', line: '#e2e2df', wire: '#85857e', tint: 0.34 },
  dark: { page: '#0c0c0c', card: '#161616', kid: '#2c2c2c', col: '#1c1c1c', soft: '#262626', ink: '#efefef', dim: '#a3a3a3', line: '#333333', wire: '#7c7c7c', tint: 0.2 },
}
const mix = (a: string, b: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('')}`
// deno-lint-ignore no-control-regex
const esc = (t: string) => t.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const s = (v: unknown) => String(v ?? '')
const FONT: Record<Face, string> = { work: 'font-family="Instrument Sans, Heebo, DejaVu Sans"', bold: 'font-family="Instrument Sans, Heebo, DejaVu Sans" font-weight="600"', voice: 'font-family="Newsreader 16pt, Newsreader, Heebo, DejaVu Sans" font-weight="500"' }

export interface Drawn { svg: string; w: number; h: number; scale: number }
/**
 * `pictures` are data: addresses by storage path, or the whole <svg> of a drawing. `around` shows one part, as big as it can be read.
 * `names` are what boards inside and Steamhub cards are called.
 */
export function drawBoard(things: Thing[], o: { dark?: boolean; around?: Box; pictures?: Map<string, string>; names?: (t: Thing) => string; most?: number } = {}): Drawn {
  const c = LOOK[o.dark ? 'dark' : 'light']
  const at = boxes(things)
  const all = [...at.values()]
  const PAD = 40
  const view = o.around ?? (all.length ? { x: Math.min(...all.map((b) => b.x)), y: Math.min(...all.map((b) => b.y)), w: 0, h: 0 } : { x: 0, y: 0, w: 400, h: 200 })
  if (!o.around && all.length) {
    view.w = Math.max(...all.map((b) => b.x + b.w)) - view.x
    view.h = Math.max(...all.map((b) => b.y + b.h)) - view.y
  }
  const [vx, vy, vw, vh] = [view.x - PAD, view.y - PAD, view.w + 2 * PAD, view.h + 2 * PAD]
  const scale = Math.min(1.25, (o.most ?? 1500) / Math.max(vw, vh))
  const out: string[] = []
  const rect = (b: Box, fill: string, line = 'none', r = 14) => out.push(`<rect x="${b.x}" y="${b.y}" width="${Math.max(1, b.w)}" height="${Math.max(1, b.h)}" rx="${r}" fill="${fill}" stroke="${line}"/>`)
  /** Lines of text from the top of a box. Gives back where the next thing starts. */
  const words = (text: string, x: number, y: number, room: number, size: number, high: number, face: Face, fill: string, most = 400) => {
    const ls = wrap(text, room, size, face)
    ls.slice(0, most).forEach((l, i) => {
      if (!l) return
      const rtl = /^[^A-Za-z\u0590-\u06ff]*[\u0590-\u06ff]/.test(l)
      // Bold is left out of the letters, so a line with some in it is drawn whole
      out.push(`<text x="${rtl ? x + room : x}" y="${(y + i * high + high / 2 + size * 0.35).toFixed(1)}" font-size="${size}" ${FONT[face]} fill="${fill}"${rtl ? ' text-anchor="end"' : ''}>${esc(l)}</text>`)
    })
    return y + Math.min(most, ls.length) * high
  }
  const picture = (path: unknown, b: Box, what: string, clip: string) => {
    const src = typeof path === 'string' ? o.pictures?.get(path) : undefined
    rect(b, c.soft, 'none', 12)
    if (src?.startsWith('<svg')) {
      // As part of this drawing, or its words would be missing. Its ids are made its own.
      const own = src.replace(/\sid\s*=\s*(["'])([^"']+)\1/g, ` id="${clip}-$2"`).replace(/url\(\s*(["']?)#([^)"']+)\1\s*\)/g, `url(#${clip}-$2)`).replace(/href\s*=\s*(["'])#([^"']+)\1/g, `href="#${clip}-$2"`)
      // Its styles stay its own too
      const kept = own.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/g, (_, open, css, shut) => open + css.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/([^{}]+)\{/g, (_m: string, sel: string) => `${sel.split(',').map((x) => `.${clip} ${x.trim().replace(/#/g, `#${clip}-`)}`).join(', ')} {`) + shut)
      out.push(`<g class="${clip}">` + kept.replace(/^<svg([^>]*)>/, (_, a) => `<svg x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"${a.replace(/\s(x|y|width|height|preserveAspectRatio)\s*=\s*("[^"]*"|'[^']*')/g, '')} preserveAspectRatio="xMidYMid slice">`) + '</g>')
    } else if (src) out.push(`<clipPath id="${clip}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="12"/></clipPath><image x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})" href="${src}"/>`)
    else words(what, b.x + 12, b.y + b.h / 2 - 10, b.w - 24, 14, 20, 'work', c.dim, 2)
  }
  const caption = (x: unknown, b: Box, y: number) => x && words(s(x), b.x + 15, y + 10, b.w - 30, 14, 21, 'work', c.ink)
  const draw = (t: Thing) => {
    const b = at.get(t.id)
    if (!b || b.x > vx + vw || b.y > vy + vh || b.x + b.w < vx || b.y + b.h < vy) return
    const f: Fields = t.f
    const kid = !!f.in && at.has(s(f.in))
    const base = t.kind === 'column' ? c.col : kid ? c.kid : c.card
    const tint = TINT[s(f.color)]
    const [x, w] = [b.x + 19, b.w - 38]
    if (!['heading', 'board'].includes(t.kind)) rect(b, tint ? mix(tint, base, c.tint) : base, tint ? mix(tint, c.line, 0.45) : c.line)
    const high = (note: unknown) => b.h - 2 - (note ? 20 + wrap(s(note), b.w - 30, 14).length * 21 : 0)
    switch (t.kind) {
      case 'column': return void words(s(f.title) || 'New column', x, b.y + 16, w - 34, 18, 22.5, 'voice', c.ink, 1)
      case 'heading': return void words(s(f.text) || 'Heading', b.x + 9, b.y + 5, b.w - 18, 32, 36.8, 'voice', tint ? mix(tint, c.ink, 0.45) : c.ink)
      case 'todo': {
        let y = words(s(f.title) || 'To-do', x, b.y + 17, w, 20, 25, 'voice', c.ink) + 6
        for (const i of order(f, 't:', (k) => f[`o:${k}`])) {
          const done = f[`d:${i}`] === true
          out.push(`<rect x="${x}" y="${y + 7}" width="19" height="19" rx="6" fill="${done ? '#fe6a00' : 'none'}" stroke="${done ? '#fe6a00' : c.dim}" stroke-width="1.5"/>`)
          y = words(s(f[`t:${i}`]), x + 30, y + 5, w - 30, 15, 22.5, 'work', done ? c.dim : c.ink) + 5
        }
        return
      }
      case 'table': {
        const wide = columnsOf(t, Number(f.w) || undefined)
        const cols = order(f, 'k:')
        let y = b.y + 1
        if (f.title) y = words(s(f.title), b.x + 15, y + 14, b.w - 30, 20, 25, 'voice', c.ink) + 10
        for (const r of order(f, 'r:')) {
          const text = cols.map((k) => s(f[`c:${r}:${k}`]))
          const tall = Math.max(34, 13 + Math.max(1, ...text.map((v, i) => wrap(v, wide[i] - 21, 14).length)) * 21)
          if (y > b.y + 2) out.push(`<path d="M${b.x} ${y}h${b.w}" stroke="${c.line}"/>`)
          let cx = b.x
          text.forEach((v, i) => {
            words(v, cx + 11, y + (tall - wrap(v, wide[i] - 21, 14).length * 21) / 2, wide[i] - 21, 14, 21, 'work', c.ink)
            cx += wide[i]
            if (i < text.length - 1) out.push(`<path d="M${cx} ${y}v${tall}" stroke="${c.line}"/>`)
          })
          y += tall
        }
        return
      }
      case 'doc': {
        let y = words(s(f.title) || 'Untitled', x, b.y + 17, w, 20, 25, 'voice', c.ink) + 6
        for (const i of order(f, 'bk:', (k) => f[`bo:${k}`]).slice(0, 7)) {
          if (y > b.y + b.h - 36) break
          y = words(s(f[`b:${i}`]).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'), x, y, w, 14, 21, /^h/.test(s(f[`bk:${i}`])) ? 'bold' : 'work', c.dim, Math.max(1, Math.floor((b.y + b.h - 17 - y) / 21))) + 4
        }
        return
      }
      case 'image': case 'video': case 'map': case 'sketch': {
        const h = high(f.note)
        picture(t.kind === 'video' ? f.poster : f.path, { x: b.x + 1, y: b.y + 1, w: b.w - 2, h }, t.kind === 'image' ? (f.path ? 'A picture' : 'No picture yet') : `${t.kind}: ${s(f.q || f.url || f.name)}`, `k${t.id}`)
        return void caption(f.note, b, b.y + 1 + h)
      }
      case 'color': {
        rect({ ...b, h: 117 }, /^#[\da-f]{6}$/i.test(s(f.hex)) ? s(f.hex) : '#b4c2d0')
        words(s(f.hex), b.x + 15, words(s(f.title) || 'Color', b.x + 15, b.y + 127, b.w - 30, 15, 20.25, 'bold', c.ink) + 2, b.w - 30, 13, 24, 'work', c.dim)
        return
      }
      case 'board': {
        const m = b.x + b.w / 2
        out.push(`<rect x="${m - 32}" y="${b.y + 15}" width="64" height="64" rx="18" fill="${TINT.steel}"/>`)
        const name = o.names?.(t) ?? 'A board'
        return void wrap(name, b.w - 22, 15, 'bold').slice(0, 3).forEach((l, i) => words(l, m - wideOf(l, 15, 'bold') / 2, b.y + 89 + i * 19.5, b.w, 15, 19.5, 'bold', c.ink, 1))
      }
      case 'link': case 'file': case 'hub': {
        let y = b.y + 13
        if (f.pic) {
          const h = Math.min(220, (b.w - 2) / (Number(f.rw) > 0 ? Number(f.rw) / Number(f.rh) : 1.9))
          picture(f.pic, { x: b.x + 1, y: b.y + 1, w: b.w - 2, h }, 'Its picture', `k${t.id}`)
          y += h
        }
        rect({ x: b.x + 13, y, w: 44, h: 44 }, c.soft, 'none', 12)
        let site = ''
        try { site = new URL(s(f.url)).hostname.replace(/^www\./, '') } catch { /* no address */ }
        const name = t.kind === 'hub' ? (o.names?.(t) ?? s(f.title)) : s(t.kind === 'file' ? f.name : f.title) || site
        y = Math.max(y + 44, words(t.kind === 'hub' ? `Live in Steamhub, ${s(f.what)}` : site, b.x + 69, words(name, b.x + 69, y, b.w - 82, 15, 20.25, 'bold', c.ink) + 2, b.w - 82, 13, 24, 'work', c.dim, 1))
        if (f.note || f.about) words(s(f.note || f.about), b.x + 15, y + 10, b.w - 30, 14, 21, 'work', f.note ? c.ink : c.dim, f.note ? 99 : 3)
        return
      }
      default: {
        const text = s(f.text)
        const rich = t.kind === 'note' ? richOf(text) : null
        if (!rich) return void words(text || `A ${t.kind} card`, x, b.y + 17, w, 15, 22.5, 'work', c.ink)
        let y = b.y + 17
        rich.forEach((l, i) => {
          if (l.kind === 'gap') y += 10
          else if (l.kind === 'head') y = words(bare(l.text), x, y + (i ? 8 : 0), w, 20, 25, 'voice', c.ink) + 6
          else if (l.kind === 'item') {
            words(l.mark!, x, y, 20, 15, 22.5, 'work', c.dim)
            y = words(bare(l.text), x + 20, y, w - 20, 15, 22.5, 'work', c.ink) + 3
          } else y = words(bare(l.text), x, y, w, 15, 22.5, /^\*\*[^*]+\*\*$/.test(l.text.trim()) ? 'bold' : 'work', c.ink)
        })
      }
    }
  }
  const cards = things.filter((t) => !['arrow', 'ink', 'comment'].includes(t.kind))
  cards.filter((t) => !t.f.in).forEach(draw)
  cards.filter((t) => t.f.in).forEach(draw)
  for (const t of things) {
    if (t.kind === 'ink' && /^[\d\s.,MLQCTSHVZ-]+$/i.test(s(t.f.d))) out.push(`<path d="${s(t.f.d)}" fill="none" stroke="${c.ink}" stroke-width="2.5"/>`)
    if (t.kind !== 'arrow') continue
    const end = (k: 'a' | 'b'): Box => at.get(s(t.f[k])) ?? { x: Number(t.f[`${k}x`] ?? 0), y: Number(t.f[`${k}y`] ?? 0), w: 0, h: 0 }
    const [a, b] = [end('a'), end('b')]
    const mid = (q: Box): [number, number] => [q.x + q.w / 2, q.y + q.h / 2]
    const edge = (q: Box, to: [number, number]): [number, number] => {
      const [mx, my] = mid(q)
      const [dx, dy] = [to[0] - mx, to[1] - my]
      const k = Math.min(1, dx ? (q.w / 2 + 6) / Math.abs(dx) : 9, dy ? (q.h / 2 + 6) / Math.abs(dy) : 9)
      return [mx + dx * k, my + dy * k]
    }
    const [p, q] = [edge(a, mid(b)), edge(b, mid(a))]
    const turn = Math.atan2(q[1] - p[1], q[0] - p[0])
    const wing = (d: number) => `${(q[0] - 11 * Math.cos(turn + d)).toFixed(1)} ${(q[1] - 11 * Math.sin(turn + d)).toFixed(1)}`
    out.push(`<path d="M${p.map((n) => n.toFixed(1)).join(' ')}L${q.map((n) => n.toFixed(1)).join(' ')}M${wing(0.5)}L${q.map((n) => n.toFixed(1)).join(' ')}L${wing(-0.5)}" fill="none" stroke="${c.wire}" stroke-width="1.8"/>`)
    if (t.f.label) {
      const wide = Math.min(220, wideOf(s(t.f.label), 14))
      const [lx, ly] = [(p[0] + q[0]) / 2 - wide / 2, (p[1] + q[1]) / 2]
      rect({ x: lx - 10, y: ly - 13, w: wide + 20, h: 26 }, c.page, 'none', 9)
      words(s(t.f.label), lx, ly - 10, 220, 14, 20, 'work', c.ink, 1)
    }
  }
  const [W, H] = [Math.max(1, Math.round(vw * scale)), Math.max(1, Math.round(vh * scale))]
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${vx} ${vy} ${vw} ${vh}"><rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${c.page}"/>${out.join('')}</svg>`, w: W, h: H, scale }
}
