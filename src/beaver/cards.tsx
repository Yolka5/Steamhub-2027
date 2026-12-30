import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useToast } from '../components/ui'
import { DocFace } from './doc'
import { again, choose, downloadUrl, mb, putFile, useFile } from './files'
import { HubFace } from './hub'
import { Ic } from './icons'
import { driveReady } from '../lib/meeting'
import { GoogleFace, toGoogleDoc } from './google'
import { googleOf, placeOf, playerOf, siteOf, webUrl } from './links'
import { preview } from './preview'
import { newId, type Fields } from './model'
import { Field, useThing, useVisit } from './parts'
import type { Store } from './store'
import { TableFace } from './table'

// The inside of every card that isn't a note, to-do, heading or board. `editing` is the one card someone
// here has open; `chosen` has the outline.

export interface FaceProps {
  store: Store
  id: string
  editing: boolean
  chosen: boolean
}

export function Face(p: FaceProps) {
  const { kind } = useThing(p.store, p.id)
  switch (kind) {
    case 'column': return <Column {...p} />
    case 'link': return <LinkFace {...p} />
    case 'image': return <Picture {...p} />
    case 'file': return <FileFace {...p} />
    case 'video': return <Video {...p} />
    case 'audio': return <Audio {...p} />
    case 'map': return <MapFace {...p} />
    case 'color': return <Color {...p} />
    case 'sketch': return <Sketch {...p} />
    case 'table': return <TableFace {...p} />
    case 'doc': return <DocCard {...p} />
    case 'hub': return <HubFace {...p} />
    default: return <p className="bb-empty">This card needs a newer version. Reload the page.</p>
  }
}

function DocCard(p: FaceProps) {
  const toast = useToast()
  const copy = () => {
    toast('Making a Google Doc')
    toGoogleDoc(p.store, p.id).then(() => toast('It’s in your Google Drive, and linked under the document. Only you can open it until you share it there.'), (e: Error) => toast(e.message))
  }
  return <DocFace store={p.store} id={p.id} editing={p.editing} onGoogle={driveReady() ? copy : undefined} />
}

/** Leaves the card on Escape, and on Enter where a line is all there is. */
const out = (store: Store, enter = false) => (e: { key: string; preventDefault(): void; stopPropagation(): void }) => {
  if (e.key !== 'Escape' && !(enter && e.key === 'Enter')) return
  e.preventDefault()
  e.stopPropagation()
  store.edit(null)
}
const s = (v: unknown) => String(v ?? '')

function Column({ store, id, editing }: FaceProps) {
  const { f } = useThing(store, id)
  const n = store.inside(id).length
  const shut = f.shut === true
  return (
    <>
      {!editing && <button type="button" className="bb-fold" aria-expanded={!shut} aria-label={shut ? 'Open the column' : 'Fold the column'} title={shut ? 'Open' : 'Fold'} onClick={() => store.canEdit && store.change([{ id, kind: 'column', f: { shut: !shut } }])}><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></button>}
      {editing ? <ColumnName store={store} id={id} f={f} /> : <h3 dir="auto" className={f.title ? undefined : 'bb-empty'}>{s(f.title) || 'New column'}{shut && <small>{n === 1 ? '1 card' : `${n} cards`}</small>}</h3>}
      {!n && !shut && !editing && <p className="bb-empty">Drop cards here</p>}
    </>
  )
}
function ColumnName({ store, id, f }: { store: Store; id: string; f: Fields }) {
  const set = useVisit(store, id)
  return <Field className="bb-title" value={s(f.title)} onText={(t) => set({ title: t.replace(/\n/g, ' ') })} label="Name this column" focus onKey={out(store, true)} />
}

/** One line under a picture, video or map. */
function Caption({ store, id, editing, label = 'Write a caption', focus = false }: { store: Store; id: string; editing: boolean; label?: string; focus?: boolean }) {
  const { f } = useThing(store, id)
  if (editing) return <CaptionField store={store} id={id} label={label} focus={focus} />
  return f.note ? <p className="bb-cap" dir="auto">{s(f.note)}</p> : null
}
function CaptionField({ store, id, label, focus }: { store: Store; id: string; label: string; focus: boolean }) {
  const { f } = useThing(store, id)
  const set = useVisit(store, id)
  return <div className="bb-cap"><Field value={s(f.note)} onText={(note) => set({ note })} label={label} focus={focus} onKey={out(store)} /></div>
}

