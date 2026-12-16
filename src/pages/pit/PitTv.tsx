import { useEffect, useRef, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { battLabel, checkProgress, fmtEl, hm, shortLabel, sortBatteries } from '../../lib/pit/model'
import { EventSummary, MatchRow, NextCard, PlayoffStatus, RankWindow, SelectionBoard, Src, Stream, type PitView } from './parts'
import { PitFrame } from './Pit'

// The pit TV (PIT.md): one landscape screen that needs no scrolling, always dark, kept awake.
// Stream and the field's news on the left with the robot's state under it; the next match and our
// schedule on the right. Every tile opens its page on a tap, for a touch screen.

export default function PitTv() {
  // Always dark, whatever the rest of Steamhub is set to. Put back on the way out.
  useEffect(() => {
    const root = document.documentElement
    const was = root.dataset.theme
    root.dataset.theme = 'dark'
    return () => {
      if (was) root.dataset.theme = was
      else delete root.dataset.theme
    }
  }, [])
  // Keep the screen on.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    const take = async () => {
      try {
        lock = (await (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen')) ?? null
      } catch {
        /* not allowed here */
      }
    }
    take()
    const again = () => document.visibilityState === 'visible' && take()
    document.addEventListener('visibilitychange', again)
    return () => {
      document.removeEventListener('visibilitychange', again)
      lock?.release().catch(() => {})
    }
  }, [])
  return <PitFrame tv>{(v, x) => <Tv v={v} callsLive={x.callsLive} openCall={x.openCall} />}</PitFrame>
}

/** A tile on the TV: a tap opens its page. */
function Tile({ onOpen, children }: { onOpen: () => void; children: ReactNode }) {
  return (
    <div
      role="link"
      tabIndex={0}
      className="pit-card pit-tile"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
    >
      {children}
    </div>
  )
}

function Tv({ v, callsLive, openCall }: { v: PitView; callsLive: number; openCall: () => void }) {
  const { M, data, store, now } = v
  const navigate = useNavigate()
  const list = useRef<HTMLDivElement>(null)
  // Our schedule starts two matches above the next one.
  useEffect(() => {
    const el = list.current
    const nx = el?.querySelector<HTMLElement>('.mrow--next')
    if (el && nx) el.scrollTop = Math.max(0, nx.offsetTop - el.offsetTop - 2 * (nx.offsetHeight + 4))
  }, [M.next?.key])

  const ck = M.next ? checkProgress(M.next, store.checks, store.config.checklist) : null
  const bat = ck?.battery ? store.batteries.find((b) => b.id === ck.battery) : null
  const batts = sortBatteries(store.batteries).filter((b) => b.status !== 'retired')
  const news = [...(data.nexus?.announcements ?? [])].sort((a, b) => b.t - a.t)[0]
  const l = M.last
  const clock = new Date(now)
  return (
    <div className="pit-tv">
      <header className="pit-tv__top">
        <span className="logo" style={{ width: 44, height: 44 }} aria-hidden="true" />
        <span className="brand__name pit-tv__brand">Pit</span>
        <span className="pit-tv__event">
          {data.demo && <span className="pit-chip pit-chip--warn">Demo</span>}
          <span>{data.event.name}</span>
        </span>
        <span className="grow" />
        <span className="pit-tv__clock num">
          <b>{clock.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</b>
          <span>{clock.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        </span>
        <button type="button" className={`q-btn pit-callbtn${callsLive ? ' pit-callbtn--live' : ''}`} onClick={openCall}>
          <Icon name="bell" size={18} />
          Call to pit{callsLive ? <span className="pit-callbtn__n num">{callsLive}</span> : null}
        </button>
        <Link to="/pit" className="icon-btn" aria-label="Leave the pit TV">
          <Icon name="close" />
        </Link>
      </header>

      <div className="pit-tv__grid">
        <div className="pit-tv__stream">
          <Stream />
        </div>
        {news && now - news.t < 45 * 60000 ? (
          <p className="pit-tv__news">
            <Src>Nexus</Src>
            <time className="num">{hm(news.t)}</time>
            <span>{news.text}</span>
          </p>
        ) : (
          <span />
        )}
        <div className="pit-tv__strip">
          {M.P && M.stage !== 'selection' ? (
            <Tile onOpen={() => navigate('/pit/playoffs')}>
              <h2 className="pit-h">Playoffs</h2>
              <PlayoffStatus P={M.P} tv />
            </Tile>
          ) : (
            <Tile onOpen={() => navigate('/pit/standings')}>
              <span className="pit-card__head">
                <h2 className="pit-h">Ranking</h2>
                {M.myRank && (
                  <span className="soft small num">
                    #{M.myRank.rank} of {data.rankings?.rows.length} · {M.myRank.w}-{M.myRank.l}-{M.myRank.t}
                  </span>
                )}
              </span>
              {M.myRank ? <RankWindow /> : <p className="soft">Rankings show up after the first quals.</p>}
            </Tile>
          )}
          <Tile onOpen={() => navigate('/pit/robot')}>
            <h2 className="pit-h">Robot{M.next ? `, ${shortLabel(M.next.label)}` : ''}</h2>
            {ck ? (
              ck.done ? (
                <span className="tv-big is-ok">Ready</span>
              ) : (
                <>
                  <span className={`tv-big num${ck.n ? ' is-warn' : ''}`}>
                    {ck.n}/{ck.total}
                  </span>
                  <span className="soft">checklist done</span>
                </>
              )
            ) : (
              <span className="soft">No upcoming match</span>
            )}
            {ck && (bat ? <span className="soft">Battery {bat.name}</span> : <span className="is-warn">No battery picked</span>)}
          </Tile>
          <Tile onOpen={() => navigate('/pit/batteries')}>
            <h2 className="pit-h">Batteries</h2>
            <span className="bchips">
              {batts.map((b) => (
                <span key={b.id} className={`bchip bchip--${b.status}`}>
                  {b.name}
                  <small>{b.status === 'charging' ? fmtEl(now - b.since) : battLabel(b, store.config.charge_min, now)}</small>
                </span>
              ))}
              {!batts.length && <span className="soft">Add batteries on a phone</span>}
            </span>
          </Tile>
          <Tile onOpen={() => (l ? v.openMatch(l.key) : navigate('/pit/debriefs'))}>
            <h2 className="pit-h">Last match</h2>
            {l ? (
              <>
                <span className="tv-big num">
                  {l.result && <span className={`res res--${l.result} res--big`}>{l.result}</span>} {l.us ?? ''}-{l.them ?? ''}
                </span>
                <span className="soft">{l.label}</span>
              </>
            ) : (
              <span className="soft">None yet</span>
            )}
            {M.delay != null && Math.abs(M.delay) >= 3 * 60000 && (
              <span className="is-warn">
                Field {Math.round(Math.abs(M.delay) / 60000)} min {M.delay > 0 ? 'behind' : 'ahead'}
              </span>
            )}
          </Tile>
        </div>

        <div className="pit-tv__side">
          {M.stage === 'selection' ? (
            <SelectionBoard tv />
          ) : (
            <>
              {M.stage === 'done' && !M.next ? <EventSummary /> : <NextCard />}
              <section className="pit-card pit-tv__list">
                <h2 className="pit-h">Our matches</h2>
                <div className="mlist" ref={list}>
                  {M.ours.map((m) => (
                    <MatchRow key={m.key} m={m} />
                  ))}
                  {!M.ours.length && <p className="soft">No matches yet.</p>}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
