import { useEffect, useState } from 'react'
import { Sheet, useBusy, useToast } from '../components/ui'
import { driveReady, driveToken, hasToken, openPicker, type PickedDoc } from '../lib/meeting'
import { docFields, docHtml } from './doc'
import { putPic, useFile } from './files'
import { Ic } from './icons'
import type { Google } from './links'
import type { Fields } from './model'
import type { Point, Store } from './store'

// Google files on a board. Google decides who can open each one: Steamhub never changes that, and only
// reads a file someone chose in Google's own window. What's copied out of it onto the board (a range, a
// picture of its first page) is for everyone on the board, so both are off until someone turns them on.

const DOC = 'application/vnd.google-apps.document'
const API = 'https://www.googleapis.com/drive/v3/files'
const TYPES: Record<string, Google['type']> = { [DOC]: 'doc', 'application/vnd.google-apps.spreadsheet': 'sheet', 'application/vnd.google-apps.presentation': 'slides', 'application/vnd.google-apps.form': 'form', 'application/vnd.google-apps.folder': 'folder' }
const linkTo = (d: PickedDoc) =>
  ({ doc: `https://docs.google.com/document/d/${d.id}/edit`, sheet: `https://docs.google.com/spreadsheets/d/${d.id}/edit`, slides: `https://docs.google.com/presentation/d/${d.id}/edit`, form: `https://docs.google.com/forms/d/${d.id}/edit`, folder: `https://drive.google.com/drive/folders/${d.id}`, file: `https://drive.google.com/file/d/${d.id}/view` })[TYPES[d.mimeType] ?? 'file']

const ask = async (url: string, o: RequestInit = {}) => fetch(url, { ...o, headers: { ...o.headers, Authorization: `Bearer ${await driveToken()}` } })
/** Reads a file. When Steamhub wasn't let into it yet, Google's window opens on it first. */
async function reach(id: string, url: string) {
  const r = await ask(url)
  if (r.ok) return r
  const why = await r.text()
  if (/SERVICE_DISABLED|has not been used in project/.test(why)) throw new Error('The Google Sheets API isn’t turned on for Steamhub yet')
  if (r.status === 400) throw new Error('Google doesn’t know that range. Write it like Sheet1!A1:D12')
  if (r.status !== 403 && r.status !== 404) throw new Error('Google didn’t send it. Try again.')
  if (!(await openPicker({ title: 'Choose the file to let Steamhub read it', fileId: id })).length) return null
  const again = await ask(url)
  if (!again.ok) throw new Error('Google didn’t send it. Try again.')
  return again
}

/** Files chosen in Google's window, as cards next to each other. */
export async function addGoogle(store: Store, at: Point, say: (t: string) => void) {
  const all = await openPicker({ title: 'Choose files for the board', many: true, folders: true })
  if (!all.length) return
  store.select(store.addAll(all.slice(0, 30).map((d, i) => ({ kind: 'link', f: { note: '', url: linkTo(d), title: d.name, x: Math.round(at[0] - 130 + (i % 4) * 290), y: Math.round(at[1] - 26 + Math.floor(i / 4) * 110) } }))))
  say('Others see it only if it’s shared with them in Google')
}

const MOST = [60, 16]
async function readRange(store: Store, id: string, g: Google, range: string) {
  const r = await reach(g.id, `https://sheets.googleapis.com/v4/spreadsheets/${g.id}/values/${encodeURIComponent(range || `A1:P${MOST[0]}`)}`)
  if (!r) return false
  const { values = [] } = (await r.json()) as { values?: unknown[][] }
  const rows = values.slice(0, MOST[0]).map((x) => x.slice(0, MOST[1]).map((c) => String(c).slice(0, 200)))
  const cells = JSON.stringify(rows)
  const was = store.things.get(id)?.f
  if (was && (was.cells !== cells || was.range !== range)) store.change([{ id, kind: 'link', f: { range, cells, readAt: Date.now() } }], true)
  return true
}

export function GoogleFace({ store, id, f, g }: { store: Store; id: string; f: Fields; g: Google }) {
  const [open, setOpen] = useState(false)
  const pic = useFile(`${id}:pic`, f.pic)
  const cells = f.cells ? rowsOf(f.cells) : null
  // Whoever is let into the sheet keeps it current for everyone while the board is open
  useEffect(() => {
    if (!f.cells || !store.canEdit) return
    const again = () => !document.hidden && hasToken() && readRange(store, id, g, String(f.range ?? '')).catch(() => {})
    const t = setInterval(again, 60_000)
    return () => clearInterval(t)
  }, [store, id, g, f.cells, f.range])
  return (
    <>
      {pic.url && <img className="bb-linkpic" src={pic.url} alt="" draggable={false} />}
      <span className="bb-ficon bb-gicon" data-g={g.type}><Ic name={g.icon} /></span>
      <div className="bb-ftext">
        <b dir="auto">{String(f.title || g.word)}</b>
        <a href={g.url} target="_blank" rel="noopener noreferrer" title="Open in Google">{f.title ? g.word : 'Open in Google'}<Ic name="out" /></a>
      </div>
      <button type="button" className="bb-enlarge" aria-label={`Open ${f.title || g.word} here`} title="Open here" onClick={() => setOpen(true)}><Ic name="expand" /></button>
      {cells && (
        <div className="bb-cells" data-live>
          <table><tbody>{cells.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} dir="auto">{c}</td>)}</tr>)}</tbody></table>
          <small>{f.range ? `${f.range}, ` : ''}read {new Date(Number(f.readAt)).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
        </div>
      )}
      {f.note && <p className="bb-cap" dir="auto">{String(f.note)}</p>}
      {open && <GoogleWindow store={store} id={id} f={f} g={g} onClose={() => setOpen(false)} />}
    </>
  )
}
function rowsOf(v: unknown): string[][] {
  try {
    const r = JSON.parse(String(v))
    if (!Array.isArray(r)) return []
    const wide = Math.max(1, ...r.map((x) => (Array.isArray(x) ? x.length : 0)))
    return r.map((x) => Array.from({ length: wide }, (_, i) => String((Array.isArray(x) && x[i]) ?? '')))
  } catch {
    return []
  }
}

