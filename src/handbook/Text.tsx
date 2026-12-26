import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Block } from './parse'

// Turns an article's text into the page. A small part of Markdown, plus two things of our own:
//   +++ Title ... +++     a part that opens when you press it
//   %% bars A | B ... %%  a chart with one tab per column

/** **Bold** and [links](address). */
function rich(text: string): ReactNode[] {
  return text.split(/(\*\*.+?\*\*|\[[^\]]+\]\([^)]+\))/).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{rich(part.slice(2, -2))}</strong>
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part)
    if (!link) return part
    const [, name, to] = link
    if (to.startsWith('/')) return <Link key={i} to={to}>{name}</Link>
    if (!to.startsWith('https://')) return name
    return <a key={i} href={to} target="_blank" rel="noreferrer">{name}</a>
  })
}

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
      <div className="hbx-tabs" role="radiogroup" style={{ ['--n' as string]: tabs.length, ['--at' as string]: at }}>
        {tabs.map((t, i) => (
          <button key={t} type="button" role="radio" aria-checked={i === at} onClick={() => setAt(i)}><bdi>{t}</bdi></button>
        ))}
      </div>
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

export function Blocks({ blocks, top = false }: { blocks: Block[]; top?: boolean }) {
  let h = 0
  const roll = top ? { 'data-roll': '' } : {}
  return blocks.map((b, i) => {
    switch (b.kind) {
      case 'h':
        return <h2 key={i} id={`part-${h++}`} {...roll}>{b.text}</h2>
      case 'p':
        return <p key={i} {...roll}>{rich(b.text)}</p>
      case 'ul':
        return <ul key={i} {...roll}>{b.items.map((x, j) => <li key={j}>{rich(x)}</li>)}</ul>
      case 'ol':
        return <ol key={i} {...roll}>{b.items.map((x, j) => <li key={j}><span>{rich(x)}</span></li>)}</ol>
      case 'table':
        return <Table key={i} rows={b.rows} />
      case 'fold':
        return <Fold key={i} title={b.title}><Blocks blocks={b.inside} /></Fold>
      case 'bars':
        return <Bars key={i} tabs={b.tabs} rows={b.rows} />
    }
  })
}
