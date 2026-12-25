import { CommentsHost } from './Comments'
import { EventSheetHost } from './EventSheet'
import { useCalSeason } from './cal'
import { TaskSheetHost } from './TaskSheet'
import { LoadError } from './ui'
import { useCal } from '../lib/useCal'
import { usePeople } from '../lib/useMfg'
import { Month } from '../pages/cal/MonthView'

const ALL = { sections: [], mine: false, person: null, done: true }

/** The team's month on Home of the standing screen in the CAD room. The same calendar as on its page. */
export function WallCalendar() {
  const cal = useCal(useCalSeason())
  const { people } = usePeople()
  return (
    <section className="wall-cal" aria-label="Calendar">
      {cal.error && !cal.groups.length ? <LoadError onRetry={cal.reload} /> : cal.loading ? <p className="soft">Loading</p> : <Month cal={cal} filter={ALL} wall />}
      <TaskSheetHost cal={cal} />
      <EventSheetHost cal={cal} />
      <CommentsHost cal={cal} people={people} />
    </section>
  )
}
