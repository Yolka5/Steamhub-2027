import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { audioReady, unlockAudio } from '../../lib/pit/alerts'
import { hm } from '../../lib/pit/model'
import { MatchRow, PlayoffStatus, RankWindow, SelectionBoard, Stream, streamLive, type PitView } from './parts'
import { Moment, PitLines } from './Moment'
import { PitFrame } from './Pit'

// The pit TV (PIT.md): one landscape screen that needs no scrolling, always dark, kept awake,
// readable from 5 metres. While the event is being played the live stream takes most of the screen,
// with the moment and our matches beside it. Before and after, the moment is the big thing.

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

function Tv({ v, callsLive, openCall }: { v: PitView; callsLive: number; openCall: () => void }) {
  const { M, data, now } = v
  const list = useRef<HTMLDivElement>(null)
  // Our schedule starts two matches above the next one.
  useEffect(() => {
    const el = list.current
    const nx = el?.querySelector<HTMLElement>('.mrow--next')
    if (el && nx) el.scrollTop = Math.max(0, nx.offsetTop - el.offsetTop - 2 * (nx.offsetHeight + 4))
  }, [M.next?.key])

  // Nobody touches a TV, and a browser stays silent until someone clicks the page once
  const [soundOk, setSoundOk] = useState(audioReady)
  useEffect(() => {
    const t = window.setInterval(() => setSoundOk(audioReady()), 1000)
    return () => window.clearInterval(t)
  }, [])

  const news = [...(data.nexus?.announcements ?? [])].sort((a, b) => b.t - a.t)[0]
  const clock = new Date(now)
  // The demo event has a stream too, so the screen can be set up before the season
  const live = data.event.webcasts.length > 0 && (data.demo || streamLive(v))
  const picking = M.stage === 'selection'
  const big = live && !picking
  const r = M.myRank
  return (
    <div className="pit-tv">
      <header className="pit-tv__top">
        <span className="logo" style={{ width: 44, height: 44 }} aria-hidden="true" />
        <span className="brand__name pit-tv__brand">Pit</span>
        {big && news && now - news.t < 45 * 60000 ? (
          <span className="pit-tv__event pit-tv__field">
            <time className="num soft">{hm(news.t)}</time> {news.text}
          </span>
        ) : (
          <span className="pit-tv__event">{data.event.name}</span>
        )}
        <span className="grow" />
        {v.device.sound && !soundOk && (
          <button type="button" className="q-btn" onClick={unlockAudio}>
            Click once for sound
          </button>
        )}
        <button type="button" className={`q-btn${callsLive ? ' q-btn--main' : ''}`} onClick={openCall}>
          <Icon name="bell" size={18} />
          Call to pit{callsLive ? <span className="num">{callsLive}</span> : null}
        </button>
        <Link to="/pit" className="icon-btn" aria-label="Leave the pit TV">
          <Icon name="close" />
        </Link>
        <time className="pit-tv__clock num">{clock.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time>
      </header>

      <div className={`pit-tv__grid${big ? ' pit-tv__grid--live' : ''}`}>
        <div className="pit-tv__main">
          {picking ? <SelectionBoard tv /> : big ? <Stream /> : <Moment tv />}
          {!picking && <PitLines />}
          {!big && news && now - news.t < 45 * 60000 && (
            <p className="pit-tv__news">
              <time className="num soft">{hm(news.t)}</time>
              {news.text}
            </p>
          )}
        </div>
        <div className="pit-tv__side">
          {big ? <Moment tv /> : live && <Stream />}
          {big ? (
            r && (
              <section className="pit-tv__rank">
                <span>Rank</span>
                <b className="num">{r.rank}</b>
                <span className="num">{`${r.w}-${r.l}-${r.t}`}</span>
              </section>
            )
          ) : (
            <section className="pit-tv__list">
              <h2 className="pit-h">Our matches</h2>
              <div className="mlist" ref={list}>
                {M.ours.map((m) => (
                  <MatchRow key={m.key} m={m} />
                ))}
                {!M.ours.length && <p className="soft">No matches yet.</p>}
              </div>
            </section>
          )}
          {big ? null : M.P && !picking ? (
            <section>
              <h2 className="pit-h">Playoffs</h2>
              <PlayoffStatus P={M.P} />
            </section>
          ) : (
            M.myRank &&
            data.rankings && (
              <section>
                <h2 className="pit-h">
                  Ranking <span className="soft num">{`${M.myRank.w}-${M.myRank.l}-${M.myRank.t}`}</span>
                </h2>
                <RankWindow />
              </section>
            )
          )}
        </div>
      </div>
    </div>
  )
}
