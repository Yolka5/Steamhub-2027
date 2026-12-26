import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { hasShelfSolid, shelfSolid } from '../lib/solid/shelfSolid'
import { SolidView } from './Solid'
import { CotsSolid } from './CotsItem'
import { CotsRow } from './CotsSearch'
import { CountField } from './CountField'
import { Select } from './Select'
import { ShelfRender } from './ShelfRender'
import { LoadError, Sheet, useBusy, useToast } from './ui'
import { useAuth, useWho } from '../lib/auth'
import { COTS_COLS, type CotsItem } from '../lib/cots'
import { addCotsToShelf, inch, kindLabel, kindOfCots, SHELF_KINDS, shelfChange, specsOf, specsText, useShelf, type ShelfItem, type ShelfKind, type Specs } from '../lib/shelf'
import { deleteLater } from '../lib/later'
import { supabase } from '../lib/supabase'
import { askToBuyOnce } from '../lib/wish'
import { count } from '../lib/words'
import { Indicator } from './Indicator'
import { currentLang, languageOf } from '../lib/i18n'

// Stock's COTS shelf: wheels, belts, pulleys, sprockets, pinions, motors, MAXPlanetary, counted.
// Everything on it is picked from the vendors' catalog with chips (no typing), or is a 3D printed
// pulley picked the same way. + and − change a count at once; Got it on a bought part takes from here.

export function ShelfStock() {
  const { items, setItems, loading, error, reload } = useShelf()
  const who = useWho()
  const toast = useToast()
  const [kind, setKind] = useState<ShelfKind | ''>('')
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<ShelfItem | null>(null)

  const kinds = SHELF_KINDS.filter((k) => items.some((i) => i.kind === k.key))
  const [find, setFind] = useState('')
  // Every word has to be somewhere in it: "36t htd" finds the 36 tooth HTD pulleys.
  const words = find.toLowerCase().split(/\s+/).filter(Boolean)
  const list = items.filter((i) => {
    if (kind && i.kind !== kind) return false
    const text = `${i.name} ${kindLabel(i.kind)} ${specsText(i.kind, i.specs)} ${i.notes ?? ''}`.toLowerCase()
    return words.every((w) => text.includes(w))
  })
  const buy = async (s: ShelfItem) => {
    if (who) toast((await askToBuyOnce({ item: s.name, qty: Math.max(1, s.min_qty * 2 - s.qty), cots_key: s.cots_key }, who)).said)
  }
  const low = list.filter((i) => i.min_qty > 0 && i.qty <= i.min_qty).length

  // Counts from the latest tap, so quick taps add up.
  const latest = useRef(items)
  latest.current = items
  const bump = async (s: ShelfItem, d: number) => {
    if (!who) return
    const cur = latest.current.find((x) => x.id === s.id)?.qty ?? s.qty
    if (cur + d < 0) return
    latest.current = latest.current.map((x) => (x.id === s.id ? { ...x, qty: cur + d } : x))
    setItems(latest.current)
    const err = await shelfChange(s.id, d)
    if (err) {
      toast(err)
      reload()
    }
  }

  return (
    <section className="shelf">
      <div className="bearings__head">
        <p className="soft">{loading ? 'Loading the shelf' : !items.length ? '' : `${list.length} ${list.length === 1 ? 'kind' : 'kinds'}, ${count(list.reduce((s, i) => s + i.qty, 0), 'piece')}${low ? `, ${low} low` : ''}.`}</p>
        <button type="button" className="q-btn q-btn--main" onClick={() => setAdding(true)}>
          Add to the shelf
        </button>
      </div>
      {kinds.length > 1 && (
        <div className="picks shelf__kinds" role="radiogroup" aria-label="Kind">
          <Indicator />
          <button type="button" role="radio" className="pick" aria-checked={!kind} onClick={() => setKind('')}>
            All
          </button>
          {kinds.map((k) => (
            <button key={k.key} type="button" role="radio" className="pick" aria-checked={kind === k.key} onClick={() => setKind(k.key)}>
              {k.label}
            </button>
          ))}
        </div>
      )}
      {items.length > 0 && (
        <input className="field shelf__find" type="search" placeholder="Search the shelf" aria-label="Search the shelf" value={find} onChange={(e) => setFind(e.target.value)} />
      )}
      {items.length > 0 && !list.length && <p className="empty">Nothing on the shelf like that.</p>}
      {error && !items.length && <LoadError onRetry={reload} />}
      {!loading && !items.length && !error && <p className="empty">Nothing on the shelf yet. Add wheels, belts, pulleys and motors as you count them.</p>}
      <ul className="rows">
        {list.map((s) => {
          const isLow = s.min_qty > 0 && s.qty <= s.min_qty
          return (
            <li key={s.id} className="row plate-row bearing-row" data-low={isLow || undefined}>
              <button type="button" className="bearing-row__render" aria-label={`Open ${s.name}`} onClick={() => setOpen(s)}>
                <ShelfRender kind={s.kind} specs={s.specs} />
              </button>
              <button type="button" className="plate-row__size shelf-row__name" onClick={() => setOpen(s)}>
                <strong>
                  {s.name}
                  {s.printed && <span className="tag">3D printed</span>}
                  {isLow && <span className="tag bearing-row__low">Low</span>}
                </strong>
                <span className="soft small num">{[kindLabel(s.kind), specsText(s.kind, s.specs)].filter(Boolean).join(' · ')}</span>
              </button>
              <span className="row__end bearing-row__end">
                {isLow && (
                  <button type="button" className="q-btn q-btn--small" onClick={() => buy(s)}>
                    Ask to buy
                  </button>
                )}
                <span className="mill-qty">
                  <button type="button" className="q-btn q-btn--small" aria-label={`One less ${s.name}`} onClick={() => bump(s, -1)}>
                    −
                  </button>
                  <CountField value={s.qty} label={`How many ${s.name}`} onChange={(n) => bump(s, n - s.qty)} />
                  <button type="button" className="q-btn q-btn--small" aria-label={`One more ${s.name}`} onClick={() => bump(s, 1)}>
                    +
                  </button>
                </span>
              </span>
            </li>
          )
        })}
      </ul>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add to the shelf">
        {adding && (
          <ShelfAdd
            start={kind || 'wheel'}
            onDone={() => {
              setAdding(false)
              reload()
            }}
          />
        )}
      </Sheet>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''}>
        {open && <ShelfDetails item={open} onDone={() => { setOpen(null); reload() }} />}
      </Sheet>
    </section>
  )
}

