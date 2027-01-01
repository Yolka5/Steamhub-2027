import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './Icon'
import { Unit } from './Odometer'
import { GearTrain } from '../lab/GearTrain'
import { SeasonCard } from './SeasonCard'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { nextEvent, startOf, useTeamEvents } from '../lib/teamEvents'

// 2027 kickoff: FIRST CANOPY season, BIOCORE game reveal, 12:00 ET on 9 January 2027.
export const KICKOFF = new Date('2027-01-09T17:00:00Z')
const DAY = 86_400_000
/** How long the reveal stays on Home once it starts, the same two hours as the calendar entry below. */
const LIVE = 2 * 3_600_000
const WATCH_URL = 'https://www.youtube.com/@FIRSTRoboticsCompetition'
/** Days since kickoff by the calendar: the morning after is day 2, not still day 1 until the evening. */
const daysSince = (now: number) => Math.round((new Date(now).setHours(12, 0, 0, 0) - new Date(KICKOFF).setHours(12, 0, 0, 0)) / DAY)

const CALENDAR_URL =
  'https://calendar.google.com/calendar/render?action=TEMPLATE' +
  '&text=' +
  encodeURIComponent('FRC 2027 Kickoff: BIOCORE reveal') +
  '&dates=20270109T170000Z/20270109T190000Z' +
  '&details=' +
  encodeURIComponent('FIRST CANOPY season kickoff and BIOCORE game reveal, live on the FIRST Robotics Competition YouTube channel.')

function useNow(every: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), every)
    return () => window.clearInterval(t)
  }, [every])
  return now
}

/** On the dev server, ?kickoff=past shows Home as it will look after kickoff. */
const pretend = import.meta.env.DEV && new URLSearchParams(window.location.search).get('kickoff') === 'past'

export function Season() {
  const { shared } = useAuth()
  const now = useNow(1000) + (pretend ? KICKOFF.getTime() - Date.now() + 2 * DAY : 0)
  const left = KICKOFF.getTime() - now
  const when = KICKOFF.toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

  if (left > 0) {
    const { days, hours, units } = timeLeft(left)
    return (
      <section className="countdown" aria-label={`${days} days, ${hours} hours to kickoff`}>
        <GearTrain />
        {units}
        <div className="countdown__info">
          <h2 className="countdown__title">Kickoff</h2>
          <p className="soft">
            BIOCORE game reveal, FIRST CANOPY season.
            <br />
            {when}.
          </p>
          <a className="q-btn" href={CALENDAR_URL} target="_blank" rel="noreferrer">
            Add to calendar
          </a>
        </div>
      </section>
    )
  }

  // The reveal itself: a way in, for everyone.
  if (left > -LIVE)
    return (
      <section className="countdown countdown--live" aria-label="Kickoff is live">
        <GearTrain />
        <p className="countdown__live">Live now</p>
        <div className="countdown__info">
          <h2 className="countdown__title">Kickoff</h2>
          <p className="soft">The BIOCORE reveal is on.</p>
          <a className="q-btn q-btn--main" href={WATCH_URL} target="_blank" rel="noreferrer">
            <Icon name="video" size={18} /> Watch
          </a>
        </div>
      </section>
    )

  // Nobody sets up robots from the shared workshop PCs: they count down to the next competition.
  if (shared) return <CompetitionCountdown now={now} alone />

  // After kickoff: the countdown to our next competition, and the season card under it (set up V1,
  // then follow it, then V2).
  return (
    <div className="home__season">
      <CompetitionCountdown now={now} />
      <SeasonCard since={daysSince(now)} season={KICKOFF.getUTCFullYear()} />
    </div>
  )
}

interface Competition {
  title: string
  /** When it starts, and when it's over. */
  from: number
  to: number
  /** Dates to show: "Sunday 28 February to Tuesday 2 March". */
  when: string
  day?: { n: number; of: number }
}

const DATE = { weekday: 'long', day: 'numeric', month: 'long' } as const

