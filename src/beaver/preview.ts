// A link's title, words and picture, read by the `link` function. Without it a link card still works,
// it just shows the site's name.
import { supabase } from '../lib/supabase'
import { putPic } from './files'
import { googleOf } from './links'
import type { Store } from './store'

export async function preview(store: Store, id: string) {
  const url = String(store.things.get(id)?.f.url ?? '')
  if (!url || googleOf(url) || !store.canEdit) return
  const { data } = await supabase.functions.invoke('link', { body: { url } }).catch(() => ({ data: null }))
  const now = store.things.get(id)?.f
  // Changed or deleted meanwhile
  if (!data || data.error || !now || now.gone === true || now.url !== url) return
  store.change([{ id, kind: 'link', f: { ...(!now.title && data.title && { title: String(data.title) }), about: String(data.about ?? '') || null } }], true)
  if (typeof data.image !== 'string' || !/^data:image\//.test(data.image)) return
  try {
    const [head, body] = data.image.split(',')
    await putPic(store, id, new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], { type: /^data:([^;]+)/.exec(head)![1] }))
  } catch {
    // The card is fine without it
  }
}
