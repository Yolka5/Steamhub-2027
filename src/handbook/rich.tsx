import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

/** **Bold** and [links](address). */
export function rich(text: string): ReactNode[] {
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

/** The words alone, without bold or links. */
export const plain = (text: string) => text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, '')