// ---------- link ----------

function LinkFace(p: FaceProps) {
  const { f } = useThing(p.store, p.id)
  const pic = useFile(`${p.id}:pic`, f.pic)
  if (p.editing) return <LinkEdit {...p} f={f} />
  const google = googleOf(f.url)
  if (google) return <GoogleFace store={p.store} id={p.id} f={f} g={google} />
  const url = webUrl(f.url)
  return (
    <>
      {pic.url && <img className="bb-linkpic" src={pic.url} alt="" draggable={false} />}
      <span className="bb-ficon"><Ic name="link" /></span>
      <div className="bb-ftext">
        <b dir="auto">{s(f.title) || (url ? siteOf(url) : 'Link')}</b>
        {url ? <a href={url} target="_blank" rel="noopener noreferrer" title={url}>{siteOf(url)}<Ic name="out" /></a> : <small>{f.url ? 'This address doesn’t work' : 'No address yet'}</small>}
      </div>
      {(f.note || f.about) && <p className={f.note ? 'bb-cap' : 'bb-cap bb-about'} dir="auto">{s(f.note || f.about)}</p>}
    </>
  )
}
function LinkEdit({ store, id, f }: FaceProps & { f: Fields }) {
  const set = useVisit(store, id)
  // A new address gets its own title and picture once the card is left
  useEffect(() => {
    const was = store.things.get(id)?.f.url
    return () => {
      const now = store.things.get(id)?.f
      if (!now || now.gone === true || now.url === was) return
      if (now.pic || now.about) store.change([{ id, kind: 'link', f: { pic: null, about: null } }], true)
      preview(store, id)
    }
  }, [store, id])
  return (
    <div className="bb-form">
      <Field value={s(f.url)} onText={(url) => set({ url: url.trim() })} label="Paste an address" focus={!f.url} onKey={out(store, true)} />
      <Field className="strong" value={s(f.title)} onText={(title) => set({ title: title.replace(/\n/g, ' ') })} label="Title" focus={!!f.url} onKey={out(store, true)} />
      <Field value={s(f.note)} onText={(note) => set({ note })} label="Why it matters" onKey={out(store)} />
    </div>
  )
}

// ---------- files ----------

/** How an upload is going, or that it never finished. */
function Going({ store, id, accept }: { store: Store; id: string; accept: string }) {
  const { f } = useThing(store, id)
  const { going } = useFile(id, f.path)
  const toast = useToast()
  if (going?.why)
    return (
      <div className="bb-going">
        <span>{going.why}</span>
        <button type="button" className="bb-btn" onClick={() => again(store, id, toast)}>Try again</button>
      </div>
    )
  if (going) return <div className="bb-going" role="status"><span>Uploading</span><i className="bb-bar"><i style={{ width: `${Math.round(8 + going.share * 92)}%` }} /></i></div>
  if (f.path) return null
  return (
    <div className="bb-going">
      <span>{f.name ? 'The upload didn’t finish' : 'Nothing here yet'}</span>
      {store.canEdit && <button type="button" className="bb-btn" onClick={() => choose(accept, false, ([file]) => putFile(store, id, file, toast))}>Choose a file</button>}
    </div>
  )
}

function Picture({ store, id, editing }: FaceProps) {
  const { f } = useThing(store, id)
  const { url } = useFile(id, f.path)
  const ratio = Number(f.rw) > 0 && Number(f.rh) > 0 ? `${f.rw} / ${f.rh}` : '3 / 2'
  return (
    <>
      <div className="bb-media" style={{ aspectRatio: ratio }}>{url && <img src={url} alt={s(f.note || f.name) || 'Picture'} draggable={false} />}</div>
      <Going store={store} id={id} accept="image/*" />
      <Caption store={store} id={id} editing={editing} focus />
    </>
  )
}

