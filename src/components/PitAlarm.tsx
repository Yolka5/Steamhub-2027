import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useBusy, useToast } from './ui'
import { audioReady, beep, unlockAudio } from '../lib/pit/alerts'
import { useNotifications } from '../lib/notifications'
import { hm } from '../lib/pit/model'
import { supabase } from '../lib/supabase'
import { blinkTorch } from '../lib/torch'

// Called to the pit: the whole screen, on any page, until they answer. It follows the notification,
// so the same row rings the locked phone (send-push) and this, and answering stops both.

const FRESH = 10 * 60_000
/** Rings by itself for this long. The screen stays until it's answered. */
const RING_MS = 3 * 60_000

export function PitAlarm() {
  const { notes, markRead } = useNotifications()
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
    unlockAudio()
    const t0 = Date.now()
    const ring = () => {
      setQuiet(!audioReady())
      if (Date.now() - t0 < RING_MS) void beep(true, true)
    }
    ring()
    const bell = window.setInterval(ring, 4700)
    const age = window.setInterval(() => setNow(Date.now()), 20_000)
    // A browser holds the sound back until the page is touched.
    const touch = () => (unlockAudio(), window.setTimeout(() => setQuiet(!audioReady()), 150))
    document.addEventListener('pointerdown', touch)
    const dark = blinkTorch()
    return () => {
      window.clearInterval(bell)
      window.clearInterval(age)
      document.removeEventListener('pointerdown', touch)
      dark()
      navigator.vibrate?.(0)
      closeShown()
    }
  }, [id])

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
