// The phone's flash, blinking. A website only gets it through the camera, with Steamhub open on the
// screen, so it's for the open alarm. A locked phone flashes by its own setting (PitAlarmCard).

type Torch = MediaTrackConstraintSet & { torch?: boolean }

const back = { video: { facingMode: { ideal: 'environment' } } }
const phone = () => !!navigator.mediaDevices?.getUserMedia && matchMedia('(pointer: coarse)').matches

/** Asks for the camera ahead of time, so the flash is allowed when a real call comes. */
export async function askTorch() {
  if (!phone()) return
  try {
    const stream = await navigator.mediaDevices.getUserMedia(back)
    stream.getTracks().forEach((t) => t.stop())
  } catch {
    /* said no, or no camera: the alarm works without it */
  }
}

/** Blinks until the returned function is called. Only on a phone that already allowed the camera: a call is no time for a question. */
export function blinkTorch(): () => void {
  let stopped = false
  let timer = 0
  let track: MediaStreamTrack | null = null
  const stop = () => {
    stopped = true
    window.clearInterval(timer)
    track?.stop()
  }
  void (async () => {
    try {
      if (!phone()) return
      const p = await navigator.permissions.query({ name: 'camera' as PermissionName })
      if (p.state !== 'granted' || stopped) return
      track = (await navigator.mediaDevices.getUserMedia(back)).getVideoTracks()[0]
      const can = (track.getCapabilities?.() as { torch?: boolean } | undefined)?.torch
      if (stopped || !can) return stop()
      let on = false
      timer = window.setInterval(() => {
        on = !on
        track?.applyConstraints({ advanced: [{ torch: on } as Torch] }).catch(stop)
      }, 300)
    } catch {
      stop()
    }
  })()
  return stop
}
