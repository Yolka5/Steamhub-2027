import { useCallback, useEffect, useRef, useState } from 'react'
import { hm, type Model } from './model'
import type { Call } from './types'

// Queue alerts and calls to the pit: a bar across the top and a two-tone ding loud enough for a
// noisy pit. A browser only plays sound after a tap on the page, so the first tap unlocks it.

let actx: AudioContext | null = null
let out: AudioNode | null = null

export function unlockAudio() {
  try {
    const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession
    if (s && s.type !== 'playback') s.type = 'playback'
  } catch {
    /* not supported */
  }
  if (!actx) {
    try {
      actx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    } catch {
      return
    }
  }
  if (actx.state === 'suspended') actx.resume().catch(() => {})
}
export const audioReady = () => actx?.state === 'running'

function chain(c: AudioContext) {
  if (out) return out
  const shaper = c.createWaveShaper()
  const curve = new Float32Array(1024)
  for (let i = 0; i < 1024; i++) {
    const x = i / 512 - 1
    curve[i] = Math.tanh(x * 1.6) / Math.tanh(1.6)
  }
  shaper.curve = curve
  const master = c.createGain()
  master.gain.value = 0.98
  shaper.connect(master).connect(c.destination)
  return (out = shaper)
}

function ding(c: AudioContext, t: number, f: number, len: number) {
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.7, t + 0.005)
  g.gain.setTargetAtTime(0.0001, t + 0.005, 1 / 1.5)
  g.gain.setValueAtTime(0.05, t + len - 0.04)
  g.gain.linearRampToValueAtTime(0, t + len)
  g.connect(chain(c))
  for (const [mul, vol] of [
    [1, 1],
    [3, 1 / 3],
    [5, 1 / 8],
  ]) {
    const o = c.createOscillator()
    const v = c.createGain()
    o.type = 'sine'
    o.frequency.value = f * mul
    v.gain.value = vol
    o.connect(v).connect(g)
    o.start(t)
    o.stop(t + len + 0.02)
  }
}

export async function beep(urgent: boolean, sound: boolean) {
  try {
    navigator.vibrate?.(urgent ? [600, 150, 600, 150, 600] : [400, 150, 400])
  } catch {
    /* no vibration */
  }
  if (!sound || !actx) return
  if (actx.state !== 'running') await actx.resume().catch(() => {})
  if (actx.state !== 'running') return
  let t = actx.currentTime + 0.03
  for (let r = 0; r < (urgent ? 4 : 2); r++) {
    for (const f of [1568, 1175]) {
      ding(actx, t, f, 0.4)
      t += 0.42
    }
    t += 0.3
  }
}

// ---------- Which alerts fired already ----------

const SEEN = 'pit.alerted'
const seen = new Set<string>(
  (() => {
    try {
      return JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[]
    } catch {
      return []
    }
  })(),
)
/** True the first time an id is seen on this device. */
export function once(id: string) {
  if (seen.has(id)) return false
  seen.add(id)
  try {
    localStorage.setItem(SEEN, JSON.stringify([...seen].slice(-300)))
  } catch {
    /* private mode */
  }
  return true
}

export interface Alert {
  id: string
  title: string
  sub?: string
  urgent: boolean
  /** A call for this person: shows On my way. */
  callId?: string
}

interface Opts {
  model: Model | null
  eventKey: string
  alertLead: number
  sound: boolean
  calls: Call[]
  me: { id: string | null; name: string }
  /** The pit TV shows every call, not only its own. */
  tv?: boolean
  onToast: (msg: string) => void
}

