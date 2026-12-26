import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { justNow, nav } from '../lab/state'
import { HEBREW, ENTRIES } from './catalog'
import { loadTexts, minutes, type Text } from './data'
import { CardDrawing, Hero } from './Drawings'
import { Toggle } from './Toggle'
import { useLang } from './useLang'
import { useTop } from './useTop'
import { parse } from './parse'
import { Pictures, picturesReady } from './Pictures'
import { Blocks } from './Text'
import './handbook-new.css'

export default function Article() {
  const { slug } = useParams()
  return <Page key={slug} slug={slug!} />
}

function Page({ slug }: { slug: string }) {
  const root = useRef<HTMLDivElement>(null)
  useTop()
  const rail = useRef<HTMLElement>(null)
  const { lang, t, flip } = useLang(root)
  const [texts, setTexts] = useState<Text[] | null | 'gone'>(null)
  const at = ENTRIES.findIndex((e) => e.slug === slug)
  const entry = at < 0 ? undefined : ENTRIES[at]
  const next = ENTRIES[(at + 1) % ENTRIES.length]
  // Its drawing flew here from the card: it's already finished
  const [ready] = useState(() => nav.flew && justNow())
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    Promise.all([loadTexts(), picturesReady()]).then(([all]) => setTexts(all), () => setTexts('gone'))
  }, [])
  const text = Array.isArray(texts) ? texts.find((x) => x.slug === slug && x.lang === lang) : undefined
  const blocks = useMemo(() => (text ? parse(text.body) : []), [text])
  const parts = blocks.flatMap((b) => (b.kind === 'h' ? [b.text] : []))

  // Marks the part you're reading, and how far you are
  useEffect(() => {
    if (!text) return
    let raf = 0
    const mark = () => {
      raf = 0
      const r = rail.current
      if (!r) return
      const heads = [...root.current!.querySelectorAll('.hbx-text > h2')]
      const links = [...r.querySelectorAll<HTMLElement>('a')]
      let i = -1
      heads.forEach((h, k) => h.getBoundingClientRect().top < innerHeight * 0.35 && (i = k))
      links.forEach((a, k) => a.toggleAttribute('data-here', k === i))
      const a = links[Math.max(0, i)]
      r.style.setProperty('--y', `${a.offsetTop}px`)
      r.style.setProperty('--h', `${i < 0 ? 0 : a.offsetHeight}px`)
    }
    const ask = () => (raf ||= requestAnimationFrame(mark))
    mark()
    addEventListener('scroll', ask, { passive: true })
    addEventListener('resize', ask)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('scroll', ask)
      removeEventListener('resize', ask)
    }
  }, [text])

  // Links to a part (from Ctrl K) and to the checklist (from a subsystem) land on it
  const { hash } = useLocation()
  useEffect(() => {
    if (text && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: hash === '#s9' ? 'center' : 'start', behavior: 'instant' })
  }, [text, hash])

  const jump = (i: number) => {
    const to = root.current!.querySelector<HTMLElement>(`#part-${i}`)
    to?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
  const contents = (
    <ol>
      {parts.map((p, i) => (
        <li key={i}><a href={`#part-${i}`} onClick={(e) => { e.preventDefault(); jump(i) }}>{p}</a></li>
      ))}
    </ol>
  )

  return (
    <div ref={root} className="hbx hbx-article" dir={t.dir} lang={lang}>
      <div className="hbx-top" data-draw={entry?.drawing}>
        <header className="hbx-top__words">
          {HEBREW && <Toggle lang={lang} onFlip={flip} />}
          <h1 className="hbx-title" data-roll="">{entry?.name[lang] ?? slug}</h1>
          <p className="hbx-lead" data-roll="">{text?.lead ?? (at < 0 ? t.soon : texts === 'gone' ? t.gone : t.loading)}</p>
          {text && <p className="hbx-min" data-roll="">{t.minutes(minutes(text))}</p>}
        </header>
        {entry && <div className="hbx-top__draw"><Hero id={entry.drawing} t={t} lang={lang} ready={ready} /></div>}
      </div>
      {text && (
        <div className="hbx-read">
          <nav ref={rail} className="hbx-rail" aria-label={t.contents}><b data-roll="">{t.contents}</b><div data-roll="">{contents}</div></nav>
          <div className="hbx-text">
            <Pictures><Blocks blocks={blocks} lang={lang} top /></Pictures>
          </div>
          <footer className="hbx-foot">
            <p data-roll="">{entry?.by ? t.team : t.draft}</p>
            <Link to={`/handbook/${next.slug}`} className="hbx-card hbx-card--wide" onPointerEnter={(e) => e.pointerType === 'mouse' && setPlaying(true)} onPointerLeave={() => setPlaying(false)}>
              <CardDrawing id={next.drawing} playing={playing} />
              <span className="hbx-card__words"><span className="hbx-card__min" data-roll="">{t.then}</span><span className="hbx-card__name" data-roll="">{next.name[lang]}</span><span className="hbx-card__what" data-roll="">{next.what[lang]}</span></span>
            </Link>
          </footer>
        </div>
      )}
    </div>
  )
}
