import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { currentLang } from '../../lib/i18n'
import { useLessons, usePics } from '../../lib/wiring'
import { CHAPTERS, doneKey, lessonId, NEXT, type Lesson, type Sure } from './data'
import { PlannerFrame } from './Frame'
import { VIDEOS, type Video } from './videos'

const ALL = CHAPTERS.flatMap((c) => c.lessons)
const ALONE = 'steamhub.wiring.alone'

/** Practice on a robot you can't break. */
export function Learn() {
  const { userId } = useAuth()
  const { done, add } = useLessons(userId)
  const [q, setQ] = useSearchParams()
  const [alone, setAlone] = useState(() => {
    try {
      return localStorage.getItem(ALONE) === '1'
    } catch {
      return false
    }
  })
  const open = ALL.find((l) => lessonId(l) === q.get('lesson'))
  if (open) return <PlannerFrame key={`${lessonId(open)}.${alone}.${currentLang() === 'he'}`} lesson={open} done={done} student={alone} onProgress={add} onExit={() => setQ({}, { replace: true })} />
  const isDone = (l: Lesson) => !!done[l.kind][doneKey(l)]
  const start = (l: Lesson) => setQ({ lesson: lessonId(l) })
  return (
    <div className="el-learn">
      <Hero isDone={isDone} start={start} />
      <Path isDone={isDone} start={start} />
      <label className="el-alone">
        <input
          type="checkbox"
          checked={alone}
          onChange={(e) => {
            setAlone(e.target.checked)
            try {
              localStorage.setItem(ALONE, e.target.checked ? '1' : '0')
            } catch {
              /* private mode */
            }
          }}
        />
        <span>
          <b>On my own</b>
          <span className="soft">The lessons say what to do, not where to click.</span>
        </span>
      </label>
      <Next />
      <Videos />
    </div>
  )
}

interface Props {
  isDone: (l: Lesson) => boolean
  start: (l: Lesson) => void
}

function Hero({ isDone, start }: Props) {
  const pics = usePics()
  const at = ALL.findIndex((l) => !isDone(l))
  const l = ALL[at < 0 ? ALL.length - 1 : at]
  const ch = CHAPTERS.find((c) => c.lessons.includes(l))!
  return (
    <section className="el-hero">
      <div className="el-hero__in">
        <p className="soft">{at < 0 ? `All ${ALL.length} lessons done` : `Lesson ${at + 1} of ${ALL.length}`}</p>
        <h2>{l.name}</h2>
        <p>{l.about}. It's a practice robot, so you can't break anything.</p>
        <button type="button" className="q-btn q-btn--main" onClick={() => start(l)}>
          {at < 0 ? 'Do it again' : 'Start the lesson'}
        </button>
      </div>
      <div className="el-hero__pic" aria-hidden="true">
        <i />
        {pics[ch.pic] && <img src={pics[ch.pic]} alt="" />}
      </div>
    </section>
  )
}

const Ring = ({ part, children }: { part: number; children: ReactNode }) => (
  <span className="el-ring">
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="17" />
      <circle cx="20" cy="20" r="17" pathLength={1} strokeDasharray={`${part} 1`} className="el-ring__in" style={part ? undefined : { opacity: 0 }} />
    </svg>
    {children}
  </span>
)

function Path({ isDone, start }: Props) {
  const pics = usePics()
  const first = CHAPTERS.findIndex((c) => c.lessons.some((l) => !isDone(l)))
  const [picked, setPicked] = useState<number | null>(null)
  const at = picked ?? Math.max(0, first)
  const ch = CHAPTERS[at]
  const next = ch.lessons.findIndex((l) => !isDone(l))
  return (
    <div className="el-path">
      <div className="el-chs" role="radiogroup" aria-label="Chapters">
        {CHAPTERS.map((c, i) => {
          const d = c.lessons.filter(isDone).length
          return (
            <button key={c.pic} type="button" role="radio" aria-checked={i === at} onClick={() => setPicked(i)}>
              <Ring part={d / c.lessons.length}>{pics[c.pic] && <img src={pics[c.pic]} alt="" />}</Ring>
              <span>
                <b>{c.name}</b>
                <span className="soft small">{d === c.lessons.length ? 'Done' : `${d} of ${c.lessons.length} done`}</span>
              </span>
            </button>
          )
        })}
      </div>
      <section className="el-list" key={at}>
        <h2>{ch.name}</h2>
        <ol>
          {ch.lessons.map((l, i) => (
            <li key={lessonId(l)} className={isDone(l) ? 'is-done' : i === next ? 'is-next' : ''}>
              <span className="el-dot num">{isDone(l) ? <Icon name="check" size={16} /> : ALL.indexOf(l) + 1}</span>
              <button type="button" onClick={() => start(l)}>
                <b>{l.name}</b>
                <span className="soft">{l.about}</span>
              </button>
              <span className="tag">{l.kind === '3d' ? '3D' : '2D'}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}

function Next() {
  const pics = usePics()
  const sure: Record<Sure, string> = { decided: 'Decided', preview: 'From the rule preview', guess: 'Our guess' }
  return (
    <section>
      <h2 className="el-h2">New in 2027</h2>
      <p className="soft">The game manual comes out on 9 January 2027. Until then a rule can still change.</p>
      <ul className="el-27">
        {NEXT.map((n) => (
          <li key={n.url + (n.pic ?? n.big)}>
            <a href={n.url} target="_blank" rel="noopener">
              <span className="el-27__pic">
                {n.big && (
                  <strong className="num" dir="ltr">
                    {n.big}
                  </strong>
                )}
                {n.pic && pics[n.pic] && <img src={pics[n.pic]} alt="" />}
              </span>
              <b>{n.name}</b>
              {n.about && <span>{n.about}</span>}
              <span className="small soft">{sure[n.sure]}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

const at = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const watch = (v: Video, s?: number) => (v.short ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}${s ? `&t=${s}s` : ''}`)

function Videos() {
  const [v, setV] = useState<Video | null>(null)
  return (
    <section>
      <h2 className="el-h2">See how other teams do it</h2>
      <ul className="el-vids">
        {VIDEOS.map((x) => (
          <li key={x.id}>
            <button type="button" onClick={() => setV(x)}>
              <span className="el-vid">
                <span>{x.team}</span>
                <i>
                  <Icon name="play" size={20} />
                </i>
              </span>
              <b>{x.name}</b>
              <span className="soft small">{x.about}</span>
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={!!v} onClose={() => setV(null)} title={v ? `${v.team} ${v.name}` : ''}>
        {v && (
          <div className="el-notes">
            <ul dir="ltr">
              {v.notes.map(([s, text]) => (
                <li key={text}>
                  {v.short ? (
                    <span className="num">{at(s)}</span>
                  ) : (
                    <a className="num" href={watch(v, s)} target="_blank" rel="noopener">
                      {at(s)}
                    </a>
                  )}
                  <span>{text}</span>
                </li>
              ))}
            </ul>
            <a className="q-btn q-btn--main" href={watch(v)} target="_blank" rel="noopener">
              Watch on YouTube
            </a>
          </div>
        )}
      </Sheet>
    </section>
  )
}
