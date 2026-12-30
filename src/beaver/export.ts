// The board as a picture, or as a page to print or keep as a PDF. Made here, from what's on screen.
import type { Box } from './view'

const PAD = 40
/** A copy of the board with nothing chosen and none of the handles, its top left corner at 0. */
function copyOf(world: HTMLElement, boxes: Box[]) {
  const [x0, y0] = [Math.min(...boxes.map((b) => b.x)) - PAD, Math.min(...boxes.map((b) => b.y)) - PAD]
  const [w, h] = [Math.max(...boxes.map((b) => b.x + b.w)) + PAD - x0, Math.max(...boxes.map((b) => b.y + b.h)) + PAD - y0]
  const c = world.cloneNode(true) as HTMLElement
  const from = [...world.querySelectorAll<HTMLCanvasElement>('canvas')]
  c.querySelectorAll('canvas').forEach((e, i) => {
    const img = new Image()
    try {
      img.src = from[i].toDataURL()
    } catch {
      return
    }
    img.style.cssText = from[i].style.cssText
    e.replaceWith(img)
  })
  c.querySelectorAll('video').forEach((v) => {
    const img = new Image()
    if (v.poster) img.src = v.poster
    v.replaceWith(img)
  })
  c.querySelectorAll('.bb-size, .bb-locked, .bb-fold, .bb-openhub, .bb-grip, .bb-pin, .bb-guide, .bb-band, .bb-slot, .hit, iframe, audio, script').forEach((e) => e.remove())
  c.querySelectorAll('.chosen, .editing, .taken').forEach((e) => e.classList.remove('chosen', 'editing', 'taken'))
  c.style.transform = `translate(${-x0}px, ${-y0}px)`
  c.style.setProperty('--iz', '1')
  return { c, w: Math.ceil(w), h: Math.ceil(h) }
}
const asData = async (url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(String(r.status))
  const b = await r.blob()
  return new Promise<string>((yes, no) => {
    const f = new FileReader()
    f.onload = () => yes(String(f.result))
    f.onerror = no
    f.readAsDataURL(b)
  })
}
/** The page's styles as one text, with the letters that are really used inside it. */
async function styles() {
  const used = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family.replace(/["']/g, '')}|${f.unicodeRange}`))
  let out = ''
  const fonts: Promise<string>[] = []
  for (const s of document.styleSheets) {
    let rules: CSSRuleList
    try {
      rules = s.cssRules
    } catch {
      continue
    }
    for (const r of rules) {
      if (r instanceof CSSFontFaceRule) {
        if (![...used].some((u) => u.split('|')[0] === r.style.getPropertyValue('font-family').replace(/["']/g, ''))) continue
        const url = /url\("?([^")]+)"?\)/.exec(r.cssText)?.[1]
        if (url) fonts.push(asData(new URL(url, s.href ?? location.href).href).then((d) => r.cssText.replace(/url\("?[^")]+"?\)/, `url("${d}")`), () => ''))
      } else out += `${r.cssText}\n`
    }
  }
  return (await Promise.all(fonts)).join('\n') + out
}
function save(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000)
}
const fileName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Board'

export async function savePicture(world: HTMLElement, boxes: Box[], title: string) {
  const { c, w, h } = copyOf(world, boxes)
  // Pictures have to be inside the file. One that can't be read leaves its place empty
  await Promise.all([...c.querySelectorAll('img')].map(async (i) => {
    if (i.src.startsWith('data:')) return
    try {
      i.src = await asData(i.src)
    } catch {
      i.removeAttribute('src')
    }
  }))
  const css = await styles()
  const root = document.documentElement
  const color = getComputedStyle(document.querySelector('.bb')!).backgroundColor
  // As sharp as a good screen, and never bigger than a browser can draw
  const k = Math.min(2, 12_000 / Math.max(w, h), Math.sqrt(80_000_000 / (w * h)))
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  for (const a of root.attributes) if (a.name !== 'style') svg.setAttribute(a.name, a.value)
  svg.setAttribute('width', String(w))
  svg.setAttribute('height', String(h))
  const f = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject')
  f.setAttribute('width', '100%')
  f.setAttribute('height', '100%')
  const st = document.createElement('style')
  st.textContent = css
  const box = document.createElement('div')
  box.className = 'bb bb-still'
  box.style.cssText = `width:${w}px;height:${h}px;position:relative;overflow:hidden;background:${color}`
  box.append(c)
  f.append(st, box)
  svg.append(f)
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
  await img.decode().catch(() => {
    throw new Error('This browser can’t make the picture. Save it as a PDF instead.')
  })
  // The letters inside it are only ready a moment after the picture itself is
  await new Promise((r) => setTimeout(r, 250))
  const warm = document.createElement('canvas').getContext('2d')!
  warm.drawImage(img, 0, 0)
  await new Promise((r) => setTimeout(r, 250))
  const cv = document.createElement('canvas')
  cv.width = Math.round(w * k)
  cv.height = Math.round(h * k)
  const g = cv.getContext('2d')!
  g.fillStyle = color
  g.fillRect(0, 0, cv.width, cv.height)
  g.drawImage(img, 0, 0, cv.width, cv.height)
  const blob = await new Promise<Blob | null>((r) => {
    try {
      cv.toBlob(r, 'image/png')
    } catch {
      r(null)
    }
  })
  if (!blob) throw new Error('This browser can’t make the picture. Save it as a PDF instead.')
  save(blob, `${fileName(title)}.png`)
}

/** Opens the print window with the board as one page. Its words stay words. */
export async function printBoard(world: HTMLElement, boxes: Box[], title: string) {
  const { c, w, h } = copyOf(world, boxes)
  // A page can't be endless
  const k = Math.min(1, 4800 / Math.max(w, h))
  const page = document.createElement('div')
  page.id = 'bb-print'
  page.className = 'bb bb-still'
  page.dir = 'ltr'
  page.style.cssText = `width:${w * k}px;height:${h * k}px`
  const inner = document.createElement('div')
  inner.style.cssText = `width:${w}px;height:${h}px;transform:scale(${k});transform-origin:0 0;position:relative`
  inner.append(c)
  page.append(inner)
  const st = document.createElement('style')
  st.textContent = `@page { size: ${Math.ceil(w * k)}px ${Math.ceil(h * k) + 1}px; margin: 0 } @media print { body > *:not(#bb-print) { display: none !important } #bb-print { display: block !important } html, body { height: auto !important; margin: 0 !important; overflow: visible !important; background: none !important } * { print-color-adjust: exact !important; -webkit-print-color-adjust: exact !important } }`
  document.body.append(page)
  document.head.append(st)
  const was = document.title
  document.title = fileName(title)
  await Promise.all([...page.querySelectorAll('img')].map((i) => i.decode().catch(() => {})))
  const end = () => {
    page.remove()
    st.remove()
    document.title = was
    window.removeEventListener('afterprint', end)
  }
  window.addEventListener('afterprint', end)
  window.print()
}
