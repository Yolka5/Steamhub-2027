import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { useToast } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { audioReady, unlockAudio, usePitAlerts } from '../../lib/pit/alerts'
import { setDevice, useDevice, useEventData, useNow } from '../../lib/pit/data'
import { buildModel, STAGE_LABEL } from '../../lib/pit/model'
import { CALL_TTL, PitStoreProvider, usePit } from '../../lib/pit/store'
import { PitViewCtx, Stream, type PitView } from './parts'
import { CallSheet, MatchSheet, TeamSheet } from './sheets'
import { BatteriesView, ChecklistView, DebriefsView, MatchesView, PitsView, PlayoffsView, SettingsView, StandingsView } from './views'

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
    const test = () => window.setTimeout(() => show({ id: `test-${Date.now()}`, title: 'Queue now for Qual 12', sub: 'Red bumpers, station 2. This is a test.', urgent: true }), 150)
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

  const view: PitView = { data, M, store, device, now, me, openMatch, openTeam }
  const callsLive = store.calls.filter((c) => !c.done && !c.ack_name && now - c.created < CALL_TTL).length
  return (
    <PitViewCtx.Provider value={view}>
      {children(view, { callsLive, openCall: () => (unlockAudio(), setCall(true)) })}
      {alert && (
        <div className={`pit-alert${alert.urgent ? ' pit-alert--urgent' : ''}`} role="alert">
          <div>
            <p className="pit-alert__title">{alert.title}</p>
            {alert.sub && <p className="pit-alert__sub">{alert.sub}</p>}
          </div>
          {alert.callId && (
            <button
              type="button"
              className="pit-alert__ack"
              onClick={async () => {
                dismiss()
                toast((await store.ackCall(alert.callId!, me.name)) ?? 'Sent: on my way')
              }}
            >
              On my way
            </button>
          )}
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

type ViewKey = 'matches' | 'robot' | 'batteries' | 'debriefs' | 'standings' | 'playoffs' | 'pits' | 'settings'
const VIEWS: Record<string, ViewKey> = {
  '': 'matches',
  robot: 'robot',
  batteries: 'batteries',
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
  debriefs: 'robot',
  standings: 'standings',
  playoffs: 'standings',
  pits: 'pits',
  settings: 'settings',
}

export default function Pit() {
  const { view: seg = '' } = useParams()
  const view = VIEWS[seg] ?? 'matches'
  return (
    <PitFrame>
      {(v, { callsLive, openCall }) => <Section view={view} v={v} callsLive={callsLive} openCall={openCall} />}
    </PitFrame>
  )
}

function Section({ view, v, callsLive, openCall }: { view: ViewKey; v: PitView; callsLive: number; openCall: () => void }) {
  const { M, data, device } = v
  const { pathname } = useLocation()
  const group = GROUP[view]
  const late = M.stage === 'selection' || M.stage === 'playoffs' || M.stage === 'done'
  const [soundOk, setSoundOk] = useState(audioReady)
  useEffect(() => {
    const t = window.setInterval(() => setSoundOk(audioReady()), 1500)
    return () => window.clearInterval(t)
  }, [])
  const wide = view === 'playoffs'
  const tabs = [
    { to: '/pit', label: 'Matches', g: 'matches', icon: 'flag' as const },
    { to: '/pit/robot', label: 'Robot', g: 'robot', icon: 'wrench' as const },
    { to: late ? '/pit/playoffs' : '/pit/standings', label: 'Standings', g: 'standings', icon: 'chart' as const },
    { to: '/pit/pits', label: 'Pits', g: 'pits', icon: 'search' as const },
  ]
  const sub =
    group === 'robot'
      ? [
          { to: '/pit/robot', label: 'Checklist' },
          { to: '/pit/batteries', label: 'Batteries' },
          { to: '/pit/debriefs', label: 'Debriefs' },
        ]
      : group === 'standings' && late
        ? [
            { to: '/pit/standings', label: 'Rankings' },
            { to: '/pit/playoffs', label: M.stage === 'selection' ? 'Alliance selection' : 'Playoffs' },
          ]
        : null
  const body = {
    matches: <MatchesView />,
    robot: <ChecklistView />,
    batteries: <BatteriesView />,
    debriefs: <DebriefsView />,
    standings: <StandingsView />,
    playoffs: <PlayoffsView />,
    pits: <PitsView />,
    settings: <SettingsView />,
  }[view]

  return (
    <div className={`page page--wide pit${wide ? ' pit--wide' : ''}`}>
      <div className="page__head">
        <div className="pit-title">
          <h1 className="page__title">Pit</h1>
          <p className="pit-event soft small">
            {data.demo && <span className="pit-chip pit-chip--warn">Demo</span>}
            <span className={`pit-chip pit-chip--${M.stage}`}>{STAGE_LABEL[M.stage]}</span>
            <span className="pit-event__name">{data.event.name}</span>
          </p>
        </div>
        <div className="page__actions">
          {device.sound && !soundOk && (
            <button type="button" className="q-btn" onClick={unlockAudio} title="Browsers only play sound after a tap on the page">
              Tap for sound
            </button>
          )}
          <button type="button" className={`q-btn pit-callbtn${callsLive ? ' pit-callbtn--live' : ''}`} onClick={openCall}>
            <Icon name="bell" size={18} />
            Call to pit{callsLive ? <span className="pit-callbtn__n num">{callsLive}</span> : null}
          </button>
          <Link to="/pit/tv" className="q-btn pit-tvlink" title="Full-screen dashboard for the pit screen">
            <Icon name="expand" size={18} />
            Pit TV
          </Link>
          <NavLink to="/pit/settings" className="icon-btn" aria-label="Pit settings" aria-current={view === 'settings' ? 'page' : undefined}>
            <Icon name="gear" />
          </NavLink>
        </div>
      </div>

      <nav className="picks picks--seg pit-tabs" aria-label="Pit">
        {tabs.map((t) => (
          <Link key={t.g} to={t.to} className="pick" aria-current={group === t.g ? 'page' : undefined}>
            <Icon name={t.icon} size={18} />
            {t.label}
          </Link>
        ))}
      </nav>

      <div className="pit-layout">
        {view !== 'settings' && (
          <aside className={`pit-stream${device.streamHidden ? ' pit-stream--hidden' : ''}`}>
            {!device.streamHidden && <Stream />}
            <div className="pit-stream__bar">
              <span className="soft small">{data.event.webcasts[0] ? `${data.event.webcasts[0].type} ${data.event.webcasts[0].channel}` : 'No stream'}</span>
              <button type="button" className="q-btn" onClick={() => setDevice({ streamHidden: !device.streamHidden })}>
                {device.streamHidden ? 'Show stream' : 'Hide stream'}
              </button>
            </div>
          </aside>
        )}
        <div className="pit-main" key={pathname}>
          {sub && (
            <nav className="picks picks--seg pit-subtabs" aria-label="Section">
              {sub.map((s) => (
                <Link key={s.to} to={s.to} className="pick" aria-current={pathname === s.to ? 'page' : undefined}>
                  {s.label}
                </Link>
              ))}
            </nav>
          )}
          {body}
        </div>
      </div>
    </div>
  )
}
