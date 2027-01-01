import { useEffect, useMemo, useState } from 'react'
import { StockTags } from './CotsSearch'
import { Icon } from './Icon'
import { Select } from './Select'
import { Sheet, useBusy, useToast } from './ui'
import { useAuth, useWho } from '../lib/auth'
import { catLabel, cotsImage, cotsName, ils, usd, useUsdRate, type CotsItem } from '../lib/cots'
import { supabase } from '../lib/supabase'
import { addCotsToShelf, kindOfCots, shelfChange, specsOf } from '../lib/shelf'
import { catalogSolid } from '../lib/solid/catalogSolid'
import { hasShelfSolid, shelfSolid } from '../lib/solid/shelfSolid'
import { SolidView } from './Solid'
import { useRobots } from '../lib/useMfg'
import { Indicator } from './Indicator'

// One catalog item: picture, price in USD and NIS, the store link, and Add to the wishlist.

export function CotsItemSheet({ item, onClose, onChanged }: { item: CotsItem | null; onClose: () => void; onChanged?: (c: CotsItem) => void }) {
  return (
    <Sheet open={!!item} onClose={onClose} title={item ? cotsName(item) : ''}>
      {item && <CotsItemBody item={item} onDone={onClose} onChanged={onChanged} />}
    </Sheet>
  )
}