// ---------- One item ----------

function ShelfDetails({ item, onDone }: { item: ShelfItem; onDone: () => void }) {
  const toast = useToast()
  const { isAdmin } = useAuth()
  const [min, setMin] = useState(item.min_qty)
  const [moves, setMoves] = useState<{ delta: number; reason: string; by_name: string | null; at: string; subsystem: { number: number; name: string } | null }[]>([])
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    supabase
      .from('shelf_moves')
      .select('delta, reason, by_name, at, subsystem:subsystems(number, name)')
      .eq('shelf_id', item.id)
      .order('at', { ascending: false })
      .limit(12)
      .then(({ data }) => setMoves((data as unknown as typeof moves) ?? []))
  }, [item.id])

  const saveMin = async (v: number) => {
    setMin(v)
    const { error } = await supabase.from('shelf_items').update({ min_qty: v }).eq('id', item.id)
    if (error) toast(error.message)
  }
  const remove = () => {
    if (!armed) return setArmed(true)
    const go = async () => ({ error: (await supabase.from('shelf_items').delete().eq('id', item.id)).error?.message })
    const undo = deleteLater([item.id], go, { failed: toast })
    toast('Removed from the shelf', { undo: () => toast(undo() ? `${item.name} is back` : 'It was already removed') })
    onDone()
  }
  const WHY: Record<string, string> = { count: 'Counted', took: 'Taken', returned: 'Put back', arrived: 'Arrived', added: 'Added' }

  return (
    <div className="form">
      <div className="shelf-big">
        <ShelfRender kind={item.kind} specs={item.specs} />
      </div>
      {hasShelfSolid(item.kind, item.specs, item.name) ? (
        <SolidView part={{ geometry_path: null, id: `${item.id}|${JSON.stringify(item.specs)}`, name: item.name, make: () => shelfSolid(item.kind, item.specs, item.name, item.printed) }} />
      ) : (
        item.cots_key && <CotsSolid item={{ key: item.cots_key, title: item.name, variant: null, vendor: '' }} />
      )}
      <p className="soft small num">{[kindLabel(item.kind), specsText(item.kind, item.specs)].filter(Boolean).join(' · ')}</p>
      {item.cots_key && (
        <p>
          <Link className="q-btn" to={`/catalog?item=${encodeURIComponent(item.cots_key)}`}>
            In the catalog
          </Link>
        </p>
      )}
      <div className="ctl">
        <span className="ctl__name">Low below</span>
        <span className="mill-qty">
          <button type="button" className="q-btn q-btn--small" aria-label="Lower" onClick={() => saveMin(Math.max(0, min - 1))}>
            −
          </button>
          <span className="num strong mill-qty__n">{min}</span>
          <button type="button" className="q-btn q-btn--small" aria-label="Higher" onClick={() => saveMin(min + 1)}>
            +
          </button>
        </span>
      </div>
      {moves.length > 0 && (
        <div>
          <h3 className="cots-item__h">Recent</h3>
          <ul className="shelf-moves">
            {moves.map((m, i) => (
              <li key={i} className="soft small num">
                {WHY[m.reason] ?? m.reason} {m.delta > 0 ? `+${m.delta}` : m.delta}
                {m.subsystem ? ` for ${m.subsystem.number} ${m.subsystem.name}` : ''}
                {m.by_name ? ` · ${m.by_name.split(' ')[0]}` : ''} · {new Date(m.at).toLocaleDateString(languageOf(currentLang()).locale)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {isAdmin && (
        <button type="button" className={`text-btn${armed ? ' text-btn--danger' : ''}`} onClick={remove}>
          {armed ? 'Remove it from the shelf' : 'Remove from the shelf'}
        </button>
      )}
    </div>
  )
}

// ---------- Adding: picked from the catalog with chips ----------

type Row = CotsItem & { norm: string | null; specs: Specs }
/** `show` is the chip's text and what a pick matches; `more` adds a hint that depends on other picks. */
type Dim = { key: keyof Specs; label: string; show: (v: string | number) => string; more?: (shown: string, picks: Partial<Record<keyof Specs, string>>) => string }

// A belt's length is teeth × pitch, so it shows once the belt type is picked.
const PITCH_MM: Record<string, number> = { 'HTD 5mm': 5, 'GT2 3mm': 3, 'GT2 2mm': 2, 'HTD 3mm': 3 }
const beltLength = (shown: string, picks: Partial<Record<keyof Specs, string>>) => {
  const mm = PITCH_MM[picks.pitch ?? '']
  return mm ? ` · ${parseInt(shown) * mm} mm` : ''
}
const DIMS: Record<ShelfKind, Dim[]> = {
  wheel: [
    { key: 'type', label: 'Type', show: String },
    { key: 'dia', label: 'Diameter', show: (v) => inch(Number(v)) },
    { key: 'color', label: 'Colour', show: String },
    { key: 'bore', label: 'Bore', show: String },
  ],
  belt: [
    { key: 'pitch', label: 'Belt', show: String },
    { key: 'width', label: 'Width', show: String },
    { key: 'teeth', label: 'Teeth', show: (v) => `${v}t`, more: beltLength },
  ],
  pulley: [
    { key: 'pitch', label: 'Belt', show: String },
    { key: 'width', label: 'Width', show: String },
    { key: 'teeth', label: 'Teeth', show: (v) => `${v}t` },
    { key: 'bore', label: 'Bore', show: String },
  ],
  sprocket: [
    { key: 'pitch', label: 'Chain', show: String },
    { key: 'teeth', label: 'Teeth', show: (v) => `${v}t` },
    { key: 'bore', label: 'Bore', show: String },
  ],
  pinion: [
    { key: 'bore', label: 'Motor shaft', show: String },
    { key: 'teeth', label: 'Teeth', show: (v) => `${v}t` },
  ],
  gear: [
    { key: 'teeth', label: 'Teeth', show: (v) => `${v}t` },
    { key: 'bore', label: 'Bore', show: String },
  ],
  motor: [{ key: 'motor', label: 'Motor', show: String }],
  maxplanetary: [{ key: 'ratio', label: 'Ratio', show: String }],
  other: [],
}
const CATS: Record<ShelfKind, string[]> = {
  wheel: ['wheels'],
  belt: ['belts'],
  pulley: ['pulleys'],
  sprocket: ['sprockets'],
  pinion: ['gears', 'motors'],
  gear: ['gears'],
  motor: ['motors'],
  maxplanetary: ['gearboxes', 'motors', 'other'],
  other: [],
}

function ShelfAdd({ start, onDone }: { start: ShelfKind; onDone: () => void }) {
  const who = useWho()
  const toast = useToast()
  const [kind, setKind] = useState<ShelfKind>(start === 'other' ? 'wheel' : start)
  const [rows, setRows] = useState<Row[] | null>(null)
  // Picks hold what the chip shows, so two sizes that read the same (1.6" and 1.625") are one chip.
  const [picks, setPicks] = useState<Partial<Record<keyof Specs, string>>>({})
  const [chosen, setChosen] = useState<Row | null>(null)
  const [printed, setPrinted] = useState(false)
  const [qty, setQty] = useState(1)
  const [busy, run] = useBusy()

  useEffect(() => {
    setRows(null)
    setPicks({})
    setChosen(null)
    setPrinted(false)
    let live = true
    ;(async () => {
      let q = supabase.from('cots_items').select(`${COTS_COLS}, norm`).is('hidden', null).is('gone_at', null).in('category', CATS[kind]).limit(2000)
      if (kind === 'maxplanetary') q = q.like('norm', '%maxplanetary%')
      if (kind === 'pinion') q = q.like('norm', '%pinion%')
      const { data } = await q
      if (!live) return
      const all = ((data ?? []) as (CotsItem & { norm: string | null })[])
        .filter((c) => kindOfCots(c) === kind)
        .map((c) => ({ ...c, specs: specsOf(c.norm ?? '', `${c.title} ${c.variant ?? ''}`) }))
      setRows(all)
    })()
    return () => {
      live = false
    }
  }, [kind])

  const dims = DIMS[kind]
  const label = (d: Dim, r: Row) => (r.specs[d.key] == null ? null : d.show(r.specs[d.key]!))
  const fits = (r: Row, except?: keyof Specs) => dims.every((d) => d.key === except || picks[d.key] == null || label(d, r) === picks[d.key])
  const shown = useMemo(() => (rows ?? []).filter((r) => fits(r)), [rows, picks]) // eslint-disable-line react-hooks/exhaustive-deps

  const add = () =>
    run(async () => {
      if (!who || !chosen) return
      const res = await addCotsToShelf(chosen, qty, who)
      if (res.error) return toast(res.error)
      toast(`On the shelf: ${qty} × ${chosen.sku ?? chosen.title}`)
      onDone()
    })

  if (chosen)
    return (
      <div className="form">
        <CotsRow item={chosen} />
        <div className="ctl">
          <span className="ctl__name">How many are on the shelf</span>
          <span className="mill-qty">
            <button type="button" className="q-btn q-btn--small" aria-label="One less" onClick={() => setQty(Math.max(0, qty - 1))}>
              −
            </button>
            <span className="num strong mill-qty__n">{qty}</span>
            <button type="button" className="q-btn q-btn--small" aria-label="One more" onClick={() => setQty(qty + 1)}>
              +
            </button>
          </span>
        </div>
        <button type="button" className="q-btn q-btn--main q-btn--wide" disabled={busy} onClick={add}>
          {busy ? 'Adding' : 'Put on the shelf'}
        </button>
        <button type="button" className="text-btn" onClick={() => setChosen(null)}>
          Pick another
        </button>
      </div>
    )

  return (
    <div className="form shelf-add">
      <div className="picks" role="radiogroup" aria-label="Kind">
        <Indicator />
        {SHELF_KINDS.filter((k) => k.key !== 'other').map((k) => (
          <button key={k.key} type="button" role="radio" className="pick" aria-checked={kind === k.key} onClick={() => setKind(k.key)}>
            {k.label}
          </button>
        ))}
      </div>
      {kind === 'pulley' && (
        <label className="check">
          <input type="checkbox" checked={printed} onChange={(e) => setPrinted(e.target.checked)} />
          3D printed (our own)
        </label>
      )}
      {printed ? (
        <PrintedPulley rows={rows ?? []} onDone={onDone} />
      ) : rows == null ? (
        <p className="soft">Loading the catalog</p>
      ) : (
        <>
          {dims.map((d) => {
            const raw = [...new Set((rows ?? []).filter((r) => fits(r, d.key)).map((r) => r.specs[d.key]).filter((v): v is string | number => v != null))].sort((a, b) =>
              typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true }),
            )
            const values = [...new Set(raw.map((v) => d.show(v)))]
            if (values.length < 2 && picks[d.key] == null) return null
            return (
              <div key={d.key} className="ctl">
                <span className="ctl__name">{d.label}</span>
                <div className="picks shelf-add__chips" role="radiogroup" aria-label={d.label}>
                  <Indicator />
                  {values.map((v) => (
                    <button key={v} type="button" role="radio" className="pick num" aria-checked={picks[d.key] === v} onClick={() => setPicks((p) => ({ ...p, [d.key]: p[d.key] === v ? undefined : v }))}>
                      {v}
                      {d.more?.(v, picks)}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
          <p className="soft small">{shown.length === 0 ? 'Nothing in the catalog fits all of these. Take one away.' : `${shown.length} ${shown.length === 1 ? 'fits' : 'fit'}${shown.length > 40 ? '. Pick more above to narrow it down.' : '.'}`}</p>
          <ul className="rows">
            {shown.slice(0, 40).map((r) => (
              <li key={r.key}>
                <CotsRow item={r} onClick={() => setChosen(r)} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

/** Our own printed pulleys: picked from the sizes the catalog's pulleys come in, never typed. */
function PrintedPulley({ rows, onDone }: { rows: Row[]; onDone: () => void }) {
  const who = useWho()
  const toast = useToast()
  const [busy, run] = useBusy()
  const opts = (k: keyof Specs) =>
    [...new Set(rows.map((r) => r.specs[k]).filter((v) => v != null))].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })).map((v) => ({ value: String(v), label: k === 'teeth' ? `${v}t` : String(v) }))
  const [pitch, setPitch] = useState('HTD 5mm')
  const [teeth, setTeeth] = useState('18')
  const [width, setWidth] = useState('9mm')
  const [bore, setBore] = useState('1/2" hex')
  const [qty, setQty] = useState(1)

  const save = () =>
    run(async () => {
      if (!who) return
      const specs: Specs = { pitch, teeth: Number(teeth), width, bore }
      const name = `3D printed ${teeth}t ${pitch} pulley, ${width}, ${bore}`
      const { data: have } = await supabase.from('shelf_items').select('id').eq('name', name).eq('printed', true).maybeSingle()
      let id = have?.id as string | undefined
      if (!id) {
        const { data, error } = await supabase.from('shelf_items').insert({ kind: 'pulley', name, specs, printed: true, updated_by: who.userId, updated_by_name: who.name }).select('id').single()
        if (error) return toast(error.message)
        id = data.id as string
      }
      if (qty > 0) {
        const err = await shelfChange(id, qty, 'added')
        if (err) return toast(err)
      }
      toast(`On the shelf: ${qty} × ${name}`)
      onDone()
    })

  return (
    <>
      <div className="dims">
        <label className="ctl">
          <span className="ctl__name">Belt</span>
          <Select value={pitch} onChange={setPitch} options={opts('pitch')} />
        </label>
        <label className="ctl">
          <span className="ctl__name">Teeth</span>
          <Select value={teeth} onChange={setTeeth} options={opts('teeth')} />
        </label>
      </div>
      <div className="dims">
        <label className="ctl">
          <span className="ctl__name">Width</span>
          <Select value={width} onChange={setWidth} options={opts('width')} />
        </label>
        <label className="ctl">
          <span className="ctl__name">Bore</span>
          <Select value={bore} onChange={setBore} options={opts('bore')} />
        </label>
      </div>
      <div className="ctl">
        <span className="ctl__name">How many are on the shelf</span>
        <span className="mill-qty">
          <button type="button" className="q-btn q-btn--small" aria-label="One less" onClick={() => setQty(Math.max(0, qty - 1))}>
            −
          </button>
          <span className="num strong mill-qty__n">{qty}</span>
          <button type="button" className="q-btn q-btn--small" aria-label="One more" onClick={() => setQty(qty + 1)}>
            +
          </button>
        </span>
      </div>
      <button type="button" className="q-btn q-btn--main q-btn--wide" disabled={busy} onClick={save}>
        {busy ? 'Adding' : 'Put on the shelf'}
      </button>
    </>
  )
}