export function usePitAlerts({ model, eventKey, alertLead, sound, calls, me, tv, onToast }: Opts) {
  const [alert, setAlert] = useState<Alert | null>(null)
  const timer = useRef(0)
  const ring = useRef(0)
  const soundRef = useRef(sound)
  soundRef.current = sound

  const stopRing = useCallback(() => {
    window.clearInterval(ring.current)
    ring.current = 0
    try {
      navigator.vibrate?.(0)
    } catch {
      /* no vibration */
    }
  }, [])
  const dismiss = useCallback(() => {
    setAlert(null)
    stopRing()
  }, [stopRing])
  const show = useCallback(
    (a: Alert) => {
      setAlert(a)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setAlert(null), a.urgent ? 120000 : 45000)
      beep(a.urgent, soundRef.current)
    },
    [],
  )
  useEffect(() => () => (window.clearTimeout(timer.current), stopRing()), [stopRing])

  // Queue times and Nexus states for our next match. Checked each second by the caller's re-render.
  const next = model?.next
  const now = Date.now()
  const minute = Math.floor(now / 15000)
  useEffect(() => {
    if (!next) return
    const t = Date.now()
    const side = `${next.color === 'red' ? 'Red' : 'Blue'} bumpers, station ${next.station}`
    const id = `${eventKey}:${next.key}`
    if (next.queue) {
      const pre = next.queue - alertLead * 60000
      if (t >= pre && t < next.queue && once(`${id}:pre`))
        show({ id: `${id}:pre`, title: `${next.label}: queue in ${Math.max(1, Math.round((next.queue - t) / 60000))} min`, sub: `${side}. Run the checklist.`, urgent: false })
      if (t >= next.queue && t < (next.start ?? next.queue) + 5 * 60000 && once(`${id}:q`)) show({ id: `${id}:q`, title: `Queue now for ${next.label}`, sub: side, urgent: true })
    }
    const st = next.nx?.status
    if (st && /now queuing|on deck/i.test(st) && once(`${id}:nx:${st}`)) show({ id: `${id}:nx`, title: `${st}: ${next.label}`, sub: `${side}, from Nexus`, urgent: true })
  }, [next, eventKey, alertLead, show, minute])

  // A result just came in.
  const prevPlayed = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!model) return
    const played = new Set(model.ours.filter((m) => m.played).map((m) => m.key))
    if (prevPlayed.current)
      for (const m of model.ours)
        if (m.played && !prevPlayed.current.has(m.key) && m.result)
          show({ id: `res:${m.key}`, title: `${m.label}: ${m.result === 'W' ? 'win' : m.result === 'L' ? 'loss' : 'tie'} ${m.us}-${m.them}`, sub: 'Battery to the charger, then write the debrief.', urgent: false })
    prevPlayed.current = played
  }, [model, show])

  // Calls to the pit.
  useEffect(() => {
    for (const c of calls) {
      if (c.done) continue
      if (c.ack_name) {
        if (once(`call:${c.id}:ack`) && c.ack_name !== me.name) onToast(`${c.ack_name} is on the way to the pit`)
        continue
      }
      const mine = c.to_user === null ? c.by_name !== me.name : c.to_user === me.id
      if ((mine || tv) && once(`call:${c.id}`)) {
        show({
          id: `call:${c.id}`,
          title: `${c.to_user ? c.to_name : 'Everyone'}, back to the pit now`,
          sub: `${c.reason ? `${c.reason} · ` : ''}called by ${c.by_name || 'someone'} at ${hm(c.created)}`,
          urgent: true,
          callId: mine ? c.id : undefined,
        })
        if (mine) {
          stopRing()
          const t0 = Date.now()
          ring.current = window.setInterval(() => {
            if (Date.now() - t0 > 120000) return stopRing()
            beep(true, soundRef.current)
          }, 5000)
        }
      }
    }
    // Answered or cleared elsewhere: stop ringing here.
    setAlert((a) => {
      if (!a?.id.startsWith('call:')) return a
      const c = calls.find((x) => `call:${x.id}` === a.id)
      if (c && (c.ack_name || c.done)) {
        stopRing()
        return null
      }
      return a
    })
  }, [calls, me.id, me.name, tv, show, stopRing, onToast])

  return { alert, dismiss, show }
}
