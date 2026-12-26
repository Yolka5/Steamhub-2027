import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ENTRIES, HEBREW, type Entry, type Group, type Lang } from './catalog'
import { loadTexts, minutes, type Text } from './data'
import { CardDrawing } from './Drawings'
import { Toggle } from './Toggle'
import { useLang } from './useLang'
import { picturesReady } from './Pictures'
import { useTop } from './useTop'
import './handbook-new.css'

const GROUPS: Group[] = ['start', 'parts', 'others']
const hovers = matchMedia('(hover: hover)').matches

function Card({ entry, lang, min }: { entry: Entry; lang: Lang; min: string | null }) {
  const [on, setOn] = useState(false)
  const card = useRef<HTMLAnchorElement>(null)
  // No pointer to hover with: the card in the middle of the screen plays
  useEffect(() => {
    if (hovers) return
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { rootMargin: '-46% 0px -46% 0px' })
    io.observe(card.current!)
    return () => io.disconnect()
  }, [])
  return (
    <Link ref={card} to={`/handbook/${entry.slug}`} className="hbx-card" data-draw={entry.drawing} data-slide="" onPointerEnter={(e) => e.pointerType === 'mouse' && setOn(true)} onPointerLeave={() => hovers && setOn(false)} onFocus={(e) => e.target.matches(':focus-visible') && setOn(true)} onBlur={() => hovers && setOn(false)}>
      <CardDrawing id={entry.drawing} playing={on} />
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
  useTop()
  const { lang, t, flip } = useLang(root)
  const [texts, setTexts] = useState<Text[]>([])
  useEffect(() => {
    // Ready before the first card is pressed, so its name can fly
    void import('./Article')
    void picturesReady()
    loadTexts().then(setTexts, () => {})
  }, [])
  const min = (slug: string) => {
    const x = texts.find((v) => v.slug === slug && v.lang === lang)
    return x ? t.minutes(minutes(x)) : null
  }
  return (
    <div ref={root} className="hbx hbx-home" dir={t.dir} lang={lang}>
      <header className="hbx-home__head">
        <h1 data-roll="">{t.title}</h1>
        {HEBREW && <Toggle lang={lang} onFlip={flip} />}
        <p data-roll="">{hovers ? t.intro : t.introTouch}</p>
      </header>
      {GROUPS.map((g) => (
        <section key={g}>
          <h2 data-roll="">{t[g]}</h2>
          <div className="hbx-cards" data-group={g}>{ENTRIES.filter((e) => e.group === g).map((e) => <Card key={e.slug} entry={e} lang={lang} min={min(e.slug)} />)}</div>
        </section>
      ))}
    </div>
  )
}