function GoogleWindow({ store, id, f, g, onClose }: { store: Store; id: string; f: Fields; g: Google; onClose: () => void }) {
  const toast = useToast()
  const [busy, run] = useBusy()
  const [range, setRange] = useState(String(f.range ?? ''))
  const small = matchMedia('(max-width: 700px)').matches
  const go = (fn: () => Promise<void>) => run(async () => {
    try {
      await fn()
    } catch (e) {
      toast((e as Error).message)
    }
  })
  const can = store.canEdit && driveReady()
  return (
    <Sheet open onClose={onClose} title={String(f.title || g.word)} wide>
      <div className="bb-gwindow" aria-busy={busy}>
        <iframe className="bb-gframe" src={small ? g.view : g.edit} title={String(f.title || g.word)} allow="clipboard-read; clipboard-write; fullscreen" />
        <div className="bb-gbar">
          <a className="q-btn q-btn--main" href={g.url} target="_blank" rel="noopener noreferrer">Open in Google</a>
          {can && g.type === 'doc' && <button type="button" className="q-btn" onClick={() => go(async () => {
            const r = await reach(g.id, `${API}/${g.id}/export?mimeType=text/html`)
            if (!r) return
            const [x, y] = store.pos(id)
            const made = store.add('doc', { title: String(f.title || 'From Google'), ...docFields(await r.text(), String(f.title ?? '')), x: Math.round(x + store.size(id)[0] + 30), y: Math.round(y) })
            onClose()
            store.select([made])
            toast('Copied into a document here. Pictures and later changes in Google aren’t included.')
          })}>Copy into a document here</button>}
          {can && g.type !== 'folder' && <button type="button" className="q-btn" onClick={() => go(async () => {
            if (f.pic) return store.change([{ id, kind: 'link', f: { pic: null } }])
            const r = await reach(g.id, `${API}/${g.id}?fields=thumbnailLink`)
            if (!r) return
            const { thumbnailLink } = (await r.json()) as { thumbnailLink?: string }
            const image = thumbnailLink && (await fetch(thumbnailLink.replace(/=s\d+$/, '=s900')).catch(() => null))
            if (!image || !image.ok) return toast('Google has no picture of this file to give')
            await putPic(store, id, await image.blob())
            toast('Everyone on this board can see that picture')
          })}>{f.pic ? 'Hide its picture on the board' : 'Show its picture on the board'}</button>}
        </div>
        {can && g.type === 'sheet' && (
          <form className="bb-gbar" onSubmit={(e) => {
            e.preventDefault()
            go(async () => {
              if (await readRange(store, id, g, range.trim())) toast('On the board. Everyone on it can see these cells.')
            })
          }}>
            <input className="field" data-saves aria-label="Cells to show on the board" value={range} placeholder="Sheet1!A1:D12" autoComplete="off" onChange={(e) => setRange(e.target.value)} />
            <button type="submit" className="q-btn">{f.cells ? 'Read again' : 'Show these cells on the board'}</button>
            {!!f.cells && <button type="button" className="q-btn" onClick={() => store.change([{ id, kind: 'link', f: { cells: null, range: null, readAt: null } }])}>Take them off</button>}
          </form>
        )}
        <p className="soft small">Empty, or asking you to sign in? It may not be shared with you, or this browser doesn’t show Google inside other pages. Open it in Google, where you can also ask for access.</p>
      </div>
    </Sheet>
  )
}

/** A BeaverBoard document as a new Google Doc in the person's own Drive, linked next to it. */
export async function toGoogleDoc(store: Store, id: string) {
  const f = store.things.get(id)!.f
  const name = String(f.title || 'Untitled')
  const edge = `b${Date.now()}x`
  const body = [`--${edge}`, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify({ name, mimeType: DOC }), `--${edge}`, 'Content-Type: text/html; charset=UTF-8', '', docHtml(f), `--${edge}--`].join('\r\n')
  const r = await ask('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType', { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${edge}` }, body })
  if (!r.ok) throw new Error('Google didn’t make the document. Try again.')
  const made = (await r.json()) as PickedDoc
  const [x, y] = store.pos(id)
  store.add('link', { note: '', url: linkTo(made), title: made.name, x: Math.round(x), y: Math.round(y + store.size(id)[1] + 24) })
}
