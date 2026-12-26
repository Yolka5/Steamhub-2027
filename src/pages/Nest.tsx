import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type PointerEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PartThumb } from '../components/PartThumb'
import { Icon } from '../components/Icon'
import { NumField } from '../components/NumField'
import { Select, type Option } from '../components/Select'
import { useToast } from '../components/ui'
import { useWho } from '../lib/auth'
import { canDxf, partDxfText } from '../lib/drawing'
import { fileSafe, fmtMm, partName, plateThickness, saveFile, type Part } from '../lib/mfg'
import { cutSequence, outline, parseDxf, polyArea, routeOrder, tessellate, writeDxf, type Ent, type P } from '../lib/nest/dxf'
import { placePoly, type NestItem, type NestResult } from '../lib/nest/engine'
import type { NestMsg } from '../lib/nest/worker'
import { PlateLeftForm } from '../components/PlateLeft'
import { cleanLeft, fitsIn } from '../lib/plateShape'
import { cutNest, plateMaterialOf, setPlatePhoto, setPlateUsed, STATE_WORD, tText, useEndMills, usePlates, type UsedArea } from '../lib/plates'
import { useTasks } from '../lib/useTasks'
import { Indicator } from '../components/Indicator'
import { runCut } from '../lab/runCut'

// Nest parts on a plate (/cnc/nest). Pick a plate, or type the size of an offcut, pick the parts,
// and the layout updates on its own: the first one in a moment, then better ones for a few seconds.
// Download gives one DXF of the whole plate, origin at its corner, ready for Estlcam, written in
// cut order. A plate remembers the spots already cut out of it (marked here, or by hand on the
// preview), and the next layout on it goes around them.

interface Shape {
  ents: Ent[]
  poly: P[]
  /** False when the outline didn't close and the convex hull stands in for it. */
  exact: boolean
  /** The lines in cut order: pockets, holes, outline. */
  seq: Ent[]
}

interface LooseFile {
  key: string
  name: string
  shape: Shape | null
  problem: string | null
}

interface Row {
  key: string
  no: string
  name: string
  shape: Shape | null
  problem: string | null
  /** From the workshop's list, not an added file. */
  part?: Part
}

const ANY = Array.from({ length: 24 }, (_, i) => i * 15)
const RIGHT = [0, 90, 180, 270]
const SEARCH_MS = 4000

function shapeOf(text: string): Shape | string {
  const { ents } = parseDxf(text)
  if (!ents.length) return 'No lines in this DXF.'
  const o = outline(ents)
  if (!o) return "Couldn't find an outline in this DXF."
  return { ents, poly: o.poly, exact: o.exact, seq: cutSequence(ents, o.poly) }
}

const r1 = (v: number) => Math.round(v * 10) / 10
const centre = (poly: P[]): P => {
  let x = 0
  let y = 0
  for (const p of poly) {
    x += p[0]
    y += p[1]
  }
  return [x / poly.length, y / poly.length]
}
const rect = (a: P, b: P): P[] => [
  [Math.min(a[0], b[0]), Math.min(a[1], b[1])],
  [Math.max(a[0], b[0]), Math.min(a[1], b[1])],
  [Math.max(a[0], b[0]), Math.max(a[1], b[1])],
  [Math.min(a[0], b[0]), Math.max(a[1], b[1])],
]

