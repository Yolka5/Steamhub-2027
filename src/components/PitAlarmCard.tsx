import { useEffect, useState } from 'react'
import { PitDuty } from './PitDuty'
import { useBusy, useToast } from './ui'
import { useAuth } from '../lib/auth'
import { useNotifications } from '../lib/notifications'
import { isIos, pushState, type PushState } from '../lib/push'
import { supabase } from '../lib/supabase'
import { askTorch } from '../lib/torch'

/** Getting this phone ready for a call to the pit, and a real try of it. */
export function PitAlarmCard() {
  const { userId } = useAuth()
  const toast = useToast()
  const { reload } = useNotifications()
  const [busy, run] = useBusy()
  const [push, setPush] = useState<PushState | null>(null)
  useEffect(() => {
    pushState().then(setPush, () => setPush('unsupported'))
  }, [])
  const ios = isIos()
  const test = () => {
    void run(async () => {
      if (!userId) return
      await askTorch()
      const { error } = await supabase.from('notifications').insert({ user_id: userId, kind: 'pit-call', text: 'This is a test. Lock your phone to see it ring from the pocket.', link: '/pit' })
      if (error) return toast(error.message)
      reload()
    })
  }
  return (
    <section className="pit-ready" aria-label="Pit alarm">
      <h2 className="push-card__title">Pit alarm</h2>
      <p>When someone calls you to the pit, your phone rings for 5 minutes, or until you answer. Pit duty is the loudest.</p>
      <ol>
        <li>{push === 'on' ? 'Notifications are on for this phone.' : 'Turn on notifications above. Without them your phone can’t ring while Steamhub is closed.'}</li>
        <li>
          {ios ? (
            <>
              To make the flash blink: iPhone <b>Settings, Accessibility, Audio &amp; Visual, LED Flash for Alerts</b>. Turn on <b>Flash in Silent Mode</b> too.
            </>
          ) : (
            <>
              To make the flash blink: Android <b>Settings, Accessibility, Flash notifications, Camera flash</b>. Some phones have it under Notifications.
            </>
          )}
        </li>
        <li>At a competition keep the ringer on and Do Not Disturb off. They silence a website’s alarm.</li>
      </ol>
      <PitDuty />
      <button type="button" className="q-btn" aria-busy={busy} onClick={test}>
        Try the alarm
      </button>
    </section>
  )
}
