import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { useToast } from '../../components/ui'
import { useCadPeople, usePitPeople } from '../../lib/cad'
import { usePeople } from '../../lib/useMfg'
import { PitDuty } from '../../components/PitDuty'
import { useAuth } from '../../lib/auth'
import { audioReady, unlockAudio, usePitAlerts } from '../../lib/pit/alerts'
import { setDevice, useDevice, useEventData, useNow } from '../../lib/pit/data'
import { buildModel, STAGE_LABEL } from '../../lib/pit/model'
import { CALL_TTL, callOver, PitStoreProvider, usePit } from '../../lib/pit/store'
import { PitViewCtx, type PitView } from './parts'
import { CallSheet, MatchSheet, TeamSheet } from './sheets'
import { FixLogView } from './FixLog'
import { BatteriesView, ChecklistView, DebriefsView, MatchesView, PitsView, PlayoffsView, SettingsView, StandingsView } from './views'
import { Indicator } from '../../components/Indicator'

// The Pit (PIT.md): the team's dashboard at competitions. Ported from Tom Moyal's steampunk-pit
// and rebuilt on Steamhub: our next match and when to queue, the robot checklist and batteries,
// standings and playoffs, pits, and calls back to the pit that reach people's phones.

/** Everything the Pit's pages share: the event, the team's data, the clock, the sheets, alerts. */
export function PitFrame({ tv = false, children }: { tv?: boolean; children: (v: PitView, extra: { callsLive: number; openCall: () => void }) => ReactNode }) {
  return (
    <PitStoreProvider>
      <Frame tv={tv}>{children}</Frame>
    </PitStoreProvider>
  )
}

function Frame({ tv, children }: { tv: boolean; children: (v: PitView, extra: { callsLive: number; openCall: () => void }) => ReactNode }) {
  const store = usePit()
  const device = useDevice()
  const { userId, name } = useAuth()
  const toast = useToast()
  // Loaded with the Pit, so a call can still be made when the hall's internet drops.
  usePeople()
  usePitPeople()
  useCadPeople()
  const now = useNow(1000)
  const { data, error, loading, reload } = useEventData(store.ready ? store.config.event_key : '', store.config.team, device.demoPhase)
  const M = useMemo(() => (data ? buildModel(data, store.config.team, store.config.queue_lead) : null), [data, store.config.team, store.config.queue_lead])
  const [match, setMatch] = useState<string | null>(null)
  const [team, setTeam] = useState<number | null>(null)
  const [call, setCall] = useState(false)
  const me = useMemo(() => ({ id: userId, name: name ?? 'Someone' }), [userId, name])
  const onToast = useCallback((m: string) => toast(m), [toast])

  const { alert, dismiss, show } = usePitAlerts({
    model: M,
    eventKey: data?.eventKey ?? '',
    alertLead: device.alertLead,
    sound: device.sound,
    calls: store.calls,
    me,
    tv,
    onToast,
  })
  useEffect(() => {
    const test = () =>
      window.setTimeout(
        () =>
          show({
            id: `test-${Date.now()}`,
            title: 'Queue now for Qual 12',
            sub: 'Red bumpers, station 2. This is a test.',
            urgent: true,
          }),
        150,
      )
    window.addEventListener('pit:test-alert', test)
    return () => window.removeEventListener('pit:test-alert', test)
  }, [show])
  // The first tap anywhere lets the page play sound.
  useEffect(() => {
    document.addEventListener('pointerdown', unlockAudio)
    return () => document.removeEventListener('pointerdown', unlockAudio)
  }, [])

  const openMatch = useCallback((k: string) => (setTeam(null), setMatch(k)), [])
  const openTeam = useCallback((n: number) => (setMatch(null), setTeam(n)), [])

  if (!data || !M)
    return (
      <div className={tv ? 'pit-tv' : 'page'}>
        {loading || !store.ready ? (
          <p className="soft" aria-busy="true">
            Loading the event…
          </p>
        ) : (
          <div className="pit-card">
            <p className="error" role="alert">
              {error ?? "Couldn't load the event."}
            </p>
            <p className="soft small">The event key may be wrong, or the server's pit-data function isn't set up yet.</p>
            <div className="pit-card__foot">
              <button type="button" className="q-btn" onClick={reload}>
                Try again
              </button>
              <button type="button" className="q-btn" onClick={() => store.saveConfig({ event_key: '' })}>
                Use the demo event
              </button>
            </div>
          </div>
        )}
      </div>
    )

  const view: PitView = {
    data,
    M,
    store,
    device,
    now,
    me,
    openMatch,
    openTeam,
  }
  const callsLive = store.calls.filter((c) => !callOver(c) && now - c.created < CALL_TTL).length
  return (
    <PitViewCtx.Provider value={view}>
      {children(view, {
        callsLive,
        openCall: () => (unlockAudio(), setCall(true)),
      })}
      {alert && (
        <div className={`pit-alert${alert.urgent ? ' pit-alert--urgent' : ''}`} role="alert">
          <div>
            <p className="pit-alert__title">{alert.title}</p>
            {alert.sub && <p className="pit-alert__sub">{alert.sub}</p>}
          </div>
          <button type="button" className="pit-alert__close" onClick={dismiss}>
            Dismiss
          </button>
        </div>
      )}
      <MatchSheet matchKey={match} onClose={() => setMatch(null)} />
      <TeamSheet team={team} onClose={() => setTeam(null)} />
      <CallSheet open={call} onClose={() => setCall(false)} />
    </PitViewCtx.Provider>
  )
}

// ---------- The section ----------

