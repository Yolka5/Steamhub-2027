import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Glide } from '../lab/Glide'
import { Indicator } from '../components/Indicator'
import { BearingStock } from '../components/BearingStock'
import { ShelfStock } from '../components/ShelfStock'
import { PlateStock } from '../components/PlateStock'
import { ExportSheet } from '../components/ExportSheet'
import { PieceBulk } from '../components/PieceBulk'
import { PieceCard } from '../components/PieceCard'
import { PieceTable } from '../components/PieceTable'
import { Working } from '../components/Working'
import { stockSearchWorking } from '../lib/workings'
import { Select } from '../components/Select'
import { ReserveSheet } from '../components/ReserveSheet'
import { KERF, KINDS, findMatches, nearMatches, parseQuery, type Kind, type Piece, type Query } from '../lib/stock'
import { useStore } from '../lib/store'
import { usePhone } from '../lib/usePhone'
import { count } from '../lib/words'
import { toMm } from '../lib/bearings'

const KIND_PICKS: { value: string; label: string }[] = [
  { value: '', label: 'Any' },
  { value: 'round', label: 'Round' },
  { value: 'rect_tube', label: 'Profile' },
  { value: 'angle', label: 'Angle' },
  { value: 'plate', label: 'Plates' },
  { value: 'hex', label: 'Hex' },
  { value: 'spline', label: 'Spline' },
  { value: 'bearing', label: 'Bearings' },
  { value: 'shelf', label: 'COTS' },
]

const TOLS = ['0.2', '0.5', '1']

// Cards or table: in the link when picked, otherwise this device's last choice.
const VIEW_KEY = 'stock-view'
function savedView(): 'cards' | 'table' {
  try {
    return localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'cards'
  } catch {
    return 'cards'
  }
}

type Dim = 'a' | 'b' | 'wall' | 'inner' | 'length'
type Shape = '' | 'round' | 'rect_tube' | 'angle' | 'plate' | 'hex' | 'spline' | 'bearing' | 'shelf'

// One box per size. A blank box means any value. The words follow the shape picked.
const FIELDS: Record<Shape, { key: Dim; label: string }[]> = {
  '': [{ key: 'a', label: 'OD' }, { key: 'inner', label: 'ID' }, { key: 'length', label: 'Length' }],
  round: [{ key: 'a', label: 'OD' }, { key: 'inner', label: 'ID' }, { key: 'length', label: 'Length' }],
  hex: [{ key: 'a', label: 'Across flats' }, { key: 'inner', label: 'Bore' }, { key: 'length', label: 'Length' }],
  rect_tube: [
    { key: 'a', label: 'Width' },
    { key: 'b', label: 'Height' },
    { key: 'wall', label: 'Wall' },
    { key: 'length', label: 'Length' },
  ],
  angle: [
    { key: 'a', label: 'Leg A' },
    { key: 'b', label: 'Leg B' },
    { key: 'wall', label: 'Thickness' },
    { key: 'length', label: 'Length' },
  ],
  // Plates live in the plates table (the Plates page), shown here too. Length and width fit either way round.
  plate: [{ key: 'wall', label: 'Thickness' }, { key: 'length', label: 'Length' }, { key: 'b', label: 'Width' }],
  // Spline shaft: the type is in the result cards; only the length is searched.
  spline: [{ key: 'length', label: 'Length' }],
  // Bearings aren't pieces: the boxes filter the bearing list (mm or inches).
  bearing: [{ key: 'inner', label: 'Bore' }, { key: 'a', label: 'OD' }],
  // Wheels, belts, pulleys, motors: picked with chips on the shelf itself, no boxes.
  shelf: [],
}
const DIMS: Dim[] = ['a', 'b', 'wall', 'inner', 'length']

