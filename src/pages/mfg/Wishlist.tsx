import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PartThumb } from '../../components/PartThumb'
import type { OpenPart } from '../../components/Solid'
import { copyText } from '../../lib/copy'
import { CotsRow, CotsSearch } from '../../components/CotsSearch'
import { AddCotsWish, PRIORITIES, type WishPriority } from '../../components/CotsItem'
import { Icon } from '../../components/Icon'
import { MfgTabs } from '../../components/mfg'
import { Select } from '../../components/Select'
import { LoadError, Sheet, useBusy, useToast } from '../../components/ui'
import { useWho } from '../../lib/auth'
import { cotsImage, getCots, ils, usd, useUsdRate, type CotsItem } from '../../lib/cots'
import { ago, logPart, saveFile } from '../../lib/mfg'
import { addCotsToShelf, kindOfCots, shelfChange } from '../../lib/shelf'
import { deleteLater, staying, useLeaving } from '../../lib/later'
import { supabase } from '../../lib/supabase'
import { useRobots } from '../../lib/useMfg'
import { useReloadOnReturn } from '../../lib/useReturn'
import { count } from '../../lib/words'
import { Indicator } from '../../components/Indicator'
import { inEnglish } from '../../lib/i18n'

// The buy list. Bought parts marked Missing land here on their own; anyone can add from the catalog
// or by hand. Open → Ordered → Arrived: Arrived puts it on the COTS shelf, or marks the waiting
// bought part got. Uri starts a new Google Sheet each time: Copy pastes straight into it.

type WishStatus = 'open' | 'ordered' | 'bought'
interface Wish {
  id: string
  item: string
  qty: number
  vendor: string | null
  link: string | null
  price: number | null
  sku: string | null
  image: string | null
  cots_key: string | null
  priority: WishPriority
  needed_by: string | null
  subsystem_id: string | null
  part_id: string | null
  asked_by_name: string | null
  status: WishStatus
  /** How many of qty arrived so far, while the rest is still on the way. */
  got_qty?: number
  created_at: string
  ordered_at: string | null
  arrived_at: string | null
}

const TABS: { key: WishStatus; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: 'ordered', label: 'Ordered' },
  { key: 'bought', label: 'Arrived' },
]
const PRI_ORDER: Record<WishPriority, number> = { urgent: 0, normal: 1, low: 2 }
const today = () => new Date().toISOString().slice(0, 10)
const dayText = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

