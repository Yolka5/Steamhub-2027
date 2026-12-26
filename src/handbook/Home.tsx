import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { COMING, WRITTEN, type Entry, type Lang } from './catalog'
import { loadTexts, minutes, type Text } from './data'
import { CardDrawing } from './Drawings'
import { Glyph } from './Glyph'
import { Roller } from './Roller'
import { useLang } from './useLang'
import './handbook-new.css'

function Card({ entry, lang, min }: { entry: Entry; lang: Lang; min: string | null }) {
  const [on, setOn] = useState(false)
  return (
    <Link to={`/handbook/${entry.slug}`} className="hbx-card" data-draw={entry.drawing} data-slide="" onPointerEnter={(e) => e.pointerType === 'mouse' && setOn(true)} onPointerLeave={() => setOn(false)} onFocus={(e) => e.target.matches(':focus-visible') && setOn(true)} onBlur={() => setOn(false)}>
      <span className="hbx-card__pic"><CardDrawing id={entry.drawing!} playing={on} /></span>
      <span className="hbx-card__words">
        <span className="hbx-card__name" data-roll="">{entry.name[lang]}</span>
        <span className="hbx-card__what" data-roll="">{entry.what[lang]}</span>
        <span className="hbx-card__min" data-roll="">{min}</span>
      </span>
    </Link>
  )
}

export default function Home() {
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const { lang, t, flip } = useLang(root)
  const [texts, setTexts] = useState<Text[]>([])
  useEffect(() => {
    loadTexts().then(setTexts, () => {})
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && ((e.target as HTMLElement).dataset.seen = '')), { rootMargin: '0px 0px -8% 0px' })
    for (const li of list.current!.children) io.observe(li)
    return () => io.disconnect()
  }, [])
  const min = (slug: string) => {
    const x = texts.find((v) => v.slug === slug && v.lang === lang)
    return x ? t.minutes(minutes(x)) : null
  }
  return (
    <div ref={root} className="hbx hbx-home" dir={t.dir} lang={lang}>
      <header className="hbx-home__head">
        <h1 data-roll="">{t.title}</h1>
        <Roller lang={lang} onFlip={flip} />
        <p data-roll="">{matchMedia('(hover: hover)').matches ? t.intro : t.introTouch}</p>
      </header>
      <div className="hbx-cards">{WRITTEN.map((e) => <Card key={e.slug} entry={e} lang={lang} min={min(e.slug)} />)}</div>
      <h2 data-roll="">{t.next}</h2>
      <ul ref={list} className="hbx-coming">
        {COMING.map((e) => (
          <li key={e.slug}>
            <Glyph id={e.slug} />
            <span data-roll=""><b>{e.name[lang]}</b>{e.what[lang]}</span>
          </li>
        ))}
      </ul>
      <h2 data-roll="">{t.older}</h2>
      <p className="hbx-older" data-roll=""><Link to="/handbook/design">{t.design}</Link><Link to="/handbook/sources">{t.sources}</Link></p>
    </div>
  )
}