const toNum = (v: string | null) => {
  if (v == null || v.trim() === '') return undefined
  const n = Number(v.trim().replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : undefined
}

/** What the search understood, in words, so a typo is obvious. */
function describe(q: Query, shape: Shape): string[] {
  const out: string[] = []
  if (shape === 'bearing' || shape === 'plate' || shape === 'shelf') return out
  if (shape) out.push(shape === 'round' ? 'Round' : KINDS[shape as Kind].label)
  for (const f of FIELDS[shape]) {
    const v = q[f.key]
    if (v != null && f.key !== 'length') out.push(`${f.label} ${v}`)
  }
  if (q.length != null) out.push(`at least ${q.length} mm`)
  return out
}

/** Old one-line searches (from Home, Ctrl K or a saved link) turned into the boxes. */
function shapeOf(q: Query): Shape {
  if (q.kind === 'round' || q.kind === 'round_tube' || q.kind === 'round_rod') return 'round'
  if (q.kind === 'flat') return 'plate'
  if (q.kind === 'rect_tube' || q.kind === 'angle' || q.kind === 'hex' || q.kind === 'spline') return q.kind
  if (q.b != null || q.wall != null) return 'rect_tube'
  return ''
}

export default function Stock() {
  const [params, setParams] = useSearchParams()
  const { pieces: everything, locations, loading, error } = useStore()
  const phone = usePhone()
  const [reserving, setReserving] = useState<Piece | null>(null)
  const [exporting, setExporting] = useState(false)
  // Picking several: ids stay picked while the search changes, so a pick can span searches.
  const [picking, setPicking] = useState<ReadonlySet<string> | null>(null)
  const pick = (id: string) =>
    setPicking((s) => {
      const next = new Set(s)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const navigate = useNavigate()
  const legacy = params.get('q')
  const shape = (FIELDS[(params.get('k') ?? '') as Shape] ? params.get('k') ?? '' : '') as Shape
  const tol = Number(params.get('tol') ?? '0.5')
  // Where it is, what it's made of and who it's for. Picking a reservation shows the reserved ones.
  const at = params.get('at') ?? ''
  const mat = params.get('mat') ?? ''
  const forWho = params.get('for') ?? ''
  const showAll = params.get('all') === '1' || !!forWho
  const pieces = useMemo(
    () =>
      everything.filter(
        (p) =>
          (!at || (at === 'none' ? !p.location : p.location === at)) &&
          (!mat || p.material === mat) &&
          (!forWho || (p.status === 'reserved' && (p.reserved_for || 'No name') === forWho)),
      ),
    [everything, at, mat, forWho],
  )
  const uniq = (list: (string | null | undefined)[]) => [...new Set(list.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  const places = [...locations, ...uniq(everything.map((p) => p.location)).filter((l) => !locations.includes(l))]
  const filtered = !!(at || mat || forWho)
  const viewParam = params.get('view')
  const view: 'cards' | 'table' = viewParam === 'table' || viewParam === 'cards' ? viewParam : savedView()

  // Always from the latest link: the router updates it a moment late, and fast typing would
  // otherwise write over a box with an old copy.
  const set = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  const setView = (v: 'cards' | 'table') => {
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      /* ignore */
    }
    set('view', v)
  }

  // A one-line search in the link becomes the boxes. A piece or plate number opens that page.
  useEffect(() => {
    if (legacy == null) return
    const parsed = parseQuery(legacy)
    if (parsed.id) {
      const plate = /^(AL|PC|WD)-/.test(parsed.id) ? parsed.id.replace(/-0*(\d+)$/, (_, n: string) => n.padStart(2, '0')) : null
      navigate(plate ? `/stock/plates?q=${plate}` : `/stock/${parsed.id}`, { replace: true })
      return
    }
    const k = shapeOf(parsed)
    const got = Object.fromEntries(
      DIMS.map((d) => [d, parsed[d] != null && FIELDS[k].some((f) => f.key === d) ? String(parsed[d]) : '']),
    ) as Record<Dim, string>
    setValues(got)
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('q')
        if (k) next.set('k', k)
        for (const d of DIMS) if (got[d]) next.set(d, got[d])
        return next
      },
      { replace: true },
    )
  }, [legacy, navigate, setParams])

  // The boxes keep their own text, so typing never waits on the link.
  const [values, setValues] = useState(() => Object.fromEntries(DIMS.map((d) => [d, params.get(d) ?? ''])) as Record<Dim, string>)
  const setValue = (d: Dim, v: string) => {
    setValues((x) => ({ ...x, [d]: v }))
    set(d, v.trim())
  }
  const q = useMemo(() => {
    const out: Query = {}
    for (const f of FIELDS[shape]) {
      const v = toNum(values[f.key])
      if (v != null) out[f.key] = v
    }
    if (shape === 'bearing' || shape === 'plate' || shape === 'shelf') return out
    if (shape) out.kind = shape
    // OD and ID with no shape picked: round tubes, rods and hex, never a profile.
    else if (out.a != null || out.inner != null) out.kind = 'od'
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape, values.a, values.b, values.wall, values.inner, values.length])

  // A new shape keeps the boxes it shares with the old one.
  const pickShape = (k: Shape) => {
    const keep = (d: Dim) => FIELDS[k].some((f) => f.key === d)
    setValues((x) => Object.fromEntries(DIMS.map((d) => [d, keep(d) ? x[d] : ''])) as Record<Dim, string>)
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (k) next.set('k', k)
        else next.delete('k')
        for (const d of DIMS) if (!keep(d)) next.delete(d)
        return next
      },
      { replace: true },
    )
  }
  const clear = () => {
    setValues(Object.fromEntries(DIMS.map((d) => [d, ''])) as Record<Dim, string>)
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const d of DIMS) next.delete(d)
        next.delete('k')
        return next
      },
      { replace: true },
    )
  }
  // Bearings and plates aren't pieces: each has its own list under the boxes.
  const bearing = shape === 'bearing' || shape === 'plate' || shape === 'shelf'
  const matches = useMemo(() => (bearing ? [] : findMatches(pieces, q, tol, showAll)), [bearing, pieces, q, tol, showAll])
  const near = useMemo(
    () => (!bearing && matches.length < 3 ? nearMatches(pieces, q, tol, new Set(matches.map((m) => m.piece.id))) : []),
    [bearing, pieces, q, tol, matches],
  )
  // Tolerance, view and "show reserved" are rarely changed: one row on desktop, folded on phones.
  const options = (
    <>
            <div className="picks picks--seg" role="radiogroup" aria-label="Size tolerance">
              <Indicator />
              {TOLS.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  className="pick num"
                  aria-checked={tol === Number(t)}
                  onClick={() => set('tol', t === '0.5' ? '' : t)}
                >
                  ±{t}
                </button>
              ))}
            </div>
            {!bearing && (
            <>
            <div className="picks picks--seg" role="radiogroup" aria-label="View">
              <Indicator />
              {(['cards', 'table'] as const).map((v) => (
                <button key={v} type="button" role="radio" className="pick" aria-checked={view === v} onClick={() => setView(v)}>
                  {v === 'cards' ? 'Cards' : 'Table'}
                </button>
              ))}
            </div>
            <label className="check">
              <input type="checkbox" checked={showAll} onChange={(e) => set('all', e.target.checked ? '1' : '')} />
              Show reserved and used
            </label>
            <button type="button" className="q-btn" aria-pressed={!!picking} onClick={() => setPicking(picking ? null : new Set())}>
              {picking ? 'Stop picking' : 'Pick several'}
            </button>
            </>
            )}
    </>
  )
  const words = describe(q, shape)
  const available = pieces.filter((p) => p.status === 'available').reduce((n, p) => n + (p.qty ?? 1), 0)

  return (
    <div className="page">
      <div className="page__head">
        <h1 className="page__title">Stock</h1>
        <div className="page__actions">
          <Link to="/stock/plates" className="q-btn">
            Plates
          </Link>
          <Link to="/stock/cut" className="q-btn">
            Cut list
          </Link>
          <Link to="/stock/mechanisms" className="q-btn">
            Mechanisms
          </Link>
          <button type="button" className="q-btn" onClick={() => setExporting(true)} title="Download the stock as an Excel file">
            Export
          </button>
          {/* Phones have Add in the tab bar. */}
          {!phone && (
            <Link to="/stock/add" className="q-btn q-btn--main">
              Add stock
            </Link>
          )}
        </div>
      </div>

      <div className="finder">
        <div className="finder__row">
          <div className={`picks picks--seg${phone ? ' picks--wrap' : ''}`} role="radiogroup" aria-label="Shape">
            <Indicator />
            {KIND_PICKS.map((k) => (
              <button
                key={k.value}
                type="button"
                role="radio"
                className="pick"
                aria-checked={shape === k.value}
                onClick={() => pickShape(k.value as Shape)}
              >
                {k.label}
              </button>
            ))}
          </div>
          {shape === 'shelf' ? null : phone ? (
            <details className="finder__more">
              <summary>
                Options <span className="soft num">±{tol}{bearing ? '' : ` · ${view === 'cards' ? 'Cards' : 'Table'}${showAll ? ' · all' : ''}`}</span>
              </summary>
              <div className="finder__row">{options}</div>
            </details>
          ) : (
            options
          )}
        </div>
        {!bearing && (
          <div className="finder__row finder__filters">
            <Select
              label="Place"
              value={at}
              onChange={(v) => set('at', v)}
              options={[{ value: '', label: 'Any place' }, ...places.map((l) => ({ value: l, label: l })), { value: 'none', label: 'No place set' }]}
            />
            <Select
              label="Material"
              value={mat}
              onChange={(v) => set('mat', v)}
              options={[{ value: '', label: 'Any material' }, ...uniq(everything.map((p) => p.material)).map((m) => ({ value: m, label: m }))]}
            />
            <Select
              label="Reserved for"
              value={forWho}
              onChange={(v) => set('for', v)}
              options={[
                { value: '', label: 'For anyone' },
                ...uniq(everything.filter((p) => p.status === 'reserved').map((p) => p.reserved_for || 'No name')).map((m) => ({ value: m, label: `For ${m}` })),
              ]}
            />
            {filtered && (
              <button
                type="button"
                className="text-btn"
                onClick={() =>
                  setParams(
                    (prev) => {
                      const next = new URLSearchParams(prev)
                      for (const k of ['at', 'mat', 'for']) next.delete(k)
                      return next
                    },
                    { replace: true },
                  )
                }
              >
                Clear filters
              </button>
            )}
          </div>
        )}
        {FIELDS[shape].length > 0 && (
        <div className="finder__dims" style={{ '--n': FIELDS[shape].length } as CSSProperties}>
          {FIELDS[shape].map((f, i) => (
            <label key={f.key} className="ctl">
              <span className="ctl__name">{f.label}</span>
              <input
                className="field field--big num"
                type="text"
                inputMode={shape === 'bearing' ? 'text' : 'decimal'}
                enterKeyHint="search"
                autoComplete="off"
                autoFocus={i === 0 && window.matchMedia('(pointer: fine)').matches}
                placeholder={shape === 'bearing' ? (f.key === 'inner' ? '12 or 1/2"' : '21 or 1-1/8"') : 'Any'}
                value={values[f.key]}
                onChange={(e) => setValue(f.key, e.target.value)}
              />
            </label>
          ))}
        </div>
        )}
        {!bearing && (
        <p className="finder__said soft">
          {words.length ? (
            <>
              Looking for <strong>{words.join(', ')}</strong>
              {q.length != null && ` (+${KERF} mm for the cut)`}.{' '}
            </>
          ) : (
            forWho ? `${count(pieces.length, 'piece')} reserved for ${forWho}. ` : `${count(available, 'piece')} available. `
          )}
          {matches.length > 0 && (words.length ? `${matches.length} fit, ${q.length != null ? 'least waste' : 'smallest'} first. ` : '')}
          {words.length > 0 && (
            <button type="button" className="text-btn" onClick={clear}>
              Clear
            </button>
          )}
        </p>
        )}
        {!bearing && words.length > 0 && <Working id="stock-search" title="How the search works" lines={stockSearchWorking(q, tol, matches[0])} />}
      </div>

      {shape === 'shelf' && <ShelfStock />}
      {shape === 'bearing' && <BearingStock bore={toMm(values.inner)} od={toMm(values.a)} tol={tol} />}
      {shape === 'plate' && <PlateStock thickness={toNum(values.wall)} length={toNum(values.length)} width={toNum(values.b)} tol={tol} />}

      {error && !bearing && <p className="error">Couldn't load stock: {error}</p>}
      {loading && !bearing && <p className="soft">Loading stock</p>}

      {!bearing && !loading && matches.length === 0 && (words.length > 0 || filtered) && (
        <p className="empty">{words.length ? 'Nothing in stock fits exactly.' : 'Nothing in stock with these filters.'}{near.length ? ' Close sizes below.' : ''}</p>
      )}

      {view === 'table' ? (
        matches.length > 0 && <PieceTable matches={matches} showLeft={q.length != null} best={words.length > 0} onReserve={setReserving} picked={picking ?? undefined} onPick={picking ? pick : undefined} />
      ) : (
        <Glide sift order={matches.map((m) => m.piece.id).join()}>
          <div className="cards">
            {matches.map((m, i) => (
              <PieceCard
                key={m.piece.id}
                piece={m.piece}
                leftover={m.leftover}
                main={i === 0 && words.length > 0}
                first={i < 12}
                onReserve={setReserving}
                picked={picking?.has(m.piece.id)}
                onPick={picking ? () => pick(m.piece.id) : undefined}
              />
            ))}
          </div>
        </Glide>
      )}

      {near.length > 0 && (
        <section className="section">
          <h2 className="section__title">Close sizes</h2>
          {view === 'table' ? (
            <PieceTable matches={near} showLeft={q.length != null} onReserve={setReserving} picked={picking ?? undefined} onPick={picking ? pick : undefined} />
          ) : (
            <div className="cards">
              {near.map((m) => (
                <PieceCard key={m.piece.id} piece={m.piece} leftover={m.leftover} onReserve={setReserving} picked={picking?.has(m.piece.id)} onPick={picking ? () => pick(m.piece.id) : undefined} />
              ))}
            </div>
          )}
        </section>
      )}

      {picking && !bearing && <PieceBulk picked={everything.filter((p) => picking.has(p.id))} onDone={() => setPicking(null)} />}
      <ExportSheet open={exporting} pieces={everything} shape={shape} onClose={() => setExporting(false)} />
      <ReserveSheet
        key={reserving?.id ?? 'none'}
        piece={reserving}
        plannedLength={q.length ?? null}
        onClose={() => setReserving(null)}
      />
    </div>
  )
}
