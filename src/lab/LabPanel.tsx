import { useEffect, useState } from 'react'

/** Bottom corner of the test version: compare with today's animations, or watch in slow motion. */
export function LabPanel() {
  const [on, setOn] = useState(document.documentElement.dataset.lab === 'on')
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    document.documentElement.dataset.lab = on ? 'on' : 'off'
    localStorage.setItem('lab', on ? 'on' : 'off')
  }, [on])
  useEffect(() => {
    if (!slow) return
    document.documentElement.dataset.labSlow = '1'
    let raf = 0
    const tick = () => {
      for (const a of document.getAnimations()) if (a.playbackRate === 1) a.playbackRate = 0.25
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(raf)
      delete document.documentElement.dataset.labSlow
      for (const a of document.getAnimations()) a.playbackRate = 1
    }
  }, [slow])
  return (
    <div className="lab-panel" role="region" aria-label="Animation test">
      <button type="button" aria-pressed={on} onClick={() => setOn(true)}>New</button>
      <button type="button" aria-pressed={!on} onClick={() => setOn(false)}>Today's</button>
      <button type="button" aria-pressed={slow} onClick={() => setSlow((s) => !s)}>Slow motion</button>
    </div>
  )
}