type ViewKey = 'matches' | 'robot' | 'batteries' | 'log' | 'debriefs' | 'standings' | 'playoffs' | 'pits' | 'settings'
const VIEWS: Record<string, ViewKey> = {
  '': 'matches',
  robot: 'robot',
  batteries: 'batteries',
  log: 'log',
  debriefs: 'debriefs',
  standings: 'standings',
  playoffs: 'playoffs',
  pits: 'pits',
  settings: 'settings',
}
const GROUP: Record<ViewKey, string> = {
  matches: 'matches',
  robot: 'robot',
  batteries: 'robot',
  log: 'robot',
  debriefs: 'robot',
  standings: 'standings',
  playoffs: 'standings',
  pits: 'pits',
  settings: 'settings',
}

export default function Pit() {
  const { view: seg = '' } = useParams()
  const view = VIEWS[seg] ?? 'matches'
  return <PitFrame>{(v, { callsLive, openCall }) => <Section view={view} v={v} callsLive={callsLive} openCall={openCall} />}</PitFrame>
}

function Section({ view, v, callsLive, openCall }: { view: ViewKey; v: PitView; callsLive: number; openCall: () => void }) {
  const { M, data, device, store } = v
  const { pathname } = useLocation()
  const group = GROUP[view]
  const late = M.stage === 'selection' || M.stage === 'playoffs' || M.stage === 'done'
  const [soundOk, setSoundOk] = useState(audioReady)
  useEffect(() => {
    const t = window.setInterval(() => setSoundOk(audioReady()), 1500)
    return () => window.clearInterval(t)
  }, [])
  const tabs = [
    { to: '/pit', label: 'Matches', g: 'matches' },
    { to: '/pit/robot', label: 'Robot', g: 'robot' },
    {
      to: late ? '/pit/playoffs' : '/pit/standings',
      label: 'Standings',
      g: 'standings',
    },
    { to: '/pit/pits', label: 'Pits', g: 'pits' },
  ]
  const sub =
    group === 'robot'
      ? [
          { to: '/pit/robot', label: 'Checklist' },
          { to: '/pit/batteries', label: 'Batteries' },
          { to: '/pit/log', label: 'Fix log' },
          { to: '/pit/debriefs', label: 'Debriefs' },
        ]
      : group === 'standings' && late
        ? [
            { to: '/pit/standings', label: 'Rankings' },
            {
              to: '/pit/playoffs',
              label: M.stage === 'selection' ? 'Alliance selection' : 'Playoffs',
            },
          ]
        : null
  const body = {
    matches: <MatchesView />,
    robot: <ChecklistView />,
    batteries: <BatteriesView />,
    log: <FixLogView />,
    debriefs: <DebriefsView />,
    standings: <StandingsView />,
    playoffs: <PlayoffsView />,
    pits: <PitsView />,
    settings: <SettingsView />,
  }[view]

  return (
    <div className={`page page--wide pit pit--${group}`}>
      <div className="page__head pit-head">
        <h1 className="page__title">Pit</h1>
        <nav className="picks picks--seg pit-tabs" aria-label="Pit">
          <Indicator />
          {tabs.map((t) => (
            <Link key={t.g} to={t.to} className="pick" aria-current={group === t.g ? 'page' : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
        <div className="page__actions pit-actions">
          <button type="button" className={`q-btn${callsLive ? ' q-btn--main' : ''}`} onClick={openCall}>
            <Icon name="bell" size={18} />
            Call to pit
            {callsLive ? <span className="num">{callsLive}</span> : null}
          </button>
          <Link to="/pit/tv" className="q-btn" title="The big screen for the pit">
            <Icon name="tv" size={18} />
            Pit TV
          </Link>
          <PitMenu soundOk={soundOk} sound={device.sound} onSettings={view === 'settings'} />
        </div>
      </div>

      <div className="pit-bar">
        <p className="pit-event soft">
          {STAGE_LABEL[M.stage]} at {data.event.name}
          {data.demo && (
            <Link to="/pit/settings" title="Made-up teams and stats. Pick the real event in Settings.">
              Demo data
            </Link>
          )}
          {store.local && (
            <Link to="/pit/settings" title="The Pit's tables aren't on the server yet, so ticks, batteries and calls stay on this device.">
              Not synced
            </Link>
          )}
        </p>
        {sub && (
          <nav className="picks picks--seg pit-subtabs" aria-label="Section">
            <Indicator />
            {sub.map((x) => (
              <Link key={x.to} to={x.to} className="pick" aria-current={pathname === x.to ? 'page' : undefined}>
                {x.label}
              </Link>
            ))}
          </nav>
        )}
      </div>

      <PitDuty picked />

      <div className="pit-main" key={pathname}>
        {body}
      </div>
    </div>
  )
}

/** Sound and settings: one menu, so the match comes first. */
function PitMenu({ soundOk, sound, onSettings }: { soundOk: boolean; sound: boolean; onSettings: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  const close = () => setOpen(false)
  return (
    <div className="account" ref={ref}>
      <button type="button" className="icon-btn" aria-label="Pit options" aria-haspopup="menu" aria-expanded={open} aria-current={onSettings ? 'page' : undefined} onClick={() => setOpen((o) => !o)}>
        <Icon name="gear" />
      </button>
      {open && (
        <div className="menu account__menu account__menu--down" role="menu">
          <button
            type="button"
            role="menuitem"
            className="pick"
            onClick={() => {
              unlockAudio()
              setDevice({ sound: !sound })
            }}
          >
            <span>
              Alert sounds {sound ? 'on' : 'off'}
              {sound && !soundOk && <small>Your browser starts them after a tap on the page</small>}
            </span>
          </button>
          <Link to="/pit/settings" role="menuitem" className="pick" onClick={close}>
            Settings
          </Link>
        </div>
      )}
    </div>
  )
}