function CotsItemBody({ item, onDone, onChanged }: { item: CotsItem; onDone: () => void; onChanged?: (c: CotsItem) => void }) {
  const { rate } = useUsdRate()
  const { isAdmin } = useAuth()
  const toast = useToast()
  const [onList, setOnList] = useState<number | null>(null)
  const big = cotsImage(item.image, 480)

  useEffect(() => {
    supabase
      .from('wishlist')
      .select('qty')
      .eq('cots_key', item.key)
      .in('status', ['open', 'ordered'])
      .then(({ data }) => setOnList((data ?? []).reduce((s, r) => s + (r.qty as number), 0)))
  }, [item.key])

  const setHidden = async (hidden: string | null) => {
    const { error } = await supabase.from('cots_items').update({ hidden, hidden_by: hidden ? 'person' : null }).eq('key', item.key)
    if (error) return toast(error.message)
    toast(hidden ? 'Hidden from the catalog' : 'Shown in the catalog again')
    onChanged?.({ ...item, hidden })
  }

  return (
    <div className="cots-item">
      {big && (
        <div className="cots-item__pic">
          <img src={big} alt="" />
        </div>
      )}
      <CotsSolid item={item} />
      {item.price_usd == null ? (
        <p className="cots-item__price soft">No price listed</p>
      ) : (
        // Dollars as the store lists them; shekels beside, lighter, so the two don't read as one string.
        <p className="cots-item__price num">
          {item.price_from && <span className="cots-item__from">from</span>}
          <span>{usd(item.price_usd)}</span>
          {rate && <span className="cots-item__ils">{ils(item.price_usd * rate)}</span>}
        </p>
      )}
      <p className="soft small">
        {[item.vendor, item.sku, catLabel(item.category)].filter(Boolean).join(' · ')}
        <StockTags item={item} />
      </p>
      {!item.gone_at && item.available !== null && (
        <p className="soft small">
          Stock at {item.vendor}, read {new Date(item.seen_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
        </p>
      )}
      {item.url && (
        <p>
          <a className="q-btn" href={item.url} target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={18} /> Open at {item.vendor}
          </a>
        </p>
      )}
      {!!onList && <p className="soft small">Already on the wishlist: {onList} waiting.</p>}
      {kindOfCots(item) !== 'other' && <ShelfCount item={item} />}

      <h3 className="cots-item__h">Add to the wishlist</h3>
      <AddCotsWish item={item} onDone={onDone} />

      {isAdmin && (
        <p className="cots-item__admin">
          {item.hidden ? (
            <button type="button" className="text-btn" onClick={() => setHidden(null)}>
              Hidden ({item.hidden}). Show it again
            </button>
          ) : (
            <button type="button" className="text-btn" onClick={() => setHidden('not for us')}>
              Hide from the catalog
            </button>
          )}
        </p>
      )}
    </div>
  )
}

/** In 3D, when its name says enough: a wheel's size, a belt's teeth, a tube's sides. */
export function CotsSolid({ item }: { item: Pick<CotsItem, 'key' | 'title' | 'variant' | 'vendor'> & { norm?: string | null; category?: string | null } }) {
  const [row, setRow] = useState<{ norm: string | null; category: string | null } | null>(item.norm !== undefined && item.category !== undefined ? { norm: item.norm, category: item.category } : null)
  useEffect(() => {
    if (item.norm !== undefined && item.category !== undefined) return
    let stop = false
    supabase
      .from('cots_items')
      .select('norm, category')
      .eq('key', item.key)
      .maybeSingle()
      .then(({ data }) => !stop && data && setRow(data as { norm: string | null; category: string | null }))
    return () => {
      stop = true
    }
  }, [item.key, item.norm, item.category])
  const make = useMemo(() => {
    if (!row?.norm) return null
    const { norm, category } = row
    const kind = kindOfCots({ category: category ?? '', norm, title: item.title })
    const specs = specsOf(norm, `${item.title} ${item.variant ?? ''}`)
    return hasShelfSolid(kind, specs, norm) ? () => shelfSolid(kind, specs, norm) : catalogSolid(category ?? '', norm, item.vendor)
  }, [row, item.title, item.variant, item.vendor])
  if (!make) return null
  return (
    <figure className="cots-item__solid">
      <SolidView part={{ geometry_path: null, id: `${item.key}|${row!.norm}`, name: item.title, make }} />
      <figcaption className="soft small">Built from the sizes in its name. Color and small details can differ, and long stock is drawn shorter.</figcaption>
    </figure>
  )
}

/** How many the team has of this item on the COTS shelf, counted here with − and +. */
function ShelfCount({ item }: { item: CotsItem }) {
  const who = useWho()
  const toast = useToast()
  const [row, setRow] = useState<{ id: string; qty: number } | null | undefined>(undefined)
  const [busy, run] = useBusy()
  useEffect(() => {
    supabase
      .from('shelf_items')
      .select('id, qty')
      .eq('cots_key', item.key)
      .maybeSingle()
      .then(({ data }) => setRow((data as { id: string; qty: number } | null) ?? null))
  }, [item.key])
  if (row === undefined) return null
  const put = () =>
    run(async () => {
      if (!who) return
      const res = await addCotsToShelf(item, 1, who)
      if (res.error) return toast(res.error)
      setRow({ id: res.id!, qty: 1 })
      toast('On the COTS shelf in Stock')
    })
  const bump = async (d: number) => {
    if (!row || row.qty + d < 0) return
    setRow({ ...row, qty: row.qty + d })
    const err = await shelfChange(row.id, d)
    if (err) toast(err)
  }
  return row ? (
    <div className="ctl cots-item__shelf">
      <span className="ctl__name">On the shelf</span>
      <span className="mill-qty">
        <button type="button" className="q-btn q-btn--small" aria-label="One less" onClick={() => bump(-1)}>
          −
        </button>
        <span className="num strong mill-qty__n" data-zero={row.qty === 0 || undefined}>
          {row.qty}
        </span>
        <button type="button" className="q-btn q-btn--small" aria-label="One more" onClick={() => bump(1)}>
          +
        </button>
      </span>
    </div>
  ) : (
    <p>
      <button type="button" className="q-btn" disabled={busy} onClick={put}>
        We have one: add to the shelf
      </button>
    </p>
  )
}

export type WishPriority = 'urgent' | 'normal' | 'low'
export const PRIORITIES: { key: WishPriority; label: string }[] = [
  { key: 'urgent', label: 'Urgent' },
  { key: 'normal', label: 'Normal' },
  { key: 'low', label: 'Can wait' },
]

/** Subsystems of robots still in use, named "21 Intake (Woodbot)" when there's more than one robot. */
export function useSubOptions() {
  const { robots, subs } = useRobots()
  const live = robots.filter((r) => !r.archived)
  const name = (id: string | null) => {
    const s = subs.find((x) => x.id === id)
    if (!s) return ''
    const r = robots.find((x) => x.id === s.robot_id)
    return `${s.number} ${s.name}${r && live.length > 1 ? ` (${r.name})` : ''}`
  }
  const options = subs.filter((s) => live.some((r) => r.id === s.robot_id)).map((s) => ({ value: s.id, label: name(s.id) }))
  return { options, name }
}

export function AddCotsWish({ item, onDone }: { item: CotsItem; onDone: () => void }) {
  const who = useWho()
  const toast = useToast()
  const { options } = useSubOptions()
  const [qty, setQty] = useState('1')
  const [sub, setSub] = useState('')
  const [priority, setPriority] = useState<WishPriority>('normal')
  const [neededBy, setNeededBy] = useState('')
  const [busy, run] = useBusy()

  const save = () =>
    run(async () => {
      const { error } = await supabase.from('wishlist').insert({
        item: cotsName(item),
        qty: Math.max(1, Math.round(Number(qty)) || 1),
        vendor: item.vendor,
        link: item.url,
        price: item.price_usd,
        sku: item.sku,
        image: item.image,
        cots_key: item.key,
        subsystem_id: sub || null,
        priority,
        needed_by: neededBy || null,
        asked_by: who?.userId,
        asked_by_name: who?.name,
      })
      if (error) return toast(error.message)
      toast('Added to the wishlist')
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
      <div className="dims">
        <label className="ctl">
          <span className="ctl__name">Qty</span>
          <input className="field num" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
        <label className="ctl">
          <span className="ctl__name">Needed by</span>
          <input className="field num" type="date" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
        </label>
      </div>
      <label className="ctl">
        <span className="ctl__name">For which subsystem</span>
        <Select value={sub} onChange={setSub} options={[{ value: '', label: 'General' }, ...options]} />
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
      <button type="submit" className="q-btn q-btn--main q-btn--wide" disabled={busy}>
        {busy ? 'Adding' : 'Add to the wishlist'}
      </button>
    </form>
  )
}