/**
 * What to count down to: our next event on The Blue Alliance, moving on by itself the day after one
 * ends. When it has none, the next competition in the Calendar (a pre-season or off-season one).
 */
function useNextCompetition(now: number): Competition | null | undefined {
  const events = useTeamEvents()
  const [cal, setCal] = useState<{ title: string; starts_at: string; ends_at: string | null; all_day: boolean }[] | undefined>(undefined)
  const ours = events ? nextEvent(events, now) : null
  const ask = events !== undefined && !ours
  useEffect(() => {
    if (!ask) return
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    supabase
      .from('events')
      .select('title, starts_at, ends_at, all_day')
      .eq('kind', 'competition')
      .gte('starts_at', today.toISOString())
      .order('starts_at')
      .limit(20)
      .then(({ data }) => setCal(data ?? []))
  }, [ask])
  if (ours) {
    const from = startOf(ours.starts_on)
    const last = startOf(ours.ends_on)
    const of = Math.round((last - from) / DAY) + 1
    const show = (t: number) => new Date(t).toLocaleDateString('en-GB', DATE)
    return { title: ours.name, from, to: last + DAY, when: of > 1 ? `${show(from)} to ${show(last)}` : show(from), day: { n: Math.min(of, Math.floor((now - from) / DAY) + 1), of } }
  }
  if (events === undefined || !cal) return undefined
  // Against the same clock as the countdown, so it moves on the day after a competition.
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  const next = cal.find((c) => new Date(c.starts_at).getTime() >= midnight)
  if (!next) return null
  const from = new Date(next.starts_at).getTime()
  return { title: next.title, from, to: new Date(from).setHours(24, 0, 0, 0), when: new Date(from).toLocaleString('en-GB', next.all_day ? DATE : { ...DATE, hour: '2-digit', minute: '2-digit' }) }
}

/** `alone`: nothing else stands in this place, so it also says when there's nothing ahead. */
function CompetitionCountdown({ now, alone = false }: { now: number; alone?: boolean }) {
  const next = useNextCompetition(now)
  if (next === undefined) return alone ? <section className="countdown" aria-busy="true" /> : null
  if (!next)
    return alone ? (
      <section className="countdown">
        <div className="countdown__info">
          <h2 className="countdown__title">No competition ahead</h2>
          <p className="soft">The next one shows here once The Blue Alliance or the Calendar has it.</p>
        </div>
      </section>
    ) : null
  const left = next.from - now

  if (left <= 0)
    return (
      <section className="countdown countdown--live" aria-label={`${next.title} is on`}>
        <GearTrain />
        <p className="countdown__live">{next.day && next.day.of > 1 ? `Day ${next.day.n} of ${next.day.of}` : 'Today'}</p>
        <div className="countdown__info">
          <h2 className="countdown__title" dir="auto">
            {next.title}
          </h2>
          <p className="soft">{next.when}.</p>
          <Link className="q-btn q-btn--main" to="/pit">
            Open the Pit
          </Link>
        </div>
      </section>
    )

  const { days, hours, units } = timeLeft(left)
  return (
    <section className="countdown" aria-label={`${days} days, ${hours} hours to ${next.title}`}>
      <GearTrain />
      {units}
      <div className="countdown__info">
        <h2 className="countdown__title" dir="auto">
          {next.title}
        </h2>
        <p className="soft">
          Our next competition.
          <br />
          {next.when}.
        </p>
      </div>
    </section>
  )
}

/** Days, hours and minutes. No seconds: they kept the page restless and said nothing. */
function timeLeft(left: number) {
  const days = Math.floor(left / DAY)
  const hours = Math.floor((left % DAY) / 3_600_000)
  const minutes = Math.floor((left % 3_600_000) / 60_000)
  const units = (
    <div className="countdown__units countdown__units--three">
      <Unit value={days} label="Days" digits={days > 99 ? 3 : 2} />
      <Unit value={hours} label="Hours" />
      <Unit value={minutes} label="Minutes" />
    </div>
  )
  return { days, hours, units }
}
