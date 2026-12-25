// Phone notifications. Two jobs:
//   { id }   called by the notify_push trigger for every new notification: sends it to every
//            phone its person turned notifications on for, once (notifications.pushed_at).
//   { key }  the app asks for the public VAPID key before subscribing. The key pair is made here
//            on first use and kept in Supabase Vault, so nobody has to handle keys by hand.
// A call to the pit (kind pit-call) is sent again every 4 seconds until it's answered, cleared, or
// five minutes passed: one notification is easy to miss in a loud hall. A run may only last 150 s,
// so before that it hands over to a new one: { id, again: <the pushed_at it wrote> }.
// Deployed with verify_jwt off: the trigger has no user token. Nothing here can be abused beyond
// re-checking a notification that was already sent (it's claimed once) or reading a public key.

import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import webpush from 'npm:web-push@3.6.7'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
/** A call to the pit: how often it rings, for how long, and when one run hands over to the next. */
const RING_EVERY = 4_000
const RING_FOR = 5 * 60_000
const HAND_OVER = 100_000
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function keys(): Promise<{ publicKey: string; privateKey: string }> {
  const { data } = await db.rpc('push_keys')
  if (data?.public && data?.private) return { publicKey: data.public, privateKey: data.private }
  const made = webpush.generateVAPIDKeys()
  // Two first calls at once: the database keeps whichever pair landed first, and both read it back.
  await db.rpc('push_keys_init', { pub: made.publicKey, priv: made.privateKey })
  const { data: again } = await db.rpc('push_keys')
  return { publicKey: again.public, privateKey: again.private }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const started = Date.now()
  let body: { id?: number; key?: boolean; again?: string }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Send JSON' }, 400)
  }

  if (body.key) return json({ key: (await keys()).publicKey })

  if (!body.id) return json({ error: 'No notification id' }, 400)
  // Claim it: only a fresh, unsent notification goes out. The next run of a call claims what the last one wrote.
  const claim = db
    .from('notifications')
    .update({ pushed_at: new Date().toISOString() })
    .eq('id', body.id)
    .gt('created_at', new Date(Date.now() - 10 * 60_000).toISOString())
  const { data: note } = await (body.again ? claim.eq('pushed_at', body.again).eq('kind', 'pit-call').is('read_at', null) : claim.is('pushed_at', null))
    .select('id, user_id, kind, text, link, created_at, pushed_at')
    .maybeSingle()
  if (!note) return json({ sent: 0 })

  const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', note.user_id)
  if (!subs?.length) return json({ sent: 0 })

  const k = await keys()
  webpush.setVapidDetails('https://steamhub1577.com', k.publicKey, k.privateKey)
  const { count } = await db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', note.user_id).is('read_at', null)
  const isCall = note.kind === 'pit-call'
  const payload = () =>
    JSON.stringify({
      title: isCall ? 'Come to the pit' : 'Steamhub',
      body: note.text,
      url: note.link ?? '/notifications',
      // A new tag each time: the same one would swap the old notification without a sound.
      tag: isCall ? `${note.kind}-${note.id}-${Date.now()}` : `${note.kind}-${note.id}`,
      badge: count ?? 0,
      ...(isCall ? { call: note.id } : {}),
    })

  const send = async () => {
    let sent = 0
    await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload(), { TTL: isCall ? 60 : 60 * 60 * 24, urgency: 'high' })
        sent++
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        // The phone unsubscribed or the browser was reset: forget it.
        if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('id', s.id)
        else console.error('push failed', code, (e as Error).message)
      }
    }),
    )
    return sent
  }

  /** Read (answering does that), or the caller cleared it. */
  const over = async () => {
    const { data: n } = await db.from('notifications').select('read_at').eq('id', note.id).maybeSingle()
    if (!n || n.read_at) return true
    const call = /[?&]call=([0-9a-f-]{36})/.exec(note.link ?? '')?.[1]
    if (!call) return false
    const { data: c } = await db.from('pit_calls').select('done').eq('id', call).maybeSingle()
    return !!c?.done
  }

  const sent = await send()
  if (isCall)
    EdgeRuntime.waitUntil(
      (async () => {
        while (Date.now() - Date.parse(note.created_at) < RING_FOR) {
          await new Promise((r) => setTimeout(r, RING_EVERY))
          if (await over()) return
          if (Date.now() - started > HAND_OVER) {
            await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-push`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: note.id, again: note.pushed_at }) })
            return
          }
          await send()
        }
      })(),
    )
  return json({ sent })
})