function FileFace({ store, id, editing }: FaceProps) {
  const { f } = useThing(store, id)
  const { url } = useFile(id, f.path)
  const ext = /\.([a-z0-9]{1,5})$/i.exec(s(f.name))?.[1]
  return (
    <>
      <span className="bb-ficon">{ext ? <em>{ext.toUpperCase()}</em> : <Ic name="file" />}</span>
      <div className="bb-ftext">
        <b dir="auto">{s(f.name) || 'File'}</b>
        {url && f.path ? <a href={downloadUrl(url, s(f.name) || 'file')} download={s(f.name)}>{mb(Number(f.size ?? 0))}<Ic name="down" /></a> : null}
      </div>
      <Going store={store} id={id} accept="" />
      <Caption store={store} id={id} editing={editing} label="Write a note" focus />
    </>
  )
}

function Video({ store, id, editing }: FaceProps) {
  const { f } = useThing(store, id)
  const file = useFile(id, f.path)
  const poster = useFile(`${id}.poster`, f.poster)
  const [on, setOn] = useState(false)
  const url = webUrl(f.url)
  const player = playerOf(url)
  const toast = useToast()
  if (!f.path && !file.going && !f.name) {
    if (editing) return <VideoEdit store={store} id={id} f={f} pick={() => choose('video/*', false, ([v]) => putFile(store, id, v, toast))} />
    if (!url) return <p className="bb-empty">Choose a video or paste its link</p>
  }
  return (
    <>
      <div className="bb-media bb-media--video">
        {player && on ? (
          <iframe src={player.src} title={s(f.note) || 'Video'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        ) : player ? (
          <button type="button" className="bb-play" aria-label="Play" onClick={() => setOn(true)}>
            {player.still && <img src={player.still} alt="" draggable={false} />}
            <span><Ic name="play" /></span>
          </button>
        ) : file.url ? (
          <video src={file.url} poster={poster.url ?? undefined} controls playsInline preload="metadata" />
        ) : url ? (
          <a className="bb-play" href={url} target="_blank" rel="noopener noreferrer" aria-label={`Watch on ${siteOf(url)}`}><span><Ic name="out" /></span></a>
        ) : null}
      </div>
      {!url && <Going store={store} id={id} accept="video/*" />}
      <Caption store={store} id={id} editing={editing} focus />
    </>
  )
}
function VideoEdit({ store, id, f, pick }: { store: Store; id: string; f: Fields; pick: () => void }) {
  const set = useVisit(store, id)
  return (
    <div className="bb-form">
      <Field value={s(f.url)} onText={(url) => set({ url: url.trim() })} label="Paste a YouTube or Vimeo link" focus onKey={out(store, true)} />
      <button type="button" className="bb-btn" onClick={pick}>Choose a video</button>
      <Field value={s(f.note)} onText={(note) => set({ note })} label="Write a caption" onKey={out(store)} />
    </div>
  )
}

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

function Audio({ store, id, editing }: FaceProps) {
  const { f } = useThing(store, id)
  const { url, going } = useFile(id, f.path)
  const a = useRef<HTMLAudioElement>(null)
  const [at, setAt] = useState(0)
  const [on, setOn] = useState(false)
  const all = Number(f.secs) || 0
  if (!f.path && !going && !f.name) return editing ? <Recorder store={store} id={id} /> : <p className="bb-empty">Record something or choose a file</p>
  const seek = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    if (a.current && all) a.current.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * all
  }
  return (
    <>
      <div className="bb-audio">
        <button type="button" className="bb-round" aria-label={on ? 'Pause' : 'Play'} onClick={() => (on ? a.current?.pause() : a.current?.play().catch(() => {}))}><Ic name={on ? 'pause' : 'play'} /></button>
        <button type="button" className="bb-seek" aria-label="Move to another moment" onPointerDown={seek}><i style={{ width: `${all ? Math.min(100, (at / all) * 100) : 0}%` }} /></button>
        <span>{clock(on || at ? at : all)}</span>
        {url && <audio ref={a} src={url} preload="none" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => setAt(0)} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} />}
      </div>
      <Going store={store} id={id} accept="audio/*" />
      <Caption store={store} id={id} editing={editing} label="What is this recording?" focus />
    </>
  )
}
function Recorder({ store, id }: { store: Store; id: string }) {
  const toast = useToast()
  const rec = useRef<MediaRecorder | null>(null)
  const began = useRef(0)
  const [t, setT] = useState<number | null>(null)
  // Leaving the card ends the recording and keeps it
  useEffect(() => () => {
    if (rec.current?.state === 'recording') rec.current.stop()
  }, [])
  const start = async () => {
    let mic: MediaStream
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      return toast('The microphone is off for this site. Allow it in the browser’s address bar.')
    }
    const type = ['audio/webm;codecs=opus', 'audio/mp4'].find((x) => MediaRecorder.isTypeSupported(x))
    const r = new MediaRecorder(mic, { mimeType: type, audioBitsPerSecond: 48_000 })
    const parts: Blob[] = []
    r.ondataavailable = (e) => parts.push(e.data)
    r.onstop = () => {
      clearInterval(tick)
      mic.getTracks().forEach((x) => x.stop())
      const secs = Math.max(1, Math.round((Date.now() - began.current) / 1000))
      const kind = (r.mimeType || 'audio/webm').split(';')[0]
      store.change([{ id, kind: 'audio', f: { secs } }], true)
      putFile(store, id, new File(parts, `Recording.${kind === 'audio/mp4' ? 'm4a' : 'webm'}`, { type: kind }), toast)
    }
    rec.current = r
    began.current = Date.now()
    setT(0)
    // At this quality an hour is about 21 MB, under the 25 MB limit
    const tick = window.setInterval(() => {
      const now = (Date.now() - began.current) / 1000
      setT(now)
      if (now > 3600 && r.state === 'recording') r.stop()
    }, 250)
    r.start(1000)
  }
  if (t !== null)
    return (
      <div className="bb-audio bb-audio--rec">
        <button type="button" className="bb-round" aria-label="Stop" onClick={() => rec.current?.stop()}><Ic name="stop" /></button>
        <b>Recording</b>
        <span>{clock(t)}</span>
      </div>
    )
  return (
    <div className="bb-pair">
      {typeof MediaRecorder !== 'undefined' && <button type="button" className="bb-btn" onClick={start}><Ic name="audio" />Record</button>}
      <button type="button" className="bb-btn" onClick={() => choose('audio/*', false, ([file]) => putFile(store, id, file, toast))}>Choose a file</button>
    </div>
  )
}