const pathOf = (ents: Ent[]) =>
  ents
    .map((e) =>
      tessellate(e)
        .map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(2)} ${p[1].toFixed(2)}`)
        .join(''),
    )
    .join('')

export default function Nest() {
  const [params] = useSearchParams()
  const { tasks, loading } = useTasks()
  const { plates, setPlates } = usePlates()
  const { mills } = useEndMills()
  const toast = useToast()
  const who = useWho()

  const [plateId, setPlateId] = useState('')
  const [length, setLength] = useState(0)
  const [width, setWidth] = useState(0)
  const [thick, setThick] = useState(() => Number(params.get('t')) || 0)
  const [material, setMaterial] = useState<string | null>(params.get('m'))
  const [gap, setGap] = useState(6)
  const [margin, setMargin] = useState(5)
  const [anyAngle, setAnyAngle] = useState(true)
  const [picked, setPicked] = useState<Map<string, number>>(new Map())
  const [files, setFiles] = useState<LooseFile[]>([])
  const [shapes, setShapes] = useState<Map<string, Shape | string>>(new Map())
  const [result, setResult] = useState<NestResult | null>(null)
  /** How many parts the shown layout was made for: the list can change while a new one is found. */
  const [resultTotal, setResultTotal] = useState(0)
  const [running, setRunning] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  // Spots marked by hand on the preview, not saved on the plate yet.
  const [marks, setMarks] = useState<UsedArea[]>([])
  const [marking, setMarking] = useState(false)
  const [draft, setDraft] = useState<[P, P] | null>(null)
  const [showOrder, setShowOrder] = useState(false)
  const [busy, setBusy] = useState(false)
  /** Downloaded: ask whether this came off the plate, and how much is left. */
  const [asked, setAsked] = useState(false)
  const svg = useRef<SVGSVGElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const plate = plates.find((p) => p.id === plateId) ?? null

  // Parts ready to cut on the CNC, at the plate's thickness and in its material when those are known.
  const parts = useMemo(() => {
    return tasks
      .filter((p) => (p.status === 'todo' || p.status === 'doing') && canDxf(p))
      .filter((p) => !thick || Math.abs(plateThickness(p.size.map(Number)) - thick) <= 0.2)
      .filter((p) => {
        const m = plateMaterialOf(p.material)
        return !material || !m || m === material
      })
      .sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.part_no - b.part_no)
  }, [tasks, thick, material])

  // Coming from a plate group on CNC Home: every part in it starts picked.
  const preset = useRef(params.get('all') === '1')
  useEffect(() => {
    if (!preset.current || loading || !parts.length) return
    preset.current = false
    setPicked(new Map(parts.map((p) => [`part:${p.id}`, p.qty])))
  }, [loading, parts])

  // Read each picked part's DXF once.
  useEffect(() => {
    for (const p of parts) {
      const key = `part:${p.id}`
      if (!picked.has(key) || shapes.has(key)) continue
      setShapes((m) => new Map(m).set(key, 'Reading'))
      partDxfText(p)
        .then((text) => setShapes((m) => new Map(m).set(key, shapeOf(text))))
        .catch((e) => setShapes((m) => new Map(m).set(key, `Couldn't make its DXF: ${e instanceof Error ? e.message : e}`)))
    }
  }, [parts, picked, shapes])

  const rows: Row[] = useMemo(() => {
    const fromParts = parts.map((p): Row => {
      const key = `part:${p.id}`
      const s = shapes.get(key)
      return { key, part: p, no: String(p.part_no), name: partName(p), shape: typeof s === 'object' ? s : null, problem: typeof s === 'string' && s !== 'Reading' ? s : null }
    })
    const fromFiles = files.map((f): Row => ({ key: f.key, no: '', name: f.name, shape: f.shape, problem: f.problem }))
    return [...fromParts, ...fromFiles]
  }, [parts, files, shapes])

  const items: NestItem[] = useMemo(
    () => rows.filter((r) => r.shape && (picked.get(r.key) ?? 0) > 0).map((r) => ({ key: r.key, poly: r.shape!.poly, qty: picked.get(r.key)! })),
    [rows, picked],
  )
  const byKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows])
  const waiting = [...picked.keys()].some((k) => shapes.get(k) === 'Reading')

  // Lay out again whenever something changes, after a short pause for typing.
  const worker = useRef<Worker | null>(null)
  const job = useRef(0)
  const angles = anyAngle ? ANY : RIGHT
  const ready = length > 0 && width > 0 && items.length > 0
  const savedUsed = useMemo(() => plate?.used ?? [], [plate])
  const blocked = useMemo(() => [...savedUsed, ...marks].map((u) => u.poly), [savedUsed, marks])
  useEffect(() => {
    worker.current?.terminate()
    worker.current = null
    setFailed(null)
    setAsked(false)
    if (!ready) {
      setResult(null)
      setRunning(false)
      return
    }
    setRunning(true)
    const want = items.reduce((n, it) => n + it.qty, 0)
    const t = window.setTimeout(() => {
      const id = ++job.current
      const w = new Worker(new URL('../lib/nest/worker.ts', import.meta.url), { type: 'module' })
      worker.current = w
      w.onmessage = (e: MessageEvent<NestMsg>) => {
        if (e.data.id !== id) return
        if ('error' in e.data) {
          setFailed(e.data.error)
          setRunning(false)
          return
        }
        setResult(e.data.result)
        setResultTotal(want)
        if (e.data.result.final) {
          setRunning(false)
          w.terminate()
        }
      }
      w.postMessage({ id, items, opts: { length, width, gap, margin, angles, timeMs: SEARCH_MS, blocked } })
    }, 350)
    return () => window.clearTimeout(t)
    // angles is one of two constants, so anyAngle stands for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, items, length, width, gap, margin, anyAngle, blocked])
  useEffect(() => () => worker.current?.terminate(), [])

  const pickPlate = (id: string) => {
    setPlateId(id)
    setMarks([])
    const pl = plates.find((p) => p.id === id)
    if (!pl) return
    setLength(Math.max(pl.length, pl.width))
    setWidth(Math.min(pl.length, pl.width))
    setThick(pl.thickness)
    setMaterial(pl.material)
  }

  const plateOptions: Option[] = useMemo(() => {
    const list = plates
      .filter((p) => p.state !== 'gone')
      .slice()
      .sort((a, b) => a.material.localeCompare(b.material) || a.thickness - b.thickness || (a.code ?? '').localeCompare(b.code ?? '', undefined, { numeric: true }))
    return [
      { value: '', label: 'Type a size' },
      ...list.map((p) => ({
        value: p.id,
        label: `${p.code ?? 'No number'} · ${fmtMm(Math.max(p.length, p.width))} × ${fmtMm(Math.min(p.length, p.width))}${p.state === 'partly_used' ? ` · ${STATE_WORD.partly_used}` : ''}`,
        group: `${p.material} ${tText(p.thickness)} mm`,
      })),
    ]
  }, [plates])

  const millOptions: Option[] = useMemo(() => {
    const ds = [...new Set(mills.filter((m) => m.qty > 0).map((m) => m.diameter))].sort((a, b) => a - b)
    return ds.map((d) => ({ value: String(d), label: `${tText(d)} mm end mill` }))
  }, [mills])

  const setQty = (key: string, n: number) =>
    setPicked((m) => {
      const next = new Map(m)
      if (n > 0) next.set(key, Math.min(99, n))
      else next.delete(key)
      return next
    })

  const addFiles = async (list: FileList | File[]) => {
    const added: LooseFile[] = []
    for (const f of [...list]) {
      if (!/\.dxf$/i.test(f.name)) {
        toast(`${f.name} isn't a DXF.`)
        continue
      }
      const s = shapeOf(await f.text())
      const key = `file:${f.name}:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`
      added.push({ key, name: f.name.replace(/\.dxf$/i, ''), shape: typeof s === 'object' ? s : null, problem: typeof s === 'string' ? s : null })
      if (typeof s === 'object') setQty(key, 1)
    }
    setFiles((cur) => [...cur, ...added])
  }

  const removeFile = (key: string) => {
    setFiles((cur) => cur.filter((f) => f.key !== key))
    setQty(key, 0)
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrag(false)
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files)
  }

  const missing = useMemo(() => (result ? Object.entries(result.missing).filter(([, n]) => n > 0) : []), [result])
  const missingCount = missing.reduce((s, [, n]) => s + n, 0)

  const download = () => {
    if (!result?.placed.length) return
    const text = writeDxf(
      order.map((i) => {
        const p = result.placed[i]
        const r = byKey.get(p.key)!
        return { ents: r.shape!.seq, angle: p.angle, x: p.x, y: p.y, layer: r.no || r.name }
      }),
    )
    const name = `Nest ${plate?.code ?? `${fmtMm(length)}x${fmtMm(width)}`} ${new Date().toISOString().slice(0, 10)}`
    saveFile(`${fileSafe(name)}.dxf`, text, 'application/dxf')
    setAsked(true)
  }

  const nestRest = () => {
    setPicked(new Map(missing))
    setPlateId('')
    setMarks([])
    setLength(0)
    setWidth(0)
    toast('Pick the next plate for the parts that are left.')
  }

  // Where each placed part ends up (plate mm, y up), and the order to cut them in.
  const placedPolys = useMemo(() => (result?.placed ?? []).map((p) => placePoly(byKey.get(p.key)?.shape?.poly ?? [], p)), [result, byKey])
  const centres = useMemo(() => placedPolys.map((P) => (P.length ? centre(P) : ([0, 0] as P))), [placedPolys])
  const order = useMemo(() => routeOrder(centres), [centres])
  const step = useMemo(() => {
    const m = new Map<number, number>()
    order.forEach((i, n) => m.set(i, n + 1))
    return m
  }, [order])

  // Each placed part keeps its own picture from one layout to the next, so a better layout moves the
  // parts instead of drawing them again. Turned the short way round.
  const turned = useRef(new Map<string, number>())
  const pieces = useMemo(() => {
    const n = new Map<string, number>()
    return (result?.placed ?? [])
      .map((p, i) => {
        const k = n.get(p.key) ?? 0
        n.set(p.key, k + 1)
        const id = `${p.key}#${k}`
        const was = turned.current.get(id) ?? p.angle
        const turn = was + ((((p.angle - was) % 360) + 540) % 360) - 180
        turned.current.set(id, turn)
        return { id, i, turn }
      })
      .sort((a, b) => (a.id < b.id ? -1 : 1))
  }, [result])

  // Show cut order: the cutter runs the path once and each part lights up when it's reached
  const cutter = useRef<SVGCircleElement>(null)
  useEffect(() => {
    if (!showOrder || !svg.current || !cutter.current) return
    return runCut(svg.current, cutter.current, order.map((i) => centres[i]), order)
    // Only when it's switched on: a layout that changes later isn't cut again by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOrder])

  const plateName = plate ? (plate.code ?? `Plate ${fmtMm(length)} × ${fmtMm(width)}`) : ''

  // After a download: the biggest clean piece the plate would have left, and which parts still
  // waiting to be cut would fit in it. Keeps half the gap off each cut part, like the layout does.
  const clean = useMemo(
    () => (result?.placed.length ? cleanLeft(length, width, [...blocked, ...placedPolys] as [number, number][][], Math.max(1, gap / 2)) : null),
    [result, length, width, blocked, placedPolys, gap],
  )
  const leftover = useMemo(() => {
    if (!clean) return null
    const b = clean.biggest
    return b ? ([Math.max(b.w, b.h), Math.min(b.w, b.h)].map(Math.floor) as [number, number]) : ([0, 0] as [number, number])
  }, [clean])
  const stillFit = useMemo(() => {
    if (!asked || !clean) return []
    // Any clean piece counts, not only the biggest one.
    const fits = (d: number[]) => fitsIn(clean.sizes, d[0] + 2 * margin, d[1] + 2 * margin)
    const names: string[] = []
    for (const [k] of missing) {
      const r = byKey.get(k)
      if (!r?.shape) continue
      const xs = r.shape.poly.map((q) => q[0])
      const ys = r.shape.poly.map((q) => q[1])
      if (fits([Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)])) names.push(r.no || r.name)
    }
    for (const p of parts) {
      if (picked.has(`part:${p.id}`)) continue
      if (fits(p.size.map(Number).sort((x, y) => y - x).slice(0, 2))) names.push(String(p.part_no))
    }
    return [...new Set(names)]
  }, [asked, clean, missing, byKey, parts, picked, margin])
  const listText = (xs: string[]) => {
    if (xs.length <= 4) return xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0]
    return `${xs.slice(0, 3).join(', ')} and ${xs.length - 3} more`
  }
  const askText = () => {
    if (!leftover) return ''
    const [a, b] = leftover
    const piece = a >= 50 && b >= 50 ? `The biggest clean piece left is ${a} × ${b} mm` : `Nothing bigger than ${a} × ${b} mm is left clean`
    const more = stillFit.length ? `, and ${listText(stillFit)} would still fit` : ''
    return `Did this come off ${plateName}? ${piece}${more}. Is all of the plate used up?`
  }

  const shoot = async (file: File | undefined) => {
    if (!file || !plate) return
    if (!who) return toast('Sign in to add a photo.')
    toast('Uploading photo')
    const res = await setPlatePhoto(plate.id, file, who)
    if (res.error || !res.data) return toast(`Photo failed: ${res.error}`)
    setPlates((cur) => cur.map((x) => (x.id === plate.id ? { ...x, photo_url: res.data!.photo_url } : x)))
    toast('Photo saved')
  }

  const markCut = async (state: 'partly_used' | 'gone') => {
    if (!plate || !result?.placed.length || busy) return
    if (!who) return toast('Sign in to mark the plate.')
    setBusy(true)
    const at = new Date().toISOString()
    const cut: UsedArea[] = [
      ...marks,
      ...result.placed.map((p, i) => ({ poly: placedPolys[i].map(([x, y]) => [r1(x), r1(y)] as [number, number]), parts: [byKey.get(p.key)?.no || byKey.get(p.key)?.name || ''], at, by: who.name })),
    ]
    const ids = [...new Set(result.placed.filter((p) => p.key.startsWith('part:')).map((p) => p.key.slice(5)))]
    const linkParts = ids.map((id) => ({ id, plate_id: tasks.find((t) => t.id === id)?.plate_id ?? null }))
    const keep = picked
    const res = await cutNest(plate, state, cut, linkParts, who)
    setBusy(false)
    if (res.error && !res.plate) return toast(res.error)
    // What's left to cut is what didn't fit; the plate now keeps the spots that were cut.
    setResult(null)
    setPicked(new Map(missing))
    setMarks([])
    if (state === 'gone') {
      setPlateId('')
      setLength(0)
      setWidth(0)
    }
    const linked = ids.length ? ` ${ids.length} ${ids.length === 1 ? 'part' : 'parts'} linked to it.` : ''
    toast(res.error ?? `${plateName} marked ${state === 'gone' ? 'gone' : 'partly used'}.${linked}`, {
      undo: async () => {
        const err = await res.undo?.()
        setPicked(keep)
        if (state === 'gone') pickPlate(plate.id)
        if (err) toast(err)
      },
    })
  }

  const saveMarks = async () => {
    if (!plate || !marks.length || busy) return
    if (!who) return toast('Sign in to save it on the plate.')
    setBusy(true)
    const res = await setPlateUsed(plate.id, [...savedUsed, ...marks], who)
    setBusy(false)
    if (res.error) return toast(res.error)
    const before = savedUsed
    setMarks([])
    toast(`Saved on ${plateName}.`, { undo: () => void setPlateUsed(plate.id, before, who) })
  }

  const clearSaved = async () => {
    if (!plate || !savedUsed.length || busy || !who) return
    setBusy(true)
    const before = savedUsed
    const res = await setPlateUsed(plate.id, [], who)
    setBusy(false)
    if (res.error) return toast(res.error)
    toast(`Cleared the cut spots on ${plateName}.`, { undo: () => void setPlateUsed(plate.id, before, who) })
  }

  // Marking a used spot: drag a box on the preview. SVG y runs down, the plate's runs up.
  const toPlate = (e: PointerEvent): P | null => {
    const el = svg.current
    const m = el?.getScreenCTM()
    if (!el || !m) return null
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return [Math.max(0, Math.min(length, pt.x)), Math.max(0, Math.min(width, width - pt.y))]
  }
  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (!marking) return
    const p = toPlate(e)
    if (!p) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDraft([p, p])
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (!draft) return
    const p = toPlate(e)
    if (p) setDraft([draft[0], p])
  }
  const up = () => {
    if (!draft) return
    const [a, b] = draft
    setDraft(null)
    if (Math.abs(a[0] - b[0]) < 5 || Math.abs(a[1] - b[1]) < 5) return
    setMarks((m) => [...m, { poly: rect(a, b).map(([x, y]) => [r1(x), r1(y)] as [number, number]), parts: [], at: new Date().toISOString(), by: who?.name ?? '' }])
  }
  const usedPath = (u: UsedArea) => `M${u.poly.map((q) => `${q[0]} ${q[1]}`).join('L')}Z`

  const paths = useMemo(() => new Map(rows.filter((r) => r.shape).map((r) => [r.key, pathOf(r.shape!.ents)])), [rows])
  // The tint follows the outline as one closed shape; the lines go on top of it unfilled. Filling the
  // lines themselves tinted each arc on its own, a sliver between the curve and its chord.
  const fills = useMemo(() => new Map(rows.filter((r) => r.shape).map((r) => [r.key, `M${r.shape!.poly.map((q) => `${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join('L')}Z`])), [rows])
  const hulls = rows.filter((r) => r.shape && !r.shape.exact && picked.has(r.key))

  const summary = () => {
    if (!result) return null
    const used = Math.round((result.partArea / (length * width)) * 100)
    return [
      missingCount ? `${result.placed.length} of ${resultTotal} parts fit` : `All ${resultTotal} ${resultTotal === 1 ? 'part fits' : 'parts fit'}`,
      `${used}% of the plate used`,
      leftover && leftover[1] >= 50 ? `a ${leftover[0]} × ${leftover[1]} mm piece left` : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }

  return (
    <div className="page page--wide nest" data-kind="use">
      <div className="page__head">
        <h1 className="page__title">Nest parts</h1>
      </div>
      <p className="soft nest__lead">Pick a plate and the parts to cut from it. The layout updates as you go, and the DXF has every part in place.</p>

      <div className="nest__grid">
        <div className="nest__side">
          <section className="nest__block">
            <h2 className="nest__h">Plate</h2>
            <Select value={plateId} options={plateOptions} onChange={pickPlate} label="Plate from stock" />
            <div className="nest__size">
              <NumField label="Length" unit="mm" value={length} min={0} onChange={(n) => (setLength(n), setPlateId(''))} />
              <NumField label="Width" unit="mm" value={width} min={0} onChange={(n) => (setWidth(n), setPlateId(''))} />
              <NumField label="Thickness" unit="mm" value={thick} min={0} onChange={(n) => (setThick(n), setPlateId(''), setMaterial(null))} />
            </div>
            {plate && (
              <div className="nest__photo">
                {plate.photo_url ? (
                  <a href={plate.photo_url} target="_blank" rel="noreferrer" aria-label={`Photo of ${plateName}`}>
                    <img src={plate.photo_url} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                  </a>
                ) : (
                  <label className="nest__photo-add" aria-label={`Take a photo of ${plateName}`}>
                    <input type="file" accept="image/*" capture="environment" onChange={(e) => shoot(e.target.files?.[0])} />
                    <Icon name="camera" size={18} />
                  </label>
                )}
                <p className="soft small">{plate.photo_url ? `Find ${plateName} on the shelf by its photo.` : `No photo of ${plateName} yet. A photo helps find it on the shelf.`}</p>
              </div>
            )}
            {plate?.state === 'partly_used' && !savedUsed.length && !marks.length && (
              <>
                <p className="help help--always">Partly used, and nobody marked where yet. Say what's left, or drag on the plate to mark what's already cut.</p>
                <PlateLeftForm plate={plate} onSaved={(p) => setPlates((cur) => cur.map((x) => (x.id === p.id ? p : x)))} />
              </>
            )}
            {savedUsed.length > 0 && <p className="help help--always">The grey spots were cut before. The layout goes around them.</p>}
          </section>

          <section className="nest__block" onDragOver={(e) => (e.preventDefault(), setDrag(true))} onDragLeave={() => setDrag(false)} onDrop={onDrop} data-drag={drag || undefined}>
            <div className="nest__h-row">
              <h2 className="nest__h">Parts</h2>
              {parts.length > 0 && (
                <button type="button" className="q-btn q-btn--small" onClick={() => setPicked((m) => new Map([...m, ...parts.map((p) => [`part:${p.id}`, m.get(`part:${p.id}`) ?? p.qty] as [string, number])]))}>
                  Pick all
                </button>
              )}
            </div>
            {loading ? (
              <p className="soft small">Loading parts</p>
            ) : parts.length === 0 ? (
              <p className="soft small">{thick ? `No CNC parts at ${tText(thick)} mm are waiting to be cut.` : 'No CNC parts are waiting to be cut.'} Add DXF files instead.</p>
            ) : null}
            <ul className="nest__list">
              {rows.map((r) => {
                const q = picked.get(r.key) ?? 0
                const file = r.key.startsWith('file:')
                return (
                  <li key={r.key} className="nest__row">
                    <button type="button" className="pick nest__pick" role="checkbox" aria-checked={q > 0} onClick={() => (r.problem ? toast(r.problem) : setQty(r.key, q > 0 ? 0 : (parts.find((p) => `part:${p.id}` === r.key)?.qty ?? 1)))}>
                      <span className="nest__box" aria-hidden="true">
                        {q > 0 && <Icon name="check" size={14} />}
                      </span>
                      {r.part?.geometry_path && <PartThumb part={r.part} still />}
                      {r.no && <span className="num nest__no">{r.no}</span>}
                      <span className="nest__name">{r.name}</span>
                    </button>
                    {r.problem ? (
                      <span className="tag tag--bad" title={r.problem}>
                        Can't read
                      </span>
                    ) : q > 0 ? (
                      <span className="nest__qty">
                        <button type="button" className="icon-btn nest__step" aria-label={`One less ${r.name}`} onClick={() => setQty(r.key, q - 1)}>
                          −
                        </button>
                        <span className="num">{q}</span>
                        <button type="button" className="icon-btn nest__step" aria-label={`One more ${r.name}`} onClick={() => setQty(r.key, q + 1)}>
                          +
                        </button>
                      </span>
                    ) : null}
                    {file && (
                      <button type="button" className="icon-btn nest__step" aria-label={`Remove ${r.name}`} onClick={() => removeFile(r.key)}>
                        <Icon name="close" size={16} />
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
            <button type="button" className="q-btn q-btn--wide nest__add" onClick={() => fileInput.current?.click()}>
              <Icon name="upload" size={18} /> Add DXF files
            </button>
            <p className="soft small nest__drop">Or drop them here.</p>
            <input
              ref={fileInput}
              type="file"
              accept=".dxf"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files)
                e.target.value = ''
              }}
            />
          </section>

          <section className="nest__block">
            <h2 className="nest__h">Spacing</h2>
            {millOptions.length > 0 && <Select value="" options={millOptions} onChange={(v) => setGap(Number(v) + 2)} placeholder="Set the gap from an end mill" label="End mill" />}
            <div className="nest__size nest__size--two">
              <NumField label="Gap between parts" unit="mm" value={gap} min={0} max={50} onChange={setGap} hint="End mill + 2 mm" />
              <NumField label="Edge margin" unit="mm" value={margin} min={0} max={100} onChange={setMargin} />
            </div>
            <div className="picks picks--seg nest__turn" role="radiogroup" aria-label="Turning">
              <Indicator />
              <button type="button" className="pick" role="radio" aria-checked={anyAngle} onClick={() => setAnyAngle(true)}>
                Any angle
              </button>
              <button type="button" className="pick" role="radio" aria-checked={!anyAngle} onClick={() => setAnyAngle(false)}>
                90° steps
              </button>
            </div>
            <p className="help help--always">{anyAngle ? 'Tries every 15°. Packs tighter.' : 'Square to the plate. Easier to clamp and to check against the drawing.'}</p>
          </section>
        </div>

        <div className="nest__stage">
          <div className="nest__status">
            <p className="num nest__summary">{!length || !width ? 'Pick a plate or type its size.' : !items.length ? (waiting ? 'Reading the parts' : 'Pick the parts to cut.') : (summary() ?? 'Laying out')}</p>
            {ready && <p className="soft small nest__state">{failed ? `Couldn't lay it out: ${failed}` : running ? 'Looking for a better layout' : result ? `Best of ${result.tries} layouts` : ''}</p>}
          </div>

          <div className="nest__view">
            {length > 0 && width > 0 ? (
              <svg
                ref={svg}
                viewBox={`${-length * 0.01} ${-length * 0.01} ${length * 1.02} ${width + length * 0.02}`}
                className="nest__svg"
                data-marking={marking || undefined}
                role="img"
                aria-label={summary() ?? 'Empty plate'}
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={() => setDraft(null)}
              >
                <rect x={0} y={0} width={length} height={width} rx={Math.min(6, width / 20)} className="nest__plate" />
                {margin > 0 && margin * 2 < Math.min(length, width) && <rect x={margin} y={margin} width={length - 2 * margin} height={width - 2 * margin} className="nest__margin" />}
                <g transform={`translate(0 ${width}) scale(1 -1)`}>
                  {savedUsed.map((u, i) => (
                    <path key={`s${i}`} d={usedPath(u)} className="nest__used" />
                  ))}
                  {marks.map((u, i) => (
                    <path key={`m${i}`} d={usedPath(u)} className="nest__used nest__used--new" />
                  ))}
                  {draft && <path d={`M${rect(draft[0], draft[1]).map((q) => `${q[0]} ${q[1]}`).join('L')}Z`} className="nest__used nest__used--new" />}
                  {pieces.map(({ id, i, turn }) => {
                    const p = result!.placed[i]
                    return (
                      <g key={id} className="nest__drop" style={{ '--i': step.get(i), '--from': `${width * 0.22}px` } as CSSProperties}>
                        <g className="nest__move" style={{ transform: `translate(${p.x}px, ${p.y}px) rotate(${turn}deg)` }}>
                          <path d={fills.get(p.key)} className="nest__fill" data-piece={i} />
                          <path d={paths.get(p.key)} className="nest__part" />
                        </g>
                      </g>
                    )
                  })}
                  {showOrder && order.length > 1 && <path d={`M0 0${order.map((i) => `L${centres[i][0]} ${centres[i][1]}`).join('')}`} className="nest__route" />}
                  <circle ref={cutter} r={length / 110} className="nest__cutter" />
                </g>
                {pieces.map(({ id, i }) => {
                  const p = result!.placed[i]
                  const r = byKey.get(p.key)
                  if (!r?.shape || (!r.no && !showOrder)) return null
                  const size = Math.sqrt(Math.abs(polyArea(r.shape.poly))) / 5
                  if (size < length / 120 && !showOrder) return null
                  const [x, y] = centres[i]
                  return (
                    <text key={id} style={{ transform: `translate(${x}px, ${width - y}px)`, '--i': step.get(i) } as CSSProperties} className="nest__label num" fontSize={Math.max(length / 90, Math.min(size, length / 40))}>
                      {showOrder ? `${step.get(i)}${r.no ? ` · ${r.no}` : ''}` : r.no}
                    </text>
                  )
                })}
              </svg>
            ) : (
              <div className="nest__empty soft">The plate shows here.</div>
            )}
          </div>

          {length > 0 && width > 0 && (
            <div className="nest__tools">
              <button type="button" className="q-btn q-btn--small" aria-pressed={marking} onClick={() => setMarking(!marking)}>
                {marking ? 'Done marking' : 'Mark a used spot'}
              </button>
              {marks.length > 0 && (
                <button type="button" className="q-btn q-btn--small" onClick={() => setMarks([])}>
                  Clear marks
                </button>
              )}
              {marks.length > 0 && plate && (
                <button type="button" className="q-btn q-btn--small" onClick={saveMarks}>
                  Save on {plateName}
                </button>
              )}
              {savedUsed.length > 0 && !marks.length && (
                <button type="button" className="q-btn q-btn--small" onClick={clearSaved}>
                  Clear the cut spots
                </button>
              )}
              {result && result.placed.length > 1 && (
                <button type="button" className="q-btn q-btn--small nest__order-btn" aria-pressed={showOrder} onClick={() => setShowOrder(!showOrder)}>
                  {showOrder ? 'Hide cut order' : 'Show cut order'}
                </button>
              )}
            </div>
          )}
          {marking && <p className="help help--always nest__mark-help">Drag a box over each spot that's already cut. The layout goes around it.</p>}
          {showOrder && result && result.placed.length > 1 && (
            <p className="soft small num nest__order">
              Cut order, nearest first from the corner: {order.map((i, n) => `${n + 1}. ${byKey.get(result.placed[i].key)?.no || byKey.get(result.placed[i].key)?.name}`).join('  ')}. Inside each part: pockets, then holes, then the outline. The DXF lists them in this order.
            </p>
          )}

          {missing.length > 0 && !running && (
            <div className="nest__missing">
              <p className="nest__missing-text">
                <span className="tag tag--warn">Didn't fit</span>{' '}
                {missing.map(([k, n]) => `${byKey.get(k)?.no || byKey.get(k)?.name} ×${n}`).join(', ')}
              </p>
              <button type="button" className="q-btn" onClick={nestRest}>
                Nest the rest on another plate
              </button>
            </div>
          )}
          {hulls.length > 0 && <p className="soft small">{hulls.map((r) => r.no || r.name).join(', ')}: the outline didn't close, so the layout keeps a little extra room around {hulls.length === 1 ? 'it' : 'them'}.</p>}

          {asked && result && result.placed.length > 0 && (
            <div className="nest__after" role="status">
              {plate ? (
                <>
                  <p className="nest__after-text">{askText()}</p>
                  <div className="nest__after-btns">
                    <button type="button" className="q-btn" onClick={() => markCut('partly_used')}>
                      No, some is left
                    </button>
                    <button type="button" className="q-btn" onClick={() => markCut('gone')}>
                      Yes, used up
                    </button>
                    <button type="button" className="q-btn" onClick={() => setAsked(false)}>
                      Not cut yet
                    </button>
                  </div>
                </>
              ) : (
                <p className="soft small">This size was typed, so there's no plate to mark. Pick the plate from stock next time, so Plates stays right and the next layout goes around what was cut.</p>
              )}
            </div>
          )}

          <div className="nest__actions">
            <button type="button" className="q-btn q-btn--main" disabled={!result?.placed.length} onClick={download}>
              <Icon name="download" size={18} /> Download DXF
            </button>
            <span className="soft small">
              {result?.placed.length
                ? "Origin at the plate's corner. Cut lines on CUT, pockets on their own layer by depth."
                : !length || !width
                  ? 'Pick a plate first.'
                  : !items.length
                    ? 'Pick the parts first.'
                    : 'Nothing fits on this plate yet.'}
            </span>
          </div>
          <p className="soft small">
            Parts come from the <Link to="/cnc">CNC list</Link>: released CNC parts that aren't done yet.
          </p>
        </div>
      </div>
    </div>
  )
}
