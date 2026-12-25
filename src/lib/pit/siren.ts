import { useSyncExternalStore } from 'react'

// The siren, as loud as a website can be: a real sound file on the phone's media volume, looping.
// Pit duty keeps the same player running with a sound nobody hears, so the browser doesn't put
// Steamhub to sleep in a pocket and the siren can start by itself. It needs one tap to start.

const RATE = 22050
function wav(seconds: number, at: (t: number) => number) {
  const n = Math.round(RATE * seconds)
  const v = new DataView(new ArrayBuffer(44 + n * 2))
  const text = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  v.setUint32(4, 36 + n * 2, true)
  text(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, RATE, true)
  v.setUint32(28, RATE * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  text(36, 'data')
  v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, at(i / RATE))) * 32767, true)
  return URL.createObjectURL(new Blob([v.buffer], { type: 'audio/wav' }))
}

let files: { siren: string; hum: string } | null = null
function sounds() {
  if (files) return files
  let phase = 0
  return (files = {
    // Sweeps through 1.8 to 3.4 kHz four times a second: where a phone's speaker and ears are strongest.
    siren: wav(2, (t) => {
      phase += (2 * Math.PI * (1800 + 1600 * ((t * 4) % 1))) / RATE
      return Math.tanh(4 * Math.sin(phase))
    }),
    hum: wav(2, (t) => 0.004 * Math.sin(2 * Math.PI * 40 * t)),
  })
}

let el: HTMLAudioElement | null = null
let duty = false
let ringing = false
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((f) => f())

async function play(src: string) {
  try {
    const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession
    // iPhone: plays like music does, so the silent switch doesn't mute it.
    if (s) s.type = 'playback'
  } catch {
    /* not supported */
  }
  if (!el) {
    el = new Audio()
    el.loop = true
    // Paused from the lock screen, or by a phone call: duty is really off, so say so.
    el.addEventListener('pause', () => {
      if (!duty || ringing || el?.ended) return
      duty = false
      changed()
    })
  }
  if (el.src !== src) el.src = src
  el.volume = 1
  try {
    await el.play()
    return true
  } catch {
    return false
  }
}

/** Rings until sirenOff. False when the browser wants a tap first. */
export function sirenOn() {
  ringing = true
  return play(sounds().siren)
}
export function sirenOff() {
  if (duty) void play(sounds().hum).then((ok) => {
    ringing = false
    if (!ok) {
      duty = false
      changed()
    }
  })
  else {
    el?.pause()
    ringing = false
  }
}

const WANTED = 'pit.duty'
export async function setDuty(on: boolean) {
  try {
    if (on) localStorage.setItem(WANTED, '1')
    else localStorage.removeItem(WANTED)
  } catch {
    /* private mode */
  }
  if (!on) {
    duty = false
    if (!ringing) el?.pause()
    changed()
    return true
  }
  duty = await play(ringing ? sounds().siren : sounds().hum)
  if (duty && 'mediaSession' in navigator && 'MediaMetadata' in window) navigator.mediaSession.metadata = new MediaMetadata({ title: 'Pit duty is on', artist: 'Steamhub' })
  changed()
  return duty
}
/** It was on, and a reload or a phone call stopped it. */
export function dutyWanted() {
  try {
    return localStorage.getItem(WANTED) === '1'
  } catch {
    return false
  }
}
const listen = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
export const useDuty = () => useSyncExternalStore(listen, () => duty)
