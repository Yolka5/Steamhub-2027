import { useToast } from './ui'
import { useAuth } from '../lib/auth'
import { useCadPeople, usePitPeople } from '../lib/cad'
import { dutyWanted, setDuty, useDuty } from '../lib/pit/siren'
import { askTorch } from '../lib/torch'

/** The switch for pit duty. On the Pit page it's only for phones of the people a call goes to. */
export function PitDuty({ picked = false }: { picked?: boolean }) {
  const { userId } = useAuth()
  const pit = usePitPeople()
  const cad = useCadPeople()
  const toast = useToast()
  const on = useDuty()
  if (picked && (!matchMedia('(pointer: coarse)').matches || !userId || !(pit.ids.includes(userId) || cad.ids.includes(userId)))) return null
  const press = async () => {
    if (on) return void setDuty(false)
    if (!(await setDuty(true))) return toast('This browser blocked the sound. Press it again.')
    await askTorch()
  }
  return (
    <section className={`pit-duty${on ? ' is-on' : ''}`} aria-label="Pit duty">
      <div>
        <h2 className="push-card__title">{on ? 'Pit duty is on' : dutyWanted() ? 'Pit duty stopped' : 'Pit duty'}</h2>
        {!(picked && on) && <p>{on ? 'Leave Steamhub open and turn the media volume all the way up. You can lock the phone.' : 'Turn it on during the event, so a call plays a real siren on this phone.'}</p>}
      </div>
      <button type="button" className={`q-btn${on ? '' : ' q-btn--main'}`} aria-pressed={on} onClick={press}>
        {on ? 'Turn off' : 'Turn on'}
      </button>
    </section>
  )
}