// ---------- map, color, sketch ----------

function MapFace({ store, id, editing, chosen }: FaceProps) {
  const { f } = useThing(store, id)
  const q = placeOf(s(f.q))
  // A place typed letter by letter would load a map per letter
  const [shown, setShown] = useState(q)
  useEffect(() => {
    const t = setTimeout(() => setShown(q), 700)
    return () => clearTimeout(t)
  }, [q])
  return (
    <>
      {editing && <MapEdit store={store} id={id} f={f} />}
      {shown ? (
        <div className="bb-media bb-media--map" data-live={chosen || undefined}>
          <iframe src={`https://www.google.com/maps?q=${encodeURIComponent(shown)}&output=embed`} title={`Map of ${shown}`} loading="lazy" referrerPolicy="no-referrer" />
        </div>
      ) : !editing && <p className="bb-empty">Type a place or an address</p>}
      {!editing && q && (
        <div className="bb-ftext">
          <b dir="auto">{s(f.note) || q}</b>
          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`} target="_blank" rel="noopener noreferrer">Google Maps<Ic name="out" /></a>
        </div>
      )}
    </>
  )
}
function MapEdit({ store, id, f }: { store: Store; id: string; f: Fields }) {
  const set = useVisit(store, id)
  return (
    <div className="bb-form">
      <Field value={s(f.q)} onText={(q) => set({ q: q.replace(/\n/g, ' ') })} label="Type a place or an address" focus onKey={out(store, true)} />
      <Field value={s(f.note)} onText={(note) => set({ note: note.replace(/\n/g, ' ') })} label="Name it" onKey={out(store, true)} />
    </div>
  )
}

const hexOf = (v: unknown) => {
  const t = s(v).trim().replace(/^#?/, '#')
  return /^#[\da-f]{6}$/i.test(t) ? t.toUpperCase() : /^#[\da-f]{3}$/i.test(t) ? `#${[...t.slice(1)].map((c) => c + c).join('')}`.toUpperCase() : null
}
function Color({ store, id, editing }: FaceProps) {
  const { f } = useThing(store, id)
  const toast = useToast()
  const hex = hexOf(f.hex) ?? '#B4C2D0'
  return (
    <>
      <div className="bb-swatch" style={{ background: hex }} />
      {editing ? (
        <ColorEdit store={store} id={id} f={f} hex={hex} />
      ) : (
        <div className="bb-ftext">
          <b dir="auto">{s(f.title) || 'Color'}</b>
          <button type="button" className="bb-link" onClick={() => navigator.clipboard?.writeText(hex).then(() => toast(`Copied ${hex}`), () => toast('Couldn’t copy'))}>{hex}<Ic name="copy" /></button>
        </div>
      )}
    </>
  )
}
function ColorEdit({ store, id, f, hex }: { store: Store; id: string; f: Fields; hex: string }) {
  const set = useVisit(store, id)
  return (
    <div className="bb-form">
      <Field value={s(f.title)} onText={(title) => set({ title: title.replace(/\n/g, ' ') })} label="Name this color" focus onKey={out(store, true)} />
      <div className="bb-pair">
        <input type="color" aria-label="Pick a color" value={hex.toLowerCase()} onChange={(e) => set({ hex: e.target.value.toUpperCase() })} />
        <Field value={s(f.hex)} onText={(v) => set({ hex: v.trim() })} label="#FE6A00" onKey={out(store, true)} />
      </div>
    </div>
  )
}

const PENS = ['ink', 'orange', 'blue', 'green', 'red']
/** A frame to draw in. Every stroke is its own field, so two people can draw together. The paper is 600 by 400. */
function Sketch({ store, id, editing }: FaceProps) {
  const { f } = useThing(store, id)
  const strokes = Object.keys(f).filter((k) => k.startsWith('i:') && f[k]).map((k) => [k, ...s(f[k]).split('|')]).sort((a, b) => (a[0] < b[0] ? -1 : 1))
  return (
    <>
      <div className="bb-media bb-media--sketch">
        <svg viewBox="0 0 600 400" aria-label={s(f.note) || 'Sketch'} role="img">
          {strokes.map(([k, c, d]) => <path key={k} d={d} style={{ stroke: `var(--bb-${PENS.includes(c) ? c : 'ink'})` }} />)}
        </svg>
        {editing ? <SketchPad store={store} id={id} strokes={strokes.map((x) => x[0])} /> : !strokes.length && <p className="bb-empty">Press to draw</p>}
      </div>
      <Caption store={store} id={id} editing={editing} />
    </>
  )
}
function SketchPad({ store, id, strokes }: { store: Store; id: string; strokes: string[] }) {
  const [pen, setPen] = useState('ink')
  const [d, setD] = useState('')
  const line = useRef('')
  const spot = (e: { clientX: number; clientY: number }, el: Element) => {
    const r = el.getBoundingClientRect()
    return `${(((e.clientX - r.left) / r.width) * 600).toFixed(1)} ${(((e.clientY - r.top) / r.height) * 400).toFixed(1)}`
  }
  // Each stroke is one step of undo
  const set = (g: Fields) => store.change([{ id, kind: 'sketch', f: g }])
  const end = () => {
    if (line.current.includes('L')) set({ [`i:${Date.now().toString(36)}${newId().slice(0, 4)}`]: `${pen}|${line.current}` })
    line.current = ''
    setD('')
  }
  return (
    <>
      <svg className="bb-pad" viewBox="0 0 600 400" data-pad
        onPointerDown={(e) => {
          if (e.button) return
          e.currentTarget.setPointerCapture(e.pointerId)
          line.current = `M${spot(e, e.currentTarget)}`
        }}
        onPointerMove={(e) => {
          if (!line.current) return
          for (const q of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) line.current += `L${spot(q, e.currentTarget)}`
          setD(line.current)
        }}
        onPointerUp={end} onPointerCancel={end}>
        <path d={d} style={{ stroke: `var(--bb-${pen})` }} />
      </svg>
      <div className="bb-padbar">
        {PENS.map((c) => <button key={c} type="button" className="bb-inkpick" role="radio" aria-checked={pen === c} aria-label={c} style={{ '--v': `var(--bb-${c})` } as React.CSSProperties} onClick={() => setPen(c)} />)}
        <button type="button" className="bb-opt" aria-label="Take off the last line" title="Take off the last line" onClick={() => strokes.length && set({ [strokes[strokes.length - 1]]: null })}><Ic name="undo" /></button>
      </div>
    </>
  )
}
