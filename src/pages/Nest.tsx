import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { NumField } from '../components/NumField'
import { Select, type Option } from '../components/Select'
import { useToast } from '../components/ui'
import { canDraw, partDxfText } from '../lib/drawing'
import { fileSafe, fmtMm, partName, plateThickness, saveFile } from '../lib/mfg'
import { outline, parseDxf, polyArea, tessellate, writeDxf, type Ent, type P } from '../lib/nest/dxf'
import type { NestItem, NestResult } from '../lib/nest/engine'
import type { NestMsg } from '../lib/nest/worker'
import { plateMaterialOf, STATE_WORD, tText, useEndMills, usePlates } from '../lib/plates'
import { useTasks } from '../lib/useTasks'

// Nest parts on a plate (/cnc/nest). Pick a plate, or type the size of an offcut, pick the parts,
// and the layout updates on its own: the first one in a moment, then better ones for a few seconds.
// Download gives one DXF of the whole plate, origin at its corner, ready for Estlcam.

interface Shape {
  ents: Ent[]
  poly: P[]
  /** False when the outline didn't close and the convex hull stands in for it. */
  exact: boolean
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
}

const ANY = Array.from({ length: 24 }, (_, i) => i * 15)
const RIGHT = [0, 90, 180, 270]
const SEARCH_MS = 4000

function shapeOf(text: string): Shape | string {
  const { ents } = parseDxf(text)
  if (!ents.length) return 'No lines in this DXF.'
  const o = outline(ents)
  if (!o) return "Couldn't find an outline in this DXF."
  return { ents, poly: o.poly, exact: o.exact }
}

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
  const { plates } = usePlates()
  const { mills } = useEndMills()
  const toast = useToast()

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
  const [running, setRunning] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const plate = plates.find((p) => p.id === plateId) ?? null

  // Parts ready to cut on the CNC, at the plate's thickness and in its material when those are known.
  const parts = useMemo(() => {
    return tasks
      .filter((p) => p.machine === 'CNC' && (p.status === 'todo' || p.status === 'doing') && canDraw(p))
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
      return { key, no: String(p.part_no), name: partName(p), shape: typeof s === 'object' ? s : null, problem: typeof s === 'string' && s !== 'Reading' ? s : null }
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
  useEffect(() => {
    worker.current?.terminate()
    worker.current = null
    setFailed(null)
    if (!ready) {
      setResult(null)
      setRunning(false)
      return
    }
    setRunning(true)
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
        if (e.data.result.final) {
          setRunning(false)
          w.terminate()
        }
      }
      w.postMessage({ id, items, opts: { length, width, gap, margin, angles, timeMs: SEARCH_MS } })
    }, 350)
    return () => window.clearTimeout(t)
    // angles is one of two constants, so anyAngle stands for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, items, length, width, gap, margin, anyAngle])
  useEffect(() => () => worker.current?.terminate(), [])

  const pickPlate = (id: string) => {
    setPlateId(id)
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

  const missing = result ? Object.entries(result.missing).filter(([, n]) => n > 0) : []
  const missingCount = missing.reduce((s, [, n]) => s + n, 0)
  const total = items.reduce((s, it) => s + it.qty, 0)

  const download = () => {
    if (!result?.placed.length) return toast(!length || !width ? 'Pick a plate first.' : !items.length ? 'Pick the parts first.' : 'Nothing fits on this plate yet.')
    const text = writeDxf(
      result.placed.map((p) => {
        const r = byKey.get(p.key)!
        return { ents: r.shape!.ents, angle: p.angle, x: p.x, y: p.y, layer: r.no || r.name }
      }),
    )
    const name = `Nest ${plate?.code ?? `${fmtMm(length)}x${fmtMm(width)}`} ${new Date().toISOString().slice(0, 10)}`
    saveFile(`${fileSafe(name)}.dxf`, text, 'application/dxf')
  }

  const nestRest = () => {
    setPicked(new Map(missing))
    setPlateId('')
    setLength(0)
    setWidth(0)
    toast('Pick the next plate for the parts that are left.')
  }

  const paths = useMemo(() => new Map(rows.filter((r) => r.shape).map((r) => [r.key, pathOf(r.shape!.ents)])), [rows])
  const hulls = rows.filter((r) => r.shape && !r.shape.exact && picked.has(r.key))

  const summary = () => {
    if (!result) return null
    const used = Math.round((result.partArea / (length * width)) * 100)
    const left = length - margin - result.extent
    return [
      missingCount ? `${result.placed.length} of ${total} parts fit` : `All ${total} ${total === 1 ? 'part fits' : 'parts fit'}`,
      `${used}% of the plate used`,
      left > 20 ? `${fmtMm(left)} mm free at the end` : '',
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
            {plate?.state === 'partly_used' && <p className="help help--always">Partly used: change the size to what's left of it.</p>}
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
              <svg viewBox={`${-length * 0.01} ${-length * 0.01} ${length * 1.02} ${width + length * 0.02}`} className="nest__svg" role="img" aria-label={summary() ?? 'Empty plate'}>
                <rect x={0} y={0} width={length} height={width} rx={Math.min(6, width / 20)} className="nest__plate" />
                {margin > 0 && margin * 2 < Math.min(length, width) && <rect x={margin} y={margin} width={length - 2 * margin} height={width - 2 * margin} className="nest__margin" />}
                <g transform={`translate(0 ${width}) scale(1 -1)`}>
                  {result?.placed.map((p, i) => (
                    <path key={i} d={paths.get(p.key)} transform={`translate(${p.x} ${p.y}) rotate(${p.angle})`} className="nest__part" />
                  ))}
                </g>
                {result?.placed.map((p, i) => {
                  const r = byKey.get(p.key)
                  if (!r?.shape || !r.no) return null
                  const poly = r.shape.poly
                  const c = Math.cos((p.angle * Math.PI) / 180)
                  const s = Math.sin((p.angle * Math.PI) / 180)
                  let cx = 0
                  let cy = 0
                  for (const [x, y] of poly) {
                    cx += x
                    cy += y
                  }
                  cx /= poly.length
                  cy /= poly.length
                  const size = Math.sqrt(Math.abs(polyArea(poly))) / 5
                  if (size < length / 120) return null
                  return (
                    <text key={i} x={cx * c - cy * s + p.x} y={width - (cx * s + cy * c + p.y)} className="nest__label num" fontSize={Math.min(size, length / 40)}>
                      {r.no}
                    </text>
                  )
                })}
              </svg>
            ) : (
              <div className="nest__empty soft">The plate shows here.</div>
            )}
          </div>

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

          <div className="nest__actions">
            <button type="button" className="q-btn q-btn--main" onClick={download}>
              <Icon name="download" size={18} /> Download DXF
            </button>
            <span className="soft small">Origin at the plate's corner. Cut lines on CUT, pockets on their own layer by depth.</span>
          </div>
          <p className="soft small">
            Parts come from the <Link to="/cnc">CNC list</Link>: released CNC parts that aren't done yet.
          </p>
        </div>
      </div>
    </div>
  )
}
