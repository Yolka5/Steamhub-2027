import { useEffect, useRef, useState, type ReactNode } from 'react'
import { WORDS, type Lang } from './catalog'
import { Tabs } from './controls'
import type { Block } from './parse'
import { Beside, Gallery } from './Pictures'
import { rich } from './rich'

// Turns an article's text into the page. A small part of Markdown, plus five things of our own:
//   +++ Title ... +++     a part that opens when you press it
//   %% bars A | B ... %%  a chart with one tab per column
//   ![Caption](file)      a picture; the ones on lines next to each other share a row
//   @@ file | Name | text a picture with its story beside it
//   [ ] Something         a line to tick, kept on this device

function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="hbx-fold" data-open={open || undefined} data-roll="">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{title}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
      </button>
      <div className="hbx-fold__room"><div inert={!open}><div className="hbx-fold__in">{children}</div></div></div>
    </div>
  )
}

// The old Handbook's own name for it, so ticks made there are still here
const TICKS = 'handbook-checklist'

function Checklist({ items, lang }: { items: string[]; lang: Lang }) {
  const t = WORDS[lang]
  const [done, setDone] = useState<boolean[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(TICKS) ?? '[]')
      return items.map((_, i) => !!saved[i])
    } catch {
      return items.map(() => false)
    }
  })
  const save = (next: boolean[]) => {
    setDone(next)
    try {
      localStorage.setItem(TICKS, JSON.stringify(next))
    } catch {
      // Storage is blocked: the ticks last as long as the page
    }
  }
  const count = done.filter(Boolean).length
  return (
    <div id="s9" className="hbx-check" data-all={count === items.length || undefined} data-roll="">
      <div className="hbx-check__head">
        <span><b>{count}</b> / {items.length}</span>
        <i style={{ ['--to' as string]: count / items.length }} />
        {count > 0 && <button type="button" onClick={() => save(items.map(() => false))}>{t.clear}</button>}
      </div>
      <ul>
        {items.map((x, i) => (
          <li key={i}>
            <label>
              <input type="checkbox" checked={done[i]} onChange={() => save(done.map((d, j) => (j === i ? !d : d)))} />
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.5l4.3 4.3 8.7-9.6" /></svg>
              <span>{rich(x)}</span>
            </label>
          </li>
        ))}
      </ul>
      <p aria-live="polite">{count === items.length && t.ticked}</p>
    </div>
  )
}

function Bars({ tabs, rows }: { tabs: string[]; rows: { name: string; values: number[] }[] }) {
  const [at, setAt] = useState(tabs.length - 1)
  const [seen, setSeen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.25 })
    io.observe(box.current!)
    return () => io.disconnect()
  }, [])
  const most = Math.max(...rows.flatMap((r) => r.values))
  const order = rows.map((_, i) => i).sort((a, b) => rows[b].values[at] - rows[a].values[at] || a - b)
  return (
    <div ref={box} className="hbx-bars" data-seen={seen || undefined} data-roll="">
      <Tabs names={tabs} at={at} onPick={setAt} />
      <ul style={{ ['--rows' as string]: rows.length }}>
        {rows.map((r, i) => (
          <li key={i} style={{ ['--y' as string]: order.indexOf(i), ['--to' as string]: r.values[at] / most }} data-top={order.indexOf(i) < 3 || undefined}>
            <span>{r.name}</span>
            <i />
            <b>{r.values[at]}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Table({ rows: [head, ...rows] }: { rows: string[][] }) {
  return (
    <div className="hbx-table" data-roll="" data-cols={head.length}>
      <table>
        <thead><tr>{head.map((c, i) => <th key={i} scope="col">{rich(c)}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => (j ? <td key={j}>{rich(c)}</td> : <th key={j} scope="row">{rich(c)}</th>))}</tr>)}</tbody>
      </table>
    </div>
  )
}

export function Blocks({ blocks, lang, top = false }: { blocks: Block[]; lang: Lang; top?: boolean }) {
  let h = 0
  const roll = top ? { 'data-roll': '' } : {}
  return blocks.map((b, i) => {
    switch (b.kind) {
      case 'h':
        return <h2 key={i} id={`part-${h++}`} {...roll}>{b.text}</h2>
      case 'h3':
        return <h3 key={i} {...roll}>{b.text}</h3>
      case 'check':
        return <Checklist key={i} items={b.items} lang={lang} />
      case 'p':
        return <p key={i} {...roll}>{rich(b.text)}</p>
      case 'ul':
        return <ul key={i} {...roll}>{b.items.map((x, j) => <li key={j}>{rich(x)}</li>)}</ul>
      case 'ol':
        return <ol key={i} {...roll}>{b.items.map((x, j) => <li key={j}><span>{rich(x)}</span></li>)}</ol>
      case 'table':
        return <Table key={i} rows={b.rows} />
      case 'fold':
        return <Fold key={i} title={b.title}><Blocks blocks={b.inside} lang={lang} /></Fold>
      case 'bars':
        return <Bars key={i} tabs={b.tabs} rows={b.rows} />
      case 'pics':
        return <Gallery key={i} pics={b.pics} lang={lang} />
      case 'beside':
        return <Beside key={i} {...b} lang={lang} />
    }
  })
}