export default function Wishlist() {
  const [all, setList] = useState<Wish[]>([])
  const leaving = useLeaving()
  const list = useMemo(() => staying(all, leaving), [all, leaving])
  const [find, setFind] = useState('')
  // Ticked lines, for one order with many things in it.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [some, setSome] = useState<Wish | null>(null)
  const [busy, run] = useBusy()
  const [loading, setLoading] = useState(true)
  const { robots, subs } = useRobots()
  const { rate } = useUsdRate()
  const toast = useToast()
  const who = useWho()
  const [params, setParams] = useSearchParams()
  const show: WishStatus = params.get('show') === 'ordered' ? 'ordered' : params.get('show') === 'bought' ? 'bought' : 'open'
  const by = params.get('by') === 'sub' ? 'sub' : 'vendor'
  const [adding, setAdding] = useState(false)
  const [addingAll, setAddingAll] = useState(false)
  const [editing, setEditing] = useState<Wish | null>(null)

  // Lines that came from a part and have no store picture show the part itself
  const [shapes, setShapes] = useState<ReadonlyMap<string, OpenPart>>(new Map())
  const wanted = useMemo(() => [...new Set(list.filter((w) => w.part_id && !w.image).map((w) => w.part_id!))].sort().join(), [list])
  useEffect(() => {
    if (!wanted) return
    let live = true
    supabase
      .from('parts')
      .select('id, part_no, name, shown_name, cls, size, qty, machine, material, geometry_path')
      .in('id', wanted.split(',').slice(0, 200))
      .not('geometry_path', 'is', null)
      .then(({ data }) => live && data && setShapes(new Map(data.map((p) => [p.id as string, p as OpenPart]))))
    return () => {
      live = false
    }
  }, [wanted])

  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('wishlist').select('*').order('created_at', { ascending: false })
    if (data) setList(data as Wish[])
    setError(error?.message ?? null)
    setLoading(false)
  }, [])
  useReloadOnReturn(reload)
  useEffect(() => {
    reload()
    const channel = supabase
      .channel('wishlist')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wishlist' }, () => reload())
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [reload])

  const liveSubs = subs.filter((s) => robots.some((r) => r.id === s.robot_id && !r.archived))
  const subName = useCallback(
    (id: string | null) => {
      const s = subs.find((x) => x.id === id)
      if (!s) return ''
      const r = robots.find((x) => x.id === s.robot_id)
      return `${s.number} ${s.name}${r && robots.filter((x) => !x.archived).length > 1 ? ` (${r.name})` : ''}`
    },
    [subs, robots],
  )

  const counts = Object.fromEntries(TABS.map((t) => [t.key, list.filter((w) => w.status === t.key).length])) as Record<WishStatus, number>
  // Urgent first, then the soonest needed, then the newest. Arrived: latest first.
  const shown = useMemo(() => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean)
    const hit = (w: Wish) => {
      const text = [w.item, w.sku, w.vendor, subName(w.subsystem_id), w.asked_by_name].join(' ').toLowerCase()
      return words.every((x) => text.includes(x))
    }
    return (
      list
        .filter((w) => w.status === show && hit(w))
        .sort((a, b) =>
          show === 'bought'
            ? (b.arrived_at ?? b.created_at).localeCompare(a.arrived_at ?? a.created_at)
            : PRI_ORDER[a.priority] - PRI_ORDER[b.priority] || (a.needed_by ?? '9999').localeCompare(b.needed_by ?? '9999') || b.created_at.localeCompare(a.created_at),
        )
    )
  }, [list, show, find, subName])
  // Only what's on screen counts as ticked, so nothing hidden moves with the rest.
  const picked = shown.filter((w) => ticked.has(w.id))
  const tick = (ids: string[], on: boolean) =>
    setTicked((s) => {
      const next = new Set(s)
      for (const id of ids) if (on) next.add(id)
      else next.delete(id)
      return next
    })
  const groups = useMemo(() => {
    const m = new Map<string, Wish[]>()
    for (const w of shown) {
      const k = by === 'sub' ? subName(w.subsystem_id) || 'General' : w.vendor || 'No vendor'
      m.set(k, [...(m.get(k) ?? []), w])
    }
    return [...m.entries()].sort((a, b) => sumOf(b[1]) - sumOf(a[1]))
  }, [shown, by, subName])

  const totalText = (ws: Wish[]) => {
    const t = sumOf(ws)
    const unpriced = ws.filter((w) => w.price == null).length
    if (!t) return unpriced ? 'no prices' : ''
    return `${usd(t)}${rate ? ` · ${ils(t * rate)}` : ''}${unpriced ? `, ${unpriced} without a price` : ''}`
  }

  // ---------- Export: the tab shown, with SKU and both prices ----------
  const COLUMNS = ['Item', 'SKU', 'Qty', 'Vendor', 'Link', 'Price each ($)', 'Price each (₪)', 'Total ($)', 'Total (₪)', 'Priority', 'Needed by', 'Subsystem', 'Asked by']
  const rows = shown.map((w) => [
    w.item,
    w.sku ?? '',
    String(w.qty),
    w.vendor ?? '',
    w.link ?? '',
    w.price != null ? w.price.toFixed(2) : '',
    w.price != null && rate ? String(Math.round(w.price * rate)) : '',
    w.price != null ? (w.price * w.qty).toFixed(2) : '',
    w.price != null && rate ? String(Math.round(w.price * w.qty * rate)) : '',
    inEnglish(() => PRIORITIES.find((p) => p.key === w.priority)?.label ?? ''),
    w.needed_by ?? '',
    subName(w.subsystem_id),
    w.asked_by_name ?? '',
  ])
  const tabWord = TABS.find((t) => t.key === show)!.label.toLowerCase()
  const copy = async () => {
    if (!rows.length) return toast(`Nothing ${tabWord} to copy`)
    // Tabs between cells and no quotes: Google Sheets splits it into columns on paste.
    const clean = (c: string) => c.replace(/[\t\n\r]+/g, ' ')
    const ok = await copyText([COLUMNS, ...rows].map((r) => r.map(clean).join('\t')).join('\n'))
    toast(ok ? `Copied ${count(rows.length, 'item')}. Paste into the first cell of a new sheet.` : "This device didn't allow copying. Use CSV instead.")
  }
  const csv = () => {
    if (!rows.length) return toast(`Nothing ${tabWord} to export`)
    const q = (c: string) => `"${c.replace(/"/g, '""')}"`
    // The BOM makes Excel read ₪ right.
    saveFile(`Wishlist ${show} ${today()}.csv`, '﻿' + [COLUMNS, ...rows].map((r) => r.map(q).join(',')).join('\r\n'), 'text/csv')
  }

  // ---------- Moving between Open, Ordered and Arrived ----------
  /** Saves the move and says what else it did (the shelf, the waiting part). */
  const put = async (w: Wish, status: WishStatus): Promise<{ error?: string; said: string }> => {
    if (!who) return { error: 'Sign in first', said: '' }
    // Not arrived after all: nothing of it did, so the count of what came starts over.
    const got = w.status === 'bought' || status === 'open' ? 0 : w.got_qty ?? 0
    const patch = status === 'bought' ? { status } : { status, got_qty: got }
    setList((cur) => cur.map((x) => (x.id === w.id ? { ...x, ...patch } : x)))
    const { error } = await supabase.from('wishlist').update(patch).eq('id', w.id)
    if (error) {
      reload()
      return { error: error.message, said: '' }
    }
    if (status === 'bought') return { said: await arrived(w, w.qty - (w.got_qty ?? 0), true, who) }
    if (w.status === 'bought' || (w.got_qty ?? 0) > got) {
      const back = await unarrive(w)
      return { said: back ? `Back to ${status}. Took ${back} off the shelf again.` : `Back to ${status}` }
    }
    return { said: status === 'ordered' ? 'Marked ordered' : 'Back to open' }
  }
  const move = (w: Wish, status: WishStatus) =>
    run(async () => {
      const res = await put(w, status)
      toast(res.error ?? res.said)
    })
  const moveAll = (status: WishStatus) =>
    run(async () => {
      const list = picked
      let ok = 0
      let why = ''
      for (const w of list) {
        const res = await put(w, status)
        if (res.error) why = res.error
        else ok++
      }
      setTicked(new Set())
      reload()
      toast(`${count(ok, 'item')} ${status === 'bought' ? 'arrived' : status === 'ordered' ? 'marked ordered' : 'back to open'}${why ? `, ${list.length - ok} not: ${why}` : ''}`)
    })
  /** Some of a line came: those go on the shelf, the line stays Ordered for the rest. */
  const partly = (w: Wish, n: number) =>
    run(async () => {
      if (!who) return
      setSome(null)
      const had = w.got_qty ?? 0
      if (had + n >= w.qty) return toast((await put(w, 'bought')).said)
      const { error } = await supabase.from('wishlist').update({ got_qty: had + n }).eq('id', w.id)
      if (error) return toast(error.message)
      setList((cur) => cur.map((x) => (x.id === w.id ? { ...x, got_qty: had + n } : x)))
      toast(`${await arrived(w, n, false, who)} ${w.qty - had - n} still on the way.`)
    })

  const remove = (ws: Wish[]) => {
    const ids = ws.map((w) => w.id)
    const go = async () => ({ error: (await supabase.from('wishlist').delete().in('id', ids)).error?.message })
    const undo = deleteLater(ids, go, { gone: () => setList((cur) => cur.filter((x) => !ids.includes(x.id))), failed: toast })
    setTicked(new Set())
    const what = ws.length === 1 ? ws[0].item : count(ws.length, 'item')
    toast(`${what} removed`, { undo: () => toast(undo() ? `${what} back on the list` : 'Already removed') })
  }

  return (
    <div className="page">
      <div className="page__head">
        <h1 className="page__title">Manufacturing</h1>
        <MfgTabs />
      </div>
      <div className="mfg-bar-head">
        <h2 className="section__title">Wishlist</h2>
        <div className="page__actions">
          <button type="button" className="q-btn" onClick={copy}>
            <Icon name="copy" size={18} /> Copy for Google Sheets
          </button>
          <button type="button" className="q-btn" onClick={csv}>
            <Icon name="download" size={18} /> CSV
          </button>
          <button type="button" className="q-btn" onClick={() => setAddingAll(true)}>
            Add all missing
          </button>
          <button type="button" className="q-btn q-btn--main" onClick={() => setAdding(true)}>
            Add item
          </button>
        </div>
      </div>
      <p className="soft small">Bought parts marked Missing land here on their own. Arrived puts things on the COTS shelf in Stock, or marks the part that was waiting got.</p>

      <div className="wish-bar">
        <div className="picks picks--seg" role="radiogroup" aria-label="Show">
          <Indicator />
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="radio"
              className="pick"
              aria-checked={show === t.key}
              onClick={() =>
                setParams(
                  (p) => {
                    const n = new URLSearchParams(p)
                    if (t.key === 'open') n.delete('show')
                    else n.set('show', t.key)
                    return n
                  },
                  { replace: true },
                )
              }
            >
              {t.label}
              {t.key !== 'bought' && <span className="num"> ({counts[t.key]})</span>}
            </button>
          ))}
        </div>
        <div className="picks picks--seg" role="radiogroup" aria-label="Group by">
          <Indicator />
          {(['vendor', 'sub'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              className="pick"
              aria-checked={by === k}
              onClick={() =>
                setParams(
                  (p) => {
                    const n = new URLSearchParams(p)
                    if (k === 'vendor') n.delete('by')
                    else n.set('by', k)
                    return n
                  },
                  { replace: true },
                )
              }
            >
              {k === 'vendor' ? 'By vendor' : 'By subsystem'}
            </button>
          ))}
        </div>
        <input className="field wish-bar__find" type="search" placeholder="Search the wishlist" aria-label="Search the wishlist" value={find} onChange={(e) => setFind(e.target.value)} />
        {shown.length > 0 && <span className="wish-bar__total num">{totalText(shown)}</span>}
      </div>

      {error && !list.length ? (
        <LoadError onRetry={reload} />
      ) : loading ? (
        <p className="soft">Loading</p>
      ) : shown.length === 0 ? (
        <p className="soft">
          {find.trim() ? 'Nothing here like that.' : show === 'open' ? 'Nothing missing. Mark a bought part Missing, or add an item from the catalog.' : show === 'ordered' ? 'Nothing ordered and waiting.' : 'Nothing arrived yet.'}
        </p>
      ) : (
        groups.map(([name, ws]) => (
          <section key={name} className="wish-group">
            <h3 className="wish-group__head">
              <label className="check wish-group__all">
                <input type="checkbox" checked={ws.every((w) => ticked.has(w.id))} onChange={(e) => tick(ws.map((w) => w.id), e.target.checked)} aria-label={`Tick all of ${name}`} />
                {name}
              </label>
              <span className="soft small num">
                {count(ws.length, 'item')}
                {totalText(ws) && ` · ${totalText(ws)}`}
              </span>
            </h3>
            <ul className="rows">
              {ws.map((w) => (
                <WishRow
                  key={w.id}
                  w={w}
                  part={shapes.get(w.part_id ?? '')}
                  rate={rate}
                  sub={by === 'sub' ? '' : subName(w.subsystem_id)}
                  ticked={ticked.has(w.id)}
                  onTick={(on) => tick([w.id], on)}
                  onMove={(s) => move(w, s)}
                  onSome={() => setSome(w)}
                  onEdit={() => setEditing(w)}
                  onRemove={() => remove([w])}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      {picked.length > 0 && (
        <div className="tbar" role="region" aria-label="Ticked items">
          <span className="tbar__count num">{busy ? 'Saving' : `${picked.length} ticked`}</span>
          {show === 'open' && (
            <button type="button" className="q-btn q-btn--main" onClick={() => moveAll('ordered')}>
              Ordered
            </button>
          )}
          {show === 'ordered' && (
            <button type="button" className="q-btn q-btn--main" onClick={() => moveAll('bought')}>
              Arrived
            </button>
          )}
          {show !== 'open' && (
            <button type="button" className="q-btn" onClick={() => moveAll(show === 'bought' ? 'ordered' : 'open')}>
              {show === 'bought' ? 'Not arrived' : 'Not ordered'}
            </button>
          )}
          <button type="button" className="q-btn" onClick={() => remove(picked)}>
            Remove
          </button>
          <button type="button" className="q-btn" onClick={() => setTicked(new Set())}>
            Clear
          </button>
        </div>
      )}
      <Sheet open={!!some} onClose={() => setSome(null)} title={some ? `How many arrived?` : ''}>
        {some && <SomeArrived w={some} onSave={(n) => partly(some, n)} />}
      </Sheet>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add to the wishlist">
        {adding && (
          <AddWish
            subs={liveSubs}
            subName={subName}
            onDone={() => {
              setAdding(false)
              reload()
            }}
          />
        )}
      </Sheet>
      <Sheet open={addingAll} onClose={() => setAddingAll(false)} title="Add everything missing">
        {addingAll && (
          <AddAllMissing
            subs={liveSubs}
            subName={subName}
            onDone={() => {
              setAddingAll(false)
              reload()
            }}
          />
        )}
      </Sheet>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.item ?? ''}>
        {editing && (
          <EditWish
            w={editing}
            subs={liveSubs}
            subName={subName}
            onDone={() => {
              setEditing(null)
              reload()
            }}
          />
        )}
      </Sheet>
    </div>
  )
}

const sumOf = (ws: Wish[]) => ws.reduce((s, w) => s + (w.price ?? 0) * w.qty, 0)

/** 2 of 4 came: type how many, the rest stays Ordered. */
function SomeArrived({ w, onSave }: { w: Wish; onSave: (n: number) => void }) {
  const toast = useToast()
  const left = w.qty - (w.got_qty ?? 0)
  const [n, setN] = useState(String(Math.max(1, left - 1)))
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        const v = Math.round(Number(n))
        if (!(v > 0)) return toast('Type how many came')
        if (v > left) return toast(`Only ${left} still on the way. If more came, change the quantity first.`)
        onSave(v)
      }}
    >
      <p className="soft">
        {w.item}: {left} still on the way{w.got_qty ? `, ${w.got_qty} already here` : ''}.
      </p>
      <label className="ctl">
        <span className="ctl__name">Arrived now</span>
        <input className="field field--big num" inputMode="numeric" data-autofocus value={n} onChange={(e) => setN(e.target.value)} />
      </label>
      <button type="submit" className="q-btn q-btn--main q-btn--wide">
        Save
      </button>
    </form>
  )
}

function WishRow({
  w,
  part,
  rate,
  sub,
  ticked,
  onTick,
  onMove,
  onSome,
  onEdit,
  onRemove,
}: {
  w: Wish
  part?: OpenPart
  rate: number | null
  sub: string
  ticked: boolean
  onTick: (on: boolean) => void
  onMove: (s: WishStatus) => void
  onSome: () => void
  onEdit: () => void
  onRemove: () => void
}) {
  const pic = cotsImage(w.image, 96)
  const late = w.status !== 'bought' && w.needed_by && w.needed_by < today()
  const when = w.status === 'bought' && w.arrived_at ? `arrived ${ago(w.arrived_at)}` : w.status === 'ordered' && w.ordered_at ? `ordered ${ago(w.ordered_at)}` : ago(w.created_at)
  return (
    <li className="row wish-row" data-priority={w.priority}>
      <label className="check wish-row__tick">
        <input type="checkbox" checked={ticked} onChange={(e) => onTick(e.target.checked)} aria-label={`Tick ${w.item}`} />
      </label>
      {pic ? <img className="wish-row__pic" src={pic} alt="" loading="lazy" /> : part ? <PartThumb part={part} /> : <span className="wish-row__pic" aria-hidden="true" />}
      <span className="row__main">
        <span className="strong">
          {w.part_id ? <Link to={`/manufacturing/p/${w.part_id}`}>{w.item}</Link> : w.cots_key ? <Link to={`/catalog?item=${encodeURIComponent(w.cots_key)}`}>{w.item}</Link> : w.item}
          {w.link && (
            <a className="wish-row__link" href={w.link} target="_blank" rel="noopener noreferrer" aria-label="Open the store page">
              <Icon name="external" size={16} />
            </a>
          )}
          {w.priority === 'urgent' && <span className="tag tag--bad">Urgent</span>}
          {w.priority === 'low' && <span className="tag">Can wait</span>}
          {w.needed_by && w.status !== 'bought' && <span className={`tag${late ? ' tag--bad' : ''}`}>{late ? 'Was needed' : 'Needed'} by {dayText(w.needed_by)}</span>}
        </span>
        <span className="soft small num">
          {[
            `×${w.qty}`,
            w.status !== 'bought' && w.got_qty ? `${w.got_qty} of ${w.qty} arrived` : null,
            w.sku,
            w.price != null ? `${usd(w.price)}${w.qty > 1 ? ' each' : ''}${rate ? ` · ${ils(w.price * w.qty * rate)}${w.qty > 1 ? ' all' : ''}` : ''}` : null,
            sub,
            w.asked_by_name,
            when,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
      <span className="row__end wish-row__btns">
        {w.status === 'open' && (
          <button type="button" className="q-btn q-btn--small" onClick={() => onMove('ordered')}>
            Ordered
          </button>
        )}
        {w.status === 'ordered' && (
          <>
            <button type="button" className="q-btn q-btn--small q-btn--main" onClick={() => onMove('bought')}>
              {w.got_qty ? 'Rest arrived' : 'Arrived'}
            </button>
            {w.qty - (w.got_qty ?? 0) > 1 && (
              <button type="button" className="q-btn q-btn--small" onClick={onSome}>
                Some arrived
              </button>
            )}
            <button type="button" className="text-btn small" onClick={() => onMove('open')}>
              Not ordered
            </button>
          </>
        )}
        {w.status === 'bought' && (
          <button type="button" className="q-btn q-btn--small" onClick={() => onMove('ordered')}>
            Not arrived
          </button>
        )}
        <button type="button" className="q-btn q-btn--small" onClick={onEdit} aria-label={`Change ${w.item}`}>
          Change
        </button>
        <button type="button" className="q-btn q-btn--small" onClick={onRemove}>
          Remove
        </button>
      </span>
    </li>
  )
}

// ---------- Arrived ----------

/**
 * `n` arrived: once all of a line is here, the part that was waiting is got; otherwise a shelf item
 * goes on the shelf. Says what happened.
 */
async function arrived(w: Wish, n: number, all: boolean, who: { userId: string; name: string }): Promise<string> {
  if (w.part_id) {
    if (!all) return `${n} arrived. The part waits for the rest.`
    const { data } = await supabase.from('parts').update({ status: 'done' }).eq('id', w.part_id).neq('status', 'done').select('id')
    if (data?.length) {
      await logPart(w.part_id, 'status_done', who, { from: 'wishlist arrived' })
      return 'Arrived. The part that was waiting is marked got.'
    }
    // The part was already got (it took what the shelf had): the rest goes to it too.
    return 'Arrived'
  }
  const came = all ? 'Arrived.' : `${n} arrived.`
  if (!w.cots_key) return all ? 'Arrived' : came
  const c = await getCots(w.cots_key)
  if (!c || kindOfCots(c) === 'other') return all ? 'Arrived' : came
  const res = await addCotsToShelf(c, 0, who)
  if (res.error || !res.id) return `Arrived, but it couldn't go on the shelf: ${res.error}`
  const err = await shelfChange(res.id, n, 'arrived', { wish: w.id })
  return err ? `Arrived, but the shelf count didn't change: ${err}` : `${came} ${n} on the COTS shelf in Stock.`
}

/** Arrived undone: take back what it put on the shelf. */
async function unarrive(w: Wish): Promise<number> {
  const { data } = await supabase.from('shelf_moves').select('shelf_id, delta').eq('wish_id', w.id).eq('reason', 'arrived')
  const per = new Map<string, number>()
  for (const m of (data ?? []) as { shelf_id: string; delta: number }[]) per.set(m.shelf_id, (per.get(m.shelf_id) ?? 0) + m.delta)
  // Earlier undos are logged as counts with the same wish: subtract them too.
  const { data: undone } = await supabase.from('shelf_moves').select('shelf_id, delta').eq('wish_id', w.id).eq('reason', 'count')
  for (const m of (undone ?? []) as { shelf_id: string; delta: number }[]) per.set(m.shelf_id, (per.get(m.shelf_id) ?? 0) + m.delta)
  let back = 0
  for (const [id, n] of per) {
    if (n <= 0) continue
    const { data: moved } = await supabase.rpc('shelf_change', { p_shelf: id, p_delta: -n, p_reason: 'count', p_wish: w.id })
    back += -Number(moved ?? 0)
  }
  return back
}

// ---------- Adding ----------

function AddWish({ subs, subName, onDone }: { subs: { id: string }[]; subName: (id: string | null) => string; onDone: () => void }) {
  const [picked, setPicked] = useState<CotsItem | null>(null)
  const [byHand, setByHand] = useState(false)

  if (picked)
    return (
      <div className="form">
        <CotsRow item={picked} />
        <AddCotsWish item={picked} onDone={onDone} />
        <button type="button" className="text-btn" onClick={() => setPicked(null)}>
          Pick another
        </button>
      </div>
    )
  if (byHand) return <AddByHand subs={subs} subName={subName} onDone={onDone} onBack={() => setByHand(false)} />
  return (
    <div className="form">
      <CotsSearch onPick={setPicked} autoFocus limit={30} />
      <button type="button" className="text-btn" onClick={() => setByHand(true)}>
        Not in the catalog? Write it by hand
      </button>
    </div>
  )
}

function WishFields({ priority, setPriority, neededBy, setNeededBy }: { priority: WishPriority; setPriority: (p: WishPriority) => void; neededBy: string; setNeededBy: (d: string) => void }) {
  return (
    <>
      <label className="ctl">
        <span className="ctl__name">Needed by</span>
        <input className="field num" type="date" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
      </label>
      <div className="ctl">
        <span className="ctl__name">Priority</span>
        <div className="picks picks--seg" role="radiogroup" aria-label="Priority">
          <Indicator />
          {PRIORITIES.map((p) => (
            <button key={p.key} type="button" role="radio" className="pick" aria-checked={priority === p.key} onClick={() => setPriority(p.key)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

function AddByHand({ subs, subName, onDone, onBack }: { subs: { id: string }[]; subName: (id: string | null) => string; onDone: () => void; onBack: () => void }) {
  const who = useWho()
  const toast = useToast()
  const [item, setItem] = useState('')
  const [qty, setQty] = useState('1')
  const [vendor, setVendor] = useState('')
  const [link, setLink] = useState('')
  const [price, setPrice] = useState('')
  const [sub, setSub] = useState('')
  const [priority, setPriority] = useState<WishPriority>('normal')
  const [neededBy, setNeededBy] = useState('')
  const [busy, run] = useBusy()

  const save = () =>
    run(async () => {
      if (!item.trim()) return toast('Write what to buy first')
      const { error } = await supabase.from('wishlist').insert({
        item: item.trim(),
        qty: Math.max(1, Number(qty) || 1),
        vendor: vendor.trim() || null,
        link: link.trim() || null,
        price: price ? Number(price.replace(',', '.')) || null : null,
        subsystem_id: sub || null,
        priority,
        needed_by: neededBy || null,
        asked_by: who?.userId,
        asked_by_name: who?.name,
      })
      if (error) return toast(error.message)
      toast('Added')
      onDone()
    })

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <label className="ctl">
        <span className="ctl__name">Item</span>
        <input className="field" data-autofocus value={item} onChange={(e) => setItem(e.target.value)} placeholder="Zip ties, 300 mm" />
      </label>
      <div className="dims">
        <label className="ctl">
          <span className="ctl__name">Qty</span>
          <input className="field num" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
        <label className="ctl">
          <span className="ctl__name">Price each ($)</span>
          <input className="field num" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
      </div>
      <label className="ctl">
        <span className="ctl__name">Vendor</span>
        <input className="field" value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="Amazon, a local shop" />
      </label>
      <label className="ctl">
        <span className="ctl__name">Link</span>
        <input className="field" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} />
      </label>
      <label className="ctl">
        <span className="ctl__name">For which subsystem</span>
        <Select value={sub} onChange={setSub} options={[{ value: '', label: 'General' }, ...subs.map((s) => ({ value: s.id, label: subName(s.id) }))]} />
      </label>
      <WishFields priority={priority} setPriority={setPriority} neededBy={neededBy} setNeededBy={setNeededBy} />
      <button type="submit" className="q-btn q-btn--main q-btn--wide" disabled={busy}>
        {busy ? 'Adding' : 'Add to the wishlist'}
      </button>
      <button type="button" className="text-btn" onClick={onBack}>
        Search the catalog instead
      </button>
    </form>
  )
}

/** Everything about a line. A new price or link stays on this line only, not in the catalog. */
function EditWish({ w, subs, subName, onDone }: { w: Wish; subs: { id: string }[]; subName: (id: string | null) => string; onDone: () => void }) {
  const toast = useToast()
  const [item, setItem] = useState(w.item)
  const [qty, setQty] = useState(String(w.qty))
  const [price, setPrice] = useState(w.price == null ? '' : String(w.price))
  const [vendor, setVendor] = useState(w.vendor ?? '')
  const [sku, setSku] = useState(w.sku ?? '')
  const [link, setLink] = useState(w.link ?? '')
  const [sub, setSub] = useState(w.subsystem_id ?? '')
  const [priority, setPriority] = useState<WishPriority>(w.priority)
  const [neededBy, setNeededBy] = useState(w.needed_by ?? '')
  const [busy, run] = useBusy()
  const save = () =>
    run(async () => {
      if (!item.trim()) return toast('Write what to buy first')
      const n = Math.max(1, Math.round(Number(qty)) || 1)
      if (n < (w.got_qty ?? 0)) return toast(`${w.got_qty} already arrived, so it can't be less than that`)
      const p = price.trim() ? Number(price.replace(',', '.').replace('$', '')) : null
      if (p != null && !(p >= 0)) return toast('The price has to be a number')
      const next = {
        item: item.trim(),
        // Already on the shelf: the count is changed there, so the two never disagree.
        ...(w.status === 'bought' ? {} : { qty: n }),
        price: p,
        vendor: vendor.trim() || null,
        sku: sku.trim() || null,
        link: link.trim() || null,
        subsystem_id: sub || null,
        priority,
        needed_by: neededBy || null,
      }
      const { error } = await supabase.from('wishlist').update(next).eq('id', w.id)
      if (error) return toast(error.message)
      const was = Object.fromEntries(Object.keys(next).map((k) => [k, w[k as keyof Wish]]))
      toast('Saved', {
        undo: async () => {
          const { error } = await supabase.from('wishlist').update(was).eq('id', w.id)
          toast(error?.message ?? 'Back as it was')
          onDone()
        },
      })
      onDone()
    })
  const subs2 = sub && !subs.some((s) => s.id === sub) ? [{ id: sub }, ...subs] : subs
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <label className="ctl">
        <span className="ctl__name">Item</span>
        <input className="field" value={item} onChange={(e) => setItem(e.target.value)} />
      </label>
      <div className="dims">
        {w.status !== 'bought' && (
          <label className="ctl">
            <span className="ctl__name">Qty</span>
            <input className="field num" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
        )}
        <label className="ctl">
          <span className="ctl__name">Price each ($)</span>
          <input className="field num" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
      </div>
      <div className="dims">
        <label className="ctl">
          <span className="ctl__name">Vendor</span>
          <input className="field" value={vendor} onChange={(e) => setVendor(e.target.value)} />
        </label>
        <label className="ctl">
          <span className="ctl__name">SKU</span>
          <input className="field num" value={sku} onChange={(e) => setSku(e.target.value)} />
        </label>
      </div>
      <label className="ctl">
        <span className="ctl__name">Link</span>
        <input className="field" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} />
      </label>
      <label className="ctl">
        <span className="ctl__name">For which subsystem</span>
        <Select value={sub} onChange={setSub} options={[{ value: '', label: 'General' }, ...subs2.map((s) => ({ value: s.id, label: subName(s.id) }))]} />
      </label>
      <WishFields priority={priority} setPriority={setPriority} neededBy={neededBy} setNeededBy={setNeededBy} />
      <button type="submit" className="q-btn q-btn--main q-btn--wide">
        {busy ? 'Saving' : 'Save'}
      </button>
    </form>
  )
}

// ---------- Everything missing from a subsystem, in one tap ----------

interface Missing {
  id: string
  name: string
  qty: number
  status: string
  cots_key: string | null
  have: number
  need: number
  item: CotsItem | null
}

function AddAllMissing({ subs, subName, onDone }: { subs: { id: string }[]; subName: (id: string | null) => string; onDone: () => void }) {
  const who = useWho()
  const toast = useToast()
  const [sub, setSub] = useState('')
  const [rows, setRows] = useState<Missing[] | null>(null)
  const [priority, setPriority] = useState<WishPriority>('normal')
  const [neededBy, setNeededBy] = useState('')
  const [busy, run] = useBusy()
  const { rate } = useUsdRate()

  useEffect(() => {
    if (!sub) return setRows(null)
    setRows(null)
    let live = true
    ;(async () => {
      const [{ data: parts }, { data: waiting }] = await Promise.all([
        supabase.from('parts').select('id, name, qty, status, cots_key').eq('subsystem_id', sub).eq('machine', 'Bought').in('status', ['todo', 'doing', 'missing']),
        supabase.from('wishlist').select('part_id').eq('subsystem_id', sub).in('status', ['open', 'ordered']),
      ])
      const asked = new Set(((waiting ?? []) as { part_id: string | null }[]).map((x) => x.part_id))
      const ps = ((parts ?? []) as Omit<Missing, 'have' | 'need' | 'item'>[]).filter((p) => !asked.has(p.id))
      const keys = [...new Set(ps.map((p) => p.cots_key).filter((k): k is string => !!k))]
      const [{ data: shelf }, { data: items }] = await Promise.all([
        keys.length ? supabase.from('shelf_items').select('cots_key, qty').in('cots_key', keys) : Promise.resolve({ data: [] }),
        keys.length ? supabase.from('cots_items').select('key, vendor, sku, title, variant, category, price_usd, price_from, image, url, available, discontinued, hidden, gone_at').in('key', keys) : Promise.resolve({ data: [] }),
      ])
      const have = new Map(((shelf ?? []) as { cots_key: string; qty: number }[]).map((s) => [s.cots_key, s.qty]))
      const byKey = new Map(((items ?? []) as CotsItem[]).map((c) => [c.key, c]))
      // The same catalog item on two parts shares the shelf: hand it out in order.
      const left = new Map(have)
      const out = ps.map((p) => {
        const h = p.cots_key ? left.get(p.cots_key) ?? 0 : 0
        const use = Math.min(h, p.qty)
        if (p.cots_key) left.set(p.cots_key, h - use)
        return { ...p, have: use, need: p.qty - use, item: p.cots_key ? byKey.get(p.cots_key) ?? null : null }
      })
      if (live) setRows(out)
    })()
    return () => {
      live = false
    }
  }, [sub])

  const todo = (rows ?? []).filter((r) => r.need > 0)
  const total = todo.reduce((s, r) => s + (r.item?.price_usd ?? 0) * r.need, 0)

  const add = () =>
    run(async () => {
      if (!who || !todo.length) return
      const { error } = await supabase.from('wishlist').insert(
        todo.map((r) => ({
          item: r.item ? (r.item.variant && !/default title/i.test(r.item.variant) ? `${r.item.title}, ${r.item.variant}` : r.item.title) : r.name,
          qty: r.need,
          vendor: r.item?.vendor ?? null,
          link: r.item?.url ?? null,
          price: r.item?.price_usd ?? null,
          sku: r.item?.sku ?? null,
          image: r.item?.image ?? null,
          cots_key: r.cots_key,
          subsystem_id: sub,
          part_id: r.id,
          priority,
          needed_by: neededBy || null,
          asked_by: who.userId,
          asked_by_name: who.name,
        })),
      )
      if (error) return toast(error.message)
      // On the wishlist means missing, as if each was marked Missing.
      const ids = todo.filter((r) => r.status === 'todo').map((r) => r.id)
      if (ids.length) {
        await supabase.from('parts').update({ status: 'missing' }).in('id', ids).eq('status', 'todo')
        await logPart(ids, 'status_missing', who, { from: 'wishlist add all' })
      }
      toast(`Added ${count(todo.length, 'item')} from ${subName(sub)}`)
      onDone()
    })

  return (
    <div className="form">
      <label className="ctl">
        <span className="ctl__name">Subsystem</span>
        <Select value={sub} onChange={setSub} options={[{ value: '', label: 'Pick one' }, ...subs.map((s) => ({ value: s.id, label: subName(s.id) }))]} />
      </label>
      {sub && rows == null && <p className="soft">Looking at its bought parts</p>}
      {rows && rows.length === 0 && <p className="soft">Every bought part there is got or already on the wishlist.</p>}
      {rows && rows.length > 0 && (
        <>
          <ul className="rows wish-missing">
            {rows.map((r) => (
              <li key={r.id} className="row" data-skip={r.need === 0 || undefined}>
                <span className="row__main">
                  <span className="strong">{r.item ? `${r.item.sku ?? ''} ${r.item.title}`.trim() : r.name}</span>
                  <span className="soft small num">
                    {r.need === 0
                      ? `All ${r.qty} on the shelf. Got it takes them.`
                      : [`×${r.need}`, r.have ? `${r.have} more on the shelf` : null, r.item?.price_usd != null ? usd(r.item.price_usd * r.need) : r.item ? null : 'not matched to the catalog'].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <WishFields priority={priority} setPriority={setPriority} neededBy={neededBy} setNeededBy={setNeededBy} />
          <button type="button" className="q-btn q-btn--main q-btn--wide" disabled={busy || !todo.length} onClick={add}>
            {busy ? 'Adding' : todo.length ? `Add ${count(todo.length, 'item')}${total ? `, ${usd(total)}${rate ? ` · ${ils(total * rate)}` : ''}` : ''}` : 'Nothing to add'}
          </button>
        </>
      )}
    </div>
  )
}
