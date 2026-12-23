import { supabase } from './supabase'

interface Ask {
  item: string
  /** How many are needed. A line that already asks for that many stays as it is. */
  qty: number
  subsystem_id?: string | null
  cots_key?: string | null
}

/**
 * "Ask to buy" from a stock list. The same thing asked for twice stays one line: an open line goes
 * up to what's needed now, and one that's already ordered is left alone. Says what happened.
 */
export async function askToBuyOnce(ask: Ask, who: { userId: string; name: string }): Promise<{ error?: string; said: string }> {
  const fail = (e: { message: string }) => ({ error: e.message, said: e.message })
  let q = supabase.from('wishlist').select('id, qty, got_qty, status').in('status', ['open', 'ordered']).is('part_id', null)
  q = ask.cots_key ? q.eq('cots_key', ask.cots_key) : q.eq('item', ask.item)
  q = ask.subsystem_id ? q.eq('subsystem_id', ask.subsystem_id) : q.is('subsystem_id', null)
  const { data, error } = await q
  if (error) return fail(error)
  const lines = (data ?? []) as { id: string; qty: number; got_qty: number; status: string }[]
  const coming = lines.reduce((n, l) => n + l.qty - (l.got_qty ?? 0), 0)
  if (coming >= ask.qty) return { said: `Already on the Wishlist: ${coming} × ${ask.item}${lines.every((l) => l.status === 'ordered') ? ', ordered' : ''}` }
  const open = lines.find((l) => l.status === 'open')
  if (open) {
    const qty = open.qty + ask.qty - coming
    const { error } = await supabase.from('wishlist').update({ qty }).eq('id', open.id)
    return error ? fail(error) : { said: `On the Wishlist, now ${qty} × ${ask.item}` }
  }
  const row: Record<string, unknown> = { item: ask.item, qty: ask.qty - coming, subsystem_id: ask.subsystem_id ?? null, asked_by: who.userId, asked_by_name: who.name }
  if (ask.cots_key) {
    // From the catalog: the line carries the store, the price and the picture, like Add item does.
    const { data: c } = await supabase.from('cots_items').select('vendor, url, price_usd, sku, image').eq('key', ask.cots_key).maybeSingle()
    Object.assign(row, { cots_key: ask.cots_key, vendor: c?.vendor ?? null, link: c?.url ?? null, price: c?.price_usd ?? null, sku: c?.sku ?? null, image: c?.image ?? null })
  }
  const { error: e2 } = await supabase.from('wishlist').insert(row)
  return e2 ? fail(e2) : { said: `On the Wishlist: ${row.qty} × ${ask.item}` }
}
