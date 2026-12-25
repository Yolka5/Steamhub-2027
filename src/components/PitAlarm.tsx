import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useBusy, useToast } from './ui'
import { useAuth } from '../lib/auth'
import { useNotifications } from '../lib/notifications'
import { hm } from '../lib/pit/model'
import { sirenOff, sirenOn, useDuty } from '../lib/pit/siren'
import { supabase } from '../lib/supabase'
import { blinkTorch } from '../lib/torch'

// Called to the pit: the whole screen, on any page, until they answer. It follows the notification,
// so the same row rings the locked phone (send-push) and this, and answering stops both.

const FRESH = 10 * 60_000
/** Rings by itself for this long. The screen stays until it's answered. */
const RING_MS = 5 * 60_000

export function PitAlarm() {
  const { notes, markRead, reload } = useNotifications()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const [busy, run] = useBusy()
  const [now, setNow] = useState(() => Date.now())
  const [quiet, setQuiet] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const box = useRef<HTMLDialogElement>(null)
  const note = pathname === '/pit/tv' ? undefined : notes.find((n) => n.kind === 'pit-call' && !n.read_at && now - Date.parse(n.created_at) < FRESH)
  const id = note?.id
  const call = note?.link ? new URLSearchParams(note.link.split('?')[1] ?? '').get('call') : null

  useEffect(() => {
    if (!id) return
    // A modal dialog, so it's above any sheet that's open.
    const el = box.current
    if (el && !el.open) {
      if (el.showModal) el.showModal()
      else el.setAttribute('open', '')
    }
    let over = false
    const ring = () => void sirenOn().then((ok) => (over ? sirenOff() : setQuiet(!ok)))
    const shake = () => navigator.vibrate?.([900, 100, 900, 100])
    ring()
    shake()
    const buzz = window.setInterval(shake, 2000)
    const enough = window.setTimeout(() => {
      window.clearInterval(buzz)
      document.removeEventListener('pointerdown', ring)
      sirenOff()
    }, RING_MS)
    // The screen stays lit while it rings
    let lit: WakeLockSentinel | undefined
    navigator.wakeLock?.request('screen').then((l) => (over ? void l.release() : (lit = l))).catch(() => {})
    const age = window.setInterval(() => setNow(Date.now()), 20_000)
    // A browser holds the sound back until the page is touched.
    document.addEventListener('pointerdown', ring)
    const dark = blinkTorch()
    return () => {
      over = true
      window.clearInterval(buzz)
      window.clearTimeout(enough)
      void lit?.release()
      sirenOff()
      window.clearInterval(age)
      document.removeEventListener('pointerdown', ring)
      dark()
      navigator.vibrate?.(0)
      closeShown()
    }
  }, [id])

  // On duty the phone may be locked in a pocket, where the live connection can drop: look every 5 seconds.
  const duty = useDuty()
  const { userId } = useAuth()
  useEffect(() => {
    if (!duty || !userId || id) return
    const t = window.setInterval(async () => {
      const { data } = await supabase
        .from('notifications')
        .select('id')
        .eq('user_id', userId)
        .eq('kind', 'pit-call')
        .is('read_at', null)
        .gt('created_at', new Date(Date.now() - FRESH).toISOString())
        .limit(1)
      if (!data?.length) return
      setNow(Date.now())
      reload()
    }, 5000)
    return () => window.clearInterval(t)
  }, [duty, userId, id, reload])

  // Answered on their other phone, or the caller cleared it.
  useEffect(() => {
    if (!id) return
    const t = window.setInterval(async () => {
      const [n, c] = await Promise.all([
        supabase.from('notifications').select('read_at').eq('id', id).maybeSingle(),
        call ? supabase.from('pit_calls').select('done').eq('id', call).maybeSingle() : null,
      ])
      if (n.data?.read_at || c?.data?.done) void markRead([id])
    }, 8000)
    return () => window.clearInterval(t)
  }, [id, call, markRead])

  const answer = useCallback(
    (coming: boolean) =>
      run(async () => {
        if (!id) return
        if (call) {
          const { error } = await supabase.rpc('pit_answer', { p_call: call, p_coming: coming })
          if (error) return setError("They didn't get your answer. Check the internet and press again.")
        }
        setError(null)
        await markRead([id])
        toast(!call ? 'The alarm works on this phone' : coming ? 'They know you’re on your way' : 'They know you can’t come')
      }),
    [id, call, markRead, run, toast],
  )

  // "On my way" pressed on the notification itself.
  const params = new URLSearchParams(search)
  const coming = params.get('coming') === '1' && !!call && params.get('call') === call
  const sent = useRef<string | null>(null)
  useEffect(() => {
    if (!coming || sent.current === call) return
    sent.current = call
    void answer(true)
    navigate('/pit', { replace: true })
  }, [coming, call, answer, navigate])

  // The same button, with Steamhub already open: the page isn't reloaded, so the siren's player lives on.
  useEffect(() => {
    const heard = (e: MessageEvent) => {
      if (e.data?.type === 'PIT_COMING' && call && e.data.call === call) void answer(true)
    }
    navigator.serviceWorker?.addEventListener('message', heard)
    return () => navigator.serviceWorker?.removeEventListener('message', heard)
  }, [call, answer])

  if (!note) return null
  return (
    <dialog ref={box} className="pit-alarm" role="alertdialog" aria-label="You're called to the pit" onCancel={(e) => e.preventDefault()}>
      <div className="pit-alarm__in">
        <p className="pit-alarm__word">Come to the pit</p>
        <p className="pit-alarm__text">{note.text}</p>
        <p className="pit-alarm__at num">{hm(Date.parse(note.created_at))}</p>
        {error && (
          <p className="pit-alarm__text" role="alert">
            {error}
          </p>
        )}
        {quiet && <p className="pit-alarm__text">Tap anywhere for sound</p>}
      </div>
      <div className="pit-alarm__acts">
        <button type="button" className="pit-alarm__yes" autoFocus aria-busy={busy} onClick={() => answer(true)}>
          {call ? 'On my way' : 'Stop the test'}
        </button>
        {call && (
          <button type="button" className="pit-alarm__no" onClick={() => answer(false)}>
            I can't come
          </button>
        )}
      </div>
    </dialog>
  )
}

/** Takes the call's notifications off the phone once it's answered. */
function closeShown() {
  void navigator.serviceWorker?.getRegistration().then(async (reg) => (await reg?.getNotifications())?.forEach((n) => n.data?.call && n.close())).catch(() => {})
}
