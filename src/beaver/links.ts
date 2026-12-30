// Addresses people paste.

/** Only a real web address: never javascript: or a file. */
export function webUrl(s: unknown): string | null {
  const t = String(s ?? '').trim()
  if (!t || /\s/.test(t)) return null
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`)
    return /^https?:$/.test(u.protocol) && /\./.test(u.hostname) ? u.href : null
  } catch {
    return null
  }
}
export const siteOf = (url: string) => new URL(url).hostname.replace(/^www\./, '')

/** A YouTube or Vimeo page as something that can play in a card. */
export function playerOf(url: string | null) {
  if (!url) return null
  const u = new URL(url)
  const site = siteOf(url)
  const yt = site === 'youtu.be' ? u.pathname.slice(1) : /(^|\.)youtube\.com$/.test(site) ? (u.searchParams.get('v') ?? /^\/(?:shorts|embed|live)\/([\w-]+)/.exec(u.pathname)?.[1]) : null
  if (yt && /^[\w-]{11}$/.test(yt)) {
    const t = parseInt(u.searchParams.get('t') ?? '', 10)
    return { src: `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0${t ? `&start=${t}` : ''}`, still: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` }
  }
  const vimeo = site === 'vimeo.com' ? /^\/(\d+)/.exec(u.pathname)?.[1] : null
  return vimeo ? { src: `https://player.vimeo.com/video/${vimeo}?autoplay=1`, still: null } : null
}
/** A Google Maps link's place, or the words as they are. */
export function placeOf(s: string) {
  const url = webUrl(s)
  if (!url || !/google\.|goo\.gl/.test(url)) return s.trim()
  const place = /\/place\/([^/@]+)/.exec(url)?.[1]
  const at = /@(-?[\d.]+),(-?[\d.]+)/.exec(url)
  return place ? decodeURIComponent(place.replace(/\+/g, ' ')) : at ? `${at[1]},${at[2]}` : s.trim()
}

export interface Google {
  type: 'doc' | 'sheet' | 'slides' | 'form' | 'folder' | 'file'
  id: string
  word: string
  icon: 'doc' | 'sheet' | 'slides' | 'form' | 'folder' | 'file'
  /** In Google itself, open for writing here, and only to look at. */
  url: string
  edit: string
  view: string
}
const GOOGLE: [RegExp, Google['type'], string][] = [
  [/^\/document\/(?:u\/\d+\/)?d\/([\w-]{20,90})/, 'doc', 'Google Doc'],
  [/^\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{20,90})/, 'sheet', 'Google Sheet'],
  [/^\/presentation\/(?:u\/\d+\/)?d\/([\w-]{20,90})/, 'slides', 'Google Slides'],
  [/^\/forms\/(?:u\/\d+\/)?d\/((?:e\/)?[\w-]{20,90})/, 'form', 'Google Form'],
]
/** A file or a folder of Google's, from its link. */
export function googleOf(address: unknown): Google | null {
  const url = webUrl(address)
  if (!url) return null
  const u = new URL(url)
  const key = u.searchParams.get('resourcekey')
  const more = key && /^[\w-]+$/.test(key) ? `resourcekey=${key}` : ''
  if (u.hostname === 'docs.google.com') {
    for (const [re, type, word] of GOOGLE) {
      const id = re.exec(u.pathname)?.[1]
      if (!id || id === 'e') continue
      const at = `https://docs.google.com${{ doc: '/document', sheet: '/spreadsheets', slides: '/presentation', form: '/forms' }[type as 'doc']}/d/${id}`
      if (type === 'form') return { type, id, word, icon: type, url, edit: `${at}/viewform?embedded=true`, view: `${at}/viewform?embedded=true` }
      const tab = /gid=(\d+)/.exec(u.hash + u.search)?.[1]
      const end = `${more && `&${more}`}${type === 'sheet' && tab ? `&gid=${tab}#gid=${tab}` : ''}`
      // Published pages have no other way to be shown
      if (id.length > 60 && /\/d\/e\//.test(u.pathname)) return null
      return { type, id, word, icon: type, url, edit: `${at}/edit?rm=minimal${end}`, view: `${at}/preview${more && `?${more}`}` }
    }
    return null
  }
  if (u.hostname !== 'drive.google.com') return null
  const folder = /^\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,90})/.exec(u.pathname)?.[1]
  if (folder) {
    const v = `https://drive.google.com/embeddedfolderview?id=${folder}${more && `&${more}`}#grid`
    return { type: 'folder', id: folder, word: 'Google Drive folder', icon: 'folder', url, edit: v, view: v }
  }
  const id = /^\/file\/(?:u\/\d+\/)?d\/([\w-]{20,90})/.exec(u.pathname)?.[1] ?? (/^\/(open|uc)$/.test(u.pathname) ? /^[\w-]{20,90}$/.exec(u.searchParams.get('id') ?? '')?.[0] : null)
  if (!id) return null
  const v = `https://drive.google.com/file/d/${id}/preview${more && `?${more}`}`
  return { type: 'file', id, word: 'File in Google Drive', icon: 'file', url, edit: v, view: v }
}
